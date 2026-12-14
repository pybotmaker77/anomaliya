-- 0016_d2_seed_compat_and_arx21_toggles.sql
-- Владелец: D2 (схема). Дата: 2026-12-14. Основа: Ф0-ревью REZ-04/REZ-09/REZ-29, АРХ-21, АРХ-28, G0/G6/G8 (02a).
-- Правило нумерации: старые миграции 0001–0015 не переписываются, только аддитивный ALTER.
--
-- СОДЕРЖАНИЕ
--  (1) blog_posts.id_client — колонка, на которую опирается сид (REZ-04). Идемпотентность публикации
--      ТЗ-E14-L07 по канону 02a обеспечивается КЛИЕНТСКИМ uuid первичного ключа `id`
--      (`id uuid PK DEFAULT gen_random_uuid()` — «генерируется клиентом», карточка blog_posts 02a).
--      Отдельный дедуп-ключ в каноне НЕ описан. Колонка добавлена по решению PM как совместимость
--      сида с DDL; КАНОНИЧЕСКИЙ ПУТЬ — паттерн messages.client_ref (UNIQUE WHERE NOT NULL).
--      Требуется запись в «Журнал сшивки» 02a (§18) ЛИБО отказ от колонки после правки сида D3 —
--      зафиксировано в списке архитектору (F0_D2_fix_report.md, раздел 4).
--  (2) app_settings.chat_mode — тумблер режима доставки чата АРХ-21 (логика 02b §0.7). В карточке
--      app_settings 0005b/02a отсутствует; jsonb-контейнера для произвольных настроек в таблице нет
--      (поля: single_row_guard, demo_premium_mode, show_demo_panel, auto_moderate_listings,
--      bot_replies_enabled, season_starts_at, updated_by) — хранение в существующем jsonb невозможно,
--      добавляется колонка. Требуется запись в Журнал сшивки 02a.
--  (3) app_settings.demo_cron_enabled — есть в schema.types.ts и в АРХ-28, нет в DDL (REZ-29).
--      Закрываем расхождение тип↔DDL в пользу колонки (нужна митигации REZ-26 — автопродление
--      entitlements на показе). Требуется запись в Журнал сшивки 02a.
--  (4) app_settings.kyc_demo_delay — НЕ добавляется: канонической логики задержки KYC нет
--      (имитация всегда успешна, ТЗ-E02-L02; перечень kyc_status закрыт). Мапперы data-access
--      обязаны прекратить чтение этой колонки (REZ-09, правка кода D1/D2, не схема).
--
-- Идемпотентность: все действия под IF NOT EXISTS / DO-блоками, повтор пропускается без ошибки.

BEGIN;

-- (1) blog_posts.id_client -----------------------------------------------------
ALTER TABLE public.blog_posts
    ADD COLUMN IF NOT EXISTS id_client uuid NOT NULL DEFAULT gen_random_uuid();

DO $mig$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.blog_posts'::regclass
          AND conname  = 'blog_posts_id_client_key'
    ) THEN
        ALTER TABLE public.blog_posts
            ADD CONSTRAINT blog_posts_id_client_key UNIQUE (id_client);
    END IF;
END
$mig$;

COMMENT ON COLUMN public.blog_posts.id_client IS
    'Клиентский дедуп-ключ публикации (совместимость сида, REZ-04). Канон идемпотентности ТЗ-E14-L07 — клиентский uuid в PK id; колонка ожидает вердикта архитектора (Журнал сшивки 02a) или замены на паттерн messages.client_ref.';

-- (2) app_settings.chat_mode (АРХ-21) ------------------------------------------
ALTER TABLE public.app_settings
    ADD COLUMN IF NOT EXISTS chat_mode varchar(16) NOT NULL DEFAULT 'realtime';

DO $mig$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.app_settings'::regclass
          AND conname  = 'app_settings_chat_mode_check'
    ) THEN
        ALTER TABLE public.app_settings
            ADD CONSTRAINT app_settings_chat_mode_check
            CHECK (chat_mode IN ('realtime','polling'));
    END IF;
END
$mig$;

COMMENT ON COLUMN public.app_settings.chat_mode IS
    'Тумблер АРХ-21: realtime (Supabase Realtime) / polling. Единственная строка конфига (G6); изменение публикуется в realtime-канал app_settings.';

-- (3) app_settings.demo_cron_enabled (РЕЗ-29 / АРХ-28) -------------------------
ALTER TABLE public.app_settings
    ADD COLUMN IF NOT EXISTS demo_cron_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.app_settings.demo_cron_enabled IS
    'Флаг фонового продления seeded-правок (АРХ-28; митигация REZ-26). Ожидает записи в Журнал сшивки 02a; сид обязан заполнять (G8).';

COMMIT;
