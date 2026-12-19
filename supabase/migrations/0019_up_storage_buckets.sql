-- 0019 UP. Storage: бакеты и политики storage.objects.
-- Три бакета: media (публичный UGC: фото постов), kb-files (знания, приватный, пишет только сервер),
-- contracts-docs (документы договоров, приватный, service-role/ADM-RPC-only, клиентских политик нет вовсе —
-- RLS deny-by-default закрывает его для anon/authenticated автоматически).
BEGIN;

-- ── Бакеты ────────────────────────────────────────────────────────────────────
-- ON CONFLICT DO NOTHING: миграция переживаем повторный прогон на стенде, где бакеты уже созданы вручную.
INSERT INTO storage.buckets (id, name, public) VALUES
  ('media',         'media',         true),
  ('kb-files',      'kb-files',      false),
  ('contracts-docs','contracts-docs',false)
ON CONFLICT (id) DO NOTHING;

-- ── Политики storage.objects ──────────────────────────────────────────────────

-- media / SELECT: публичная витрина — читать может кто угодно (anon тоже),
-- путь отдаётся как public URL (getPublicUrl в packages/data-access/src/storage.ts).
CREATE POLICY pol_storage_media_select ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'media');

-- media / INSERT: только в свою папку. Стандартный паттерн Supabase: объект кладётся в путь
-- '<auth.uid()>/<файл>', storage.foldername(name) режет имя объекта на сегменты каталогов,
-- берём первый сегмент и сверяем с auth.uid()::text. Клиент (uploadMedia) обязан строить
-- путь media/<uid>/... — иначе вставка отклоняется политикой. Обновление/удаление чужих
-- объектов этим же условием не открывается (политика только на INSERT).
CREATE POLICY pol_storage_media_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- kb-files / SELECT: контент базы знаний доступен только аутентифицированным
-- (премиум-гейтинг — на уровне таблиц knowledge_* и RPC, здесь только «не для анонимов»).
CREATE POLICY pol_storage_kb_files_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'kb-files');

-- kb-files / запись запрещена клиентам полностью. ADM-RPC-ONLY: наполнениеKnowledge-файлов
-- ведёт админский путь через RPC / edge-функцию c service-role (service-role обходит RLS),
-- поэтому клиентская политика явным USING/CHECK false закрыта от всех команд (FOR ALL):
-- SELECT-политика выше при этом продолжает работать — пермиссивные политики одной команды
-- объединяются через OR, false ничего не отнимает у SELECT и глушит INSERT/UPDATE/DELETE.
CREATE POLICY pol_storage_kb_files_adm_rpc_only ON storage.objects
  FOR ALL TO authenticated
  USING (false)
  WITH CHECK (false);

-- contracts-docs: политик нет намеренно — ни чтения, ни записи клиентам; доступ только
-- service-role (ADM-RPC-only, выдача документов договора участникам идёт через таблицы
-- contract_documents и подписанные URL сервисной функцией).

COMMIT;
