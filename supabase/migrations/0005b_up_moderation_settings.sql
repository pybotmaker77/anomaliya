-- 0005b UP. Домен «Модерация и конфиг» (02a §6): moderation_queue, moderation_log, app_settings, view_events.
BEGIN;

CREATE TABLE public.moderation_queue (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_type    varchar(18) NOT NULL,
  item_id      uuid NOT NULL, -- полиморфная ссылка; trg_blog_posts_enqueue (0012) создаёт строку для постов
  source       varchar(8) NOT NULL DEFAULT 'manual',
  status       varchar(14) NOT NULL DEFAULT 'pending',
  ai_verdict   jsonb,
  reviewer_id  uuid REFERENCES public.users(id) ON DELETE SET NULL,
  decision_note varchar(300),
  decided_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_moderation_queue_item_type CHECK (item_type IN
    ('post','comment','listing_project','listing_contract','report')),
  CONSTRAINT CK_moderation_queue_source CHECK (source IN ('manual','ai','report')),
  -- approved_auto — расширение Б-7, подтверждено архитектором.
  CONSTRAINT CK_moderation_queue_status CHECK (status IN ('pending','approved','removed','returned','approved_auto')),
  CONSTRAINT CK_moderation_queue_decision_note CHECK (status <> 'removed' OR length(trim(coalesce(decision_note,''))) > 0),
  CONSTRAINT CK_moderation_queue_decided_at CHECK (decided_at IS NULL OR status <> 'pending')
);
CREATE INDEX idx_moderation_pending ON public.moderation_queue(item_type, created_at) WHERE status = 'pending';
CREATE INDEX idx_moderation_item ON public.moderation_queue(item_type, item_id);
-- Идемпотентность триггера очереди (ТРАНЗ-1): pending-строка одна на объект; повторная подача после решения создаёт новую строку.
CREATE UNIQUE INDEX moderation_queue_item_ux ON public.moderation_queue(item_type, item_id) WHERE status = 'pending';
CREATE INDEX idx_moderation_reporter_source ON public.moderation_queue(created_at) WHERE source = 'report';

CREATE TABLE public.moderation_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  action     varchar(40) NOT NULL,
  item_type  varchar(40) NOT NULL,
  item_id    uuid NOT NULL, -- без FK: журнал переживает удаление объекта
  reason     varchar(300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_moderation_log_action CHECK (action IN
    ('approve','remove','return','restore','approve_auto','report_resolve')),
  CONSTRAINT CK_moderation_log_item_type CHECK (item_type IN
    ('post','comment','listing_project','listing_contract','report','user_block'))
);
CREATE INDEX idx_modlog_item ON public.moderation_log(item_type, item_id, created_at DESC);
CREATE INDEX idx_modlog_actor ON public.moderation_log(actor_id, created_at DESC);

-- Единственная строка конфигурации среды (G6). season_starts_at — из ч2 [СШИВКА С-4].
CREATE TABLE public.app_settings (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  single_row_guard     boolean NOT NULL DEFAULT true,
  demo_premium_mode    boolean NOT NULL DEFAULT false,
  show_demo_panel      boolean NOT NULL DEFAULT false,   -- вердикт Д-2 (ч1)
  auto_moderate_listings boolean NOT NULL DEFAULT true,  -- вердикт Д-2 (ч1)
  bot_replies_enabled  boolean NOT NULL DEFAULT true,
  season_starts_at     timestamptz NOT NULL DEFAULT '2026-01-01T00:00:00+03',
  demo_cron_enabled    boolean NOT NULL DEFAULT true,    -- АРХ-28 (07 N06): тумблер pg_cron
  updated_by           uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  is_seed              boolean NOT NULL DEFAULT false,
  CONSTRAINT app_settings_single_row_ux UNIQUE (single_row_guard)
);

CREATE TABLE public.view_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES public.users(id) ON DELETE CASCADE, -- NULL — анонимный просмотр E00 (канон ч1)
  screen     varchar(32) NOT NULL,
  at         timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_view_events_screen CHECK (screen ~ '^E[0-9]{2}$')
);
CREATE INDEX idx_view_events_at ON public.view_events USING brin (at);
CREATE INDEX idx_view_events_screen ON public.view_events(screen, at);
CREATE INDEX idx_view_events_funnel ON public.view_events(screen, at, user_id);

COMMIT;
