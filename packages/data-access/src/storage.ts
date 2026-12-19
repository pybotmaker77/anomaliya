/**
 * Работа с Supabase Storage (бакеты из миграции 0019_up_storage_buckets.sql).
 * Внутренний модуль пакета: наружу через index.ts не светим клиент — только функции (документ 04 §2.5).
 *
 * Бакеты:
 *  - media          — публичный UGC (фото постов); SELECT всем, INSERT в свою папку <auth.uid()>/…;
 *  - kb-files       — приватный, клиентская запись закрыта политикой ADM-RPC-ONLY
 *                     (pol_storage_kb_files_adm_rpc_only, USING false) — функция ниже работает
 *                     только из админского/сервисного контекста (service-role обходит RLS);
 *  - contracts-docs — нет клиентских политик вовсе, сюда этот модуль не пишет.
 */
import { supabase } from './adapters/supabase/client';
import { normalizeError } from './errors';

/** Идентификаторы бакетов проекта (см. 0019_up_storage_buckets.sql). */
export type BucketId = 'media' | 'kb-files' | 'contracts-docs';

/** Результат загрузки: path — ключ внутри бакета, url — ссылка для отображения/скачивания. */
export interface UploadResult {
  /** Ключ объекта, например `media/8f3e…/1734612000000-k7d92a.jpg` (хранится в БД). */
  path: string;
  /** media: публичный URL; kb-files: подписанный (бакет приватный, публичного URL нет). */
  url: string;
}

/** Вход для загрузки файла базы знаний: источник + имя и MIME из pickers/react-native-fs. */
export interface KbFileInput {
  /** Локальный uri файла (file://…) или уже сетевой ресурс. */
  uri: string;
  /** Имя исходного файла — используется для расширения, если mime не задан. */
  name?: string;
  /** MIME-тип (contentType заголовка объектного хранилища). */
  mimeType?: string;
}

/** Расширение файла из MIME (для читаемого ключа объекта); неизвестный тип → bin. */
function extFromMime(mime: string, fallbackName?: string): string {
  const byMime: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'application/pdf': 'pdf',
  };
  const known = byMime[mime.toLowerCase()];
  if (known) return known;
  const fromName = fallbackName?.match(/\.([A-Za-z0-9]{1,8})$/)?.[1];
  return fromName?.toLowerCase() ?? 'bin';
}

/**
 * uid текущего пользователя для префикса пути; гость (нет сессии) → 'anon'.
 * Префикс '<uid>/' обязателен для media: политика pol_storage_media_insert сверяет
 * первый сегмент пути с auth.uid()::text (стандартный паттерн Supabase, storage.foldername(name))[1].
 */
async function resolveUid(): Promise<string> {
  try {
    const { data } = await supabase().auth.getUser();
    return data.user?.id ?? 'anon';
  } catch {
    return 'anon'; // офлайн/mock-режим R0: путь всё равно построим, упадёт позже на самом upload
  }
}

/** Уникальный читаемый ключ: `<bucket-prefix>/<uid>/<timestamp>-<rand>.<ext>`. */
function buildObjectPath(uid: string, ext: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${uid}/${Date.now()}-${rand}.${ext}`;
}

/**
 * Загрузка медиафайла поста в публичный бакет `media`.
 *
 * Вызывать из CreatePostSheet: uri/mime даёт image-picker (expo-image-picker),
 * полученный `path` писать в posts.media_path, `url` — для превью сразу после публикации.
 * upsert:false — повторная публикация создаёт новый объект, а не перезаписывает чужой.
 *
 * @throws DataError (normalizeError) при сетевой ошибке источника или отказе Storage/RLS.
 */
export async function uploadMedia(uri: string, mime: string): Promise<UploadResult> {
  try {
    const resp = await fetch(uri);
    const body: ArrayBuffer = await resp.arrayBuffer();
    const uid = await resolveUid();
    const path = buildObjectPath(uid, extFromMime(mime));
    const { error } = await supabase()
      .storage.from('media')
      .upload(path, body, { contentType: mime, upsert: false });
    if (error) throw error;
    const { data } = supabase().storage.from('media').getPublicUrl(path);
    return { url: data.publicUrl, path };
  } catch (e) {
    throw normalizeError(e);
  }
}

/**
 * Загрузка документа в приватный бакет `kb-files`.
 *
 * Вызывать из KnowledgePage (админский режим редактирования статей базы знаний),
 * `path` писать в knowledge_articles.attachment_path. ВНИМАНИЕ: клиентская запись
 * в kb-files закрыта политикой pol_storage_kb_files_adm_rpc_only (FOR ALL USING false,
 * ADM-RPC-ONLY) — из приложения без service-role функция упрётся в отказ RLS; штатный
 * путь наполнения — админский RPC/edge-функция. url отдаём подписанным (временным),
 * публичного URL у приватного бакета нет.
 *
 * @throws DataError (normalizeError) при сетевой ошибке источника или отказе Storage/RLS.
 */
export async function uploadKbFile(file: KbFileInput): Promise<UploadResult> {
  const mime = file.mimeType ?? 'application/octet-stream';
  try {
    const resp = await fetch(file.uri);
    const body: ArrayBuffer = await resp.arrayBuffer();
    const uid = await resolveUid();
    const path = buildObjectPath(uid, extFromMime(mime, file.name));
    const { error } = await supabase()
      .storage.from('kb-files')
      .upload(path, body, { contentType: mime, upsert: false });
    if (error) throw error;
    const SIGNED_URL_TTL_SEC = 3600;
    const { data, error: signError } = await supabase()
      .storage.from('kb-files')
      .createSignedUrl(path, SIGNED_URL_TTL_SEC);
    if (signError) throw signError;
    return { url: data.signedUrl, path };
  } catch (e) {
    throw normalizeError(e);
  }
}

/**
 * Публичный URL объекта бакета `media` по его ключу (без сетевого запроса — конкатенация).
 * Для kb-files/contracts-docs не использовать: бакеты приватные, там только createSignedUrl
 * (или getSignedUrl-обёртка над path из БД).
 */
export function getPublicUrl(path: string, bucket: BucketId = 'media'): string {
  const { data } = supabase().storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}
