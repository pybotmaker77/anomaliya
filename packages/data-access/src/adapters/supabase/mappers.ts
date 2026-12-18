import type {AppSettings,
  BlogPost,
  ChatMessage,
  ChatSummary,
  CommunityProfile,
  KycStatus,
  MediaRef,
  Profile,
  UserAccessRow, ChatMode} from '../../types';

/* eslint-disable @typescript-eslint/no-explicit-any -- raw→domain маппинг изолирован в адаптере */

/**
 * REZ-11: нормализация kyc_status к G2-перечню карточки `profiles` 02a
 * ('none' | 'in_progress' | 'verified'). Неизвестное значение БД — явная ошибка в dev
 * (прежний маппер молча пропускал 'pending'/'failed', которых в CHECK нет).
 */
const KYC_VALUES: readonly KycStatus[] = ['none', 'in_progress', 'verified'];
function normKyc(raw: unknown): KycStatus {
  if (raw == null) return 'none';
  const v = String(raw);
  if ((KYC_VALUES as readonly string[]).includes(v)) return v as KycStatus;
  if (process.env.NODE_ENV !== 'production') {
    // Гейтинг KYC_REQUIRED (project_participate, contract_create) не должен
    // строиться на «тихой» ветке — падаем громко в dev, в prod откат к 'none'.
    throw new Error(`[mappers] неизвестный profiles.kyc_status из БД: ${v}`);
  }
  return 'none';
}

export function mapProfile(r: any): Profile {
  return {
    id: r.id,
    display_name: r.display_name ?? 'Без имени',
    avatar_url: r.avatar_url ?? null,
    bio: r.bio ?? null,
    kyc_status: normKyc(r.kyc_status),
    onboarding_completed: !!r.onboarding_completed,
  };
}

export function mapCommunity(r: any): CommunityProfile {
  return { name: r.name ?? 'АномалиЯ', tagline: r.tagline ?? '', logo_url: r.logo_url ?? null };
}

/** blog_posts.media — jsonb-массив по канону 02a; защищаемся от NULL/скаляра. */
function normMedia(raw: unknown): MediaRef[] {
  return Array.isArray(raw) ? (raw as MediaRef[]) : [];
}

export function mapPost(r: any): BlogPost {
  const media = normMedia(r.media);
  const title: string | null = r.title ?? null;
  const body: string = r.body ?? '';
  // Производные для UI-R0 (см. @deprecated в BlogPost): один текст + первая картинка.
  const text = title ? (body ? `${title}\n${body}` : title) : body;
  return {
    id: r.id,
    author_id: r.author_id,
    // Embed автора требует явного PostgREST-запроса `author:users(display_name,avatar_url)`
    // (REZ-12: фиксируется в контракте ленты; без embed будет undefined → дефолт).
    author_name: r.author?.display_name ?? '—',
    author_avatar_url: r.author?.avatar_url ?? null,
    title,
    body,
    media,
    text,
    image_url: media[0]?.url ?? null,
    is_premium: !!r.is_premium,
    status: r.status,
    moderation_status: r.moderation_status ?? 'approved_auto',
    likes_count: Number(r.likes_count ?? 0),
    comments_count: Number(r.comments_count ?? 0),
    liked_by_me: r.liked_by_me ?? undefined,
    created_at: r.created_at,
  };
}

/**
 * Чат-сводка. REZ-12/REZ-30: у `chats` НЕТ колонок last_message_text/unread_count —
 * контракт ленты обязан запрашивать агрегаты/embedded-строки PostgREST:
 *   ...messages(count), last:message!chat_id(body,created_at,...order(created_at.desc).limit(1))
 * Маппер читает ТОЛЬКО алиасы, возвращённые сервером, и канонический `pinned_context`
 * (jsonb `{kind,id,label}` у project/contract-чатов — ТЗ-E21-L06), а не константу null.
 */
