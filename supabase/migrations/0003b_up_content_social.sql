-- 0003b UP. Домен «Контент» (продолжение): stories, follows, reports.
-- follows.target_id полиморфен (user→RESTRICT триггером, project→CASCADE проверкой); FK на projects — отложен в 0010 (А.1).
BEGIN;

CREATE TABLE public.stories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  media       jsonb NOT NULL,
  expires_at  timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  views_count integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_stories_media CHECK (jsonb_typeof(media) = 'object' AND media ? 'url'),
  CONSTRAINT CK_stories_expires_at CHECK (expires_at > created_at),
  CONSTRAINT CK_stories_views_count CHECK (views_count >= 0)
);
CREATE INDEX idx_stories_active ON public.stories(author_id, created_at DESC) WHERE expires_at > now();
CREATE INDEX idx_stories_expires ON public.stories(expires_at);

CREATE TABLE public.follows (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_type varchar(8) NOT NULL,
  target_id   uuid NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_follows_target_type CHECK (target_type IN ('user','project')),
  CONSTRAINT follows_triple_ux UNIQUE (follower_id, target_type, target_id)
);
-- Полиморфная связь: project → projects(id) ON DELETE CASCADE контролируется триггером существования (0012).
CREATE INDEX idx_follows_follower ON public.follows(follower_id, target_type);
CREATE INDEX idx_follows_target ON public.follows(target_type, target_id);

CREATE TABLE public.reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_type varchar(12) NOT NULL,
  target_id   uuid NOT NULL,
  reason_code varchar(40) NOT NULL,
  comment     varchar(500),
  status      varchar(18) NOT NULL DEFAULT 'open',
  resolved_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_reports_target_type CHECK (target_type IN ('post','comment','user','subscription')),
  CONSTRAINT CK_reports_reason_code CHECK (reason_code IN ('spam','misleading','rules_violation','other')),
  CONSTRAINT CK_reports_comment CHECK (comment IS NULL OR length(comment) <= 500),
  CONSTRAINT CK_reports_status CHECK (status IN ('open','reviewing','resolved_keep','resolved_removed','archived')),
  CONSTRAINT CK_reports_resolved_at CHECK (resolved_at IS NULL OR status <> 'open')
);
CREATE INDEX idx_reports_open ON public.reports(created_at) WHERE status IN ('open','reviewing');
CREATE INDEX idx_reports_target ON public.reports(target_type, target_id);

COMMIT;
