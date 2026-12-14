-- 0009a UP. Домен «Десятки» (02a §10): clans, tens, ten_members, ten_invites, ten_events.
BEGIN;

CREATE TABLE public.clans (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       varchar(60) NOT NULL,
  emblem_url text,
  points     int NOT NULL DEFAULT 0, -- пишет edge-функция
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_clans_name CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  CONSTRAINT CK_clans_points CHECK (points >= 0)
);
-- UNIQUE(lower(name)) выражением возможен только индексом:
CREATE UNIQUE INDEX clans_name_ux ON public.clans((lower(name)));

CREATE TABLE public.tens (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            varchar(60) NOT NULL,
  emblem_url      text,
  color           varchar(9) NOT NULL DEFAULT '#C9A227',
  clan_id         uuid REFERENCES public.clans(id) ON DELETE SET NULL,
  bio             varchar(200),
  season_points   int NOT NULL DEFAULT 0, -- только score_award/A04 (ЦЛ-12)
  metrics         jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_private_stats boolean NOT NULL DEFAULT true,
  captain_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  is_seed         boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_tens_name CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  CONSTRAINT CK_tens_color CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  CONSTRAINT CK_tens_season_points CHECK (season_points >= 0)
);
-- DDL-4: нормализованная глобальная уникальность имени десятки.
CREATE UNIQUE INDEX tens_name_ux ON public.tens((lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))));
CREATE INDEX tens_rating_idx ON public.tens(season_points DESC);
CREATE INDEX tens_clan_idx ON public.tens(clan_id) WHERE clan_id IS NOT NULL;

CREATE TABLE public.ten_members (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ten_id          uuid NOT NULL REFERENCES public.tens(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  joined_at       timestamptz NOT NULL DEFAULT now(),
  left_at         timestamptz,
  personal_points int NOT NULL DEFAULT 0,
  role            varchar(8) NOT NULL DEFAULT 'member',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  is_seed         boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_ten_members_left_at CHECK (left_at IS NULL OR left_at >= joined_at),
  CONSTRAINT CK_ten_members_personal_points CHECK (personal_points >= 0),
  CONSTRAINT CK_ten_members_role CHECK (role IN ('member','captain'))
);
-- ЦЛ-02: одна активная десятка на пользователя (23508 → ALREADY_IN_TEN).
CREATE UNIQUE INDEX ten_members_one_active_ten_ux ON public.ten_members(user_id) WHERE left_at IS NULL;
CREATE UNIQUE INDEX ten_members_no_duplicate_ux ON public.ten_members(ten_id, user_id) WHERE left_at IS NULL;
CREATE INDEX ten_members_active_members_idx ON public.ten_members(ten_id) WHERE left_at IS NULL;

CREATE TABLE public.ten_invites (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ten_id       uuid NOT NULL REFERENCES public.tens(id) ON DELETE CASCADE,
  from_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  to_user_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status       varchar(10) NOT NULL DEFAULT 'pending',
  expires_at   timestamptz NOT NULL DEFAULT now() + interval '7 days',
  responded_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_ten_invites_status CHECK (status IN ('pending','accepted','declined','expired')),
  CONSTRAINT CK_ten_invites_expires_at CHECK (expires_at > created_at)
);
CREATE UNIQUE INDEX ten_invites_pending_ux ON public.ten_invites(ten_id, to_user_id) WHERE status = 'pending';
CREATE INDEX ten_invites_inbox_idx ON public.ten_invites(to_user_id, status, expires_at) WHERE status = 'pending';
CREATE INDEX ten_invites_expiry_idx ON public.ten_invites(expires_at) WHERE status = 'pending';

CREATE TABLE public.ten_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ten_id      uuid NOT NULL REFERENCES public.tens(id) ON DELETE CASCADE,
  kind        varchar(14) NOT NULL,
  title       varchar(160) NOT NULL,
  points_delta int, -- R-1: сделка +80, курс/тест +40, пост +5, встреча +20, вручную |d|<=1000
  user_id     uuid REFERENCES public.users(id) ON DELETE SET NULL,
  event_date  timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_ten_events_kind CHECK (kind IN
    ('deal','learning','challenge','member_join','member_leave','rating_move'))
);
CREATE INDEX ten_events_ten_idx ON public.ten_events(ten_id, event_date DESC);
CREATE INDEX ten_events_scoring_idx ON public.ten_events(event_date) WHERE points_delta IS NOT NULL;

COMMIT;