export function mapChat(r: any): ChatSummary {
  let pinned: ChatSummary['pinned_entity'] = null;
  const pc = r.pinned_context;
  if (pc && typeof pc === 'object' && (pc.kind === 'project' || pc.kind === 'contract') && pc.id) {
    pinned = { kind: pc.kind, id: String(pc.id), label: String(pc.label ?? '') };
  }
  return {
    id: r.id,
    type: r.type,
    title: r.title ?? 'Чат',
    last_message_text: r.last?.body ?? r.last_message?.body ?? null,
    last_message_at: r.last?.created_at ?? r.last_message?.created_at ?? r.last_message_at ?? null,
    // Серверный алиас агрегата прочитанных/всех; при отсутствии — 0 (не выдумываем).
    unread_count: Number(r.unread_count ?? 0),
    pinned_entity: pinned,
  };
}

/**
 * Сообщение. REZ-12: канон messages — `body` (не text), `client_ref` (не client_id),
 * статуса доставки как колонки нет: delivery выводится из delivered_at + read_by.
 */
export function mapMessage(r: any, viewerId?: string): ChatMessage {
  const readBy: string[] = Array.isArray(r.read_by) ? r.read_by : [];
  let delivery: ChatMessage['delivery'] = 'sent';
  if (r.delivered_at) delivery = 'delivered';
  if (viewerId && readBy.includes(viewerId)) delivery = 'read';
  return {
    id: r.id,
    chat_id: r.chat_id,
    sender_id: r.sender_id ?? null,
    kind: r.kind ?? 'text',
    body: r.body ?? null,
    media_url: r.media_url ?? null,
    client_ref: r.client_ref ?? null,
    read_by: readBy,
    delivered_at: r.delivered_at ?? null,
    created_at: r.created_at,
    // @deprecated производные для UI-R0
    text: r.body ?? null,
    delivery,
    client_id: r.client_ref ?? r.id,
  };
}

/**
 * Строка вью v_user_access. REZ-09: SELECT-лист вью (миграция 0011) отдаёт ровно
 * `user_id`, `is_premium`, `features` (jsonb массив ключей). Прежние чтения
 * plan_code / kyc_status / onboarding_completed / demo_premium_mode / feature_keys —
 * колонок во вью нет, PostgREST отвечал 400. Демо-режим учитывается СЕРВЕРОМ внутри
 * вью (шаг demo_ok из app_settings.demo_premium_mode) и отдельно читается через
 * mapSettings; KYC/onboarding берутся из profiles (mapProfile).
 */
export function mapAccess(r: any): UserAccessRow {
  return {
    user_id: r.user_id,
    is_premium: !!r.is_premium,
    features: (Array.isArray(r.features) ? r.features : []) as UserAccessRow['features'],
  };
}

/**
 * Конфиг среды показа. REZ-09: строго по колонкам app_settings (DDL 0005b / карточка
 * 02a): demo_premium_mode, show_demo_panel, auto_moderate_listings,
 * bot_replies_enabled, season_starts_at. Колонки chat_mode и kyc_demo_delay в схеме
 * НЕТ — их чтение давало 400. Режим чата поставляется конфигом сборки (АРХ-25,
 * eas channel/APP_VARIANT) и приходит параметром `buildChatMode`; задержка автоответа
 * лежит в bot_replies.delay_ms (edge-функция), а не в app_settings.
 */
export function mapSettings(r: any, buildChatMode: ChatMode = 'realtime'): AppSettings {
  return {
    demo_premium_mode: !!r.demo_premium_mode,
    show_demo_panel: !!r.show_demo_panel,
    auto_moderate_listings: !!r.auto_moderate_listings,
    bot_replies_enabled: !!r.bot_replies_enabled,
    season_starts_at: r.season_starts_at ?? '',
    // Режим чата НЕ из БД (колонок нет) — из конфигурации OTA-канала сборки.
    chatModeFromBuild: buildChatMode,
  } as AppSettings & { chatModeFromBuild: ChatMode };
}
