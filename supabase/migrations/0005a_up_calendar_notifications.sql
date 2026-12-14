-- 0005a UP. Домен «Календарь» (02a §5, G11) + «Уведомления и модерация» (§6):
-- events_calendar, event_participants, notifications. FK на projects/businesses — отложен в 0010 (А.1).
BEGIN;

CREATE TABLE public.events_calendar (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title       varchar(160) NOT NULL,
  type        varchar(10) NOT NULL DEFAULT 'meeting',
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz,
  all_day     boolean NOT NULL DEFAULT false,
  location    varchar(200),
  is_online   boolean NOT NULL DEFAULT false,
  description text,
  project_id  uuid,
  business_id uuid,
  visibility  varchar(8) NOT NULL DEFAULT 'public',
  cancelled_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_events_calendar_title CHECK (length(trim(title)) > 0),
  CONSTRAINT CK_events_calendar_type CHECK (type IN ('meeting','call','dinner','event','deadline','challenge')),
  CONSTRAINT CK_events_calendar_ends_at CHECK (ends_at IS NULL OR all_day OR ends_at > starts_at),
  CONSTRAINT CK_events_calendar_visibility CHECK (visibility IN ('private','public'))
);
CREATE INDEX idx_events_feed ON public.events_calendar(starts_at) WHERE visibility = 'public' AND cancelled_at IS NULL;
CREATE INDEX idx_events_owner ON public.events_calendar(owner_id, starts_at) WHERE cancelled_at IS NULL;
CREATE INDEX idx_events_project ON public.events_calendar(project_id) WHERE project_id IS NOT NULL;
CREATE INDEX idx_events_title_trgm ON public.events_calendar USING gin (title gin_trgm_ops);

CREATE TABLE public.event_participants (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     uuid NOT NULL REFERENCES public.events_calendar(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  response     varchar(10) NOT NULL DEFAULT 'invited',
  responded_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_event_participants_response CHECK (response IN ('invited','going','not_going')),
  CONSTRAINT CK_event_participants_responded_at CHECK (responded_at IS NULL OR response <> 'invited'),
  CONSTRAINT event_participants_pair_ux UNIQUE (event_id, user_id)
);
CREATE INDEX idx_event_part_user ON public.event_participants(user_id, event_id) WHERE response = 'going';
CREATE INDEX idx_event_part_event ON public.event_participants(event_id);

CREATE TABLE public.notifications (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type      varchar(12) NOT NULL,
  payload   jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at   timestamptz,
  actor_id  uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed   boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_notifications_type CHECK (type IN
    ('like','comment','message','challenge','application','broadcast','kyc','moderation')),
  CONSTRAINT CK_notifications_payload CHECK (jsonb_typeof(payload) = 'object' AND payload ? 'deep_link')
);
CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX idx_notifications_user_time ON public.notifications(user_id, created_at DESC);

COMMIT;
