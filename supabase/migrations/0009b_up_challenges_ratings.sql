-- 0009b UP. Домен «Десятки» (продолжение): challenges, challenge_progress, ratings, awards.
BEGIN;

CREATE TABLE public.challenges (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       varchar(120) NOT NULL,
  description text NOT NULL,
  rules       jsonb NOT NULL DEFAULT '[]'::jsonb, -- цель: rules @> '{"target_points": N}', сервер гарантирует >0
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  scoring     jsonb NOT NULL DEFAULT '{}'::jsonb, -- {deal:80,course:40,post:5,meeting:20} (R-2)
  prize       varchar(200),
  status      varchar(10) NOT NULL DEFAULT 'upcoming',
  scope       varchar(6) NOT NULL DEFAULT 'ten',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_challenges_title CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  CONSTRAINT CK_challenges_rules CHECK (jsonb_typeof(rules) = 'array'),
  CONSTRAINT CK_challenges_ends_at CHECK (ends_at > starts_at),
  CONSTRAINT CK_challenges_scoring CHECK (jsonb_typeof(scoring) = 'object'),
  CONSTRAINT CK_challenges_status CHECK (status IN ('upcoming','active','finished')),
  CONSTRAINT CK_challenges_scope CHECK (scope IN ('ten','clan'))
);
-- ЦЛ-16: не более одного активного челленджа (канон UNIQUE((true)) заменён индексом по колонке).
CREATE UNIQUE INDEX challenges_one_active_ux ON public.challenges(status) WHERE status = 'active';
CREATE INDEX challenges_schedule_idx ON public.challenges(starts_at, ends_at) WHERE status <> 'finished';

CREATE TABLE public.challenge_progress (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
  ten_id       uuid NOT NULL REFERENCES public.tens(id) ON DELETE CASCADE,
  user_id      uuid REFERENCES public.users(id) ON DELETE SET NULL, -- NULL = агрегат десятки (ТЗ-A04-L03)
  points       int NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_challenge_progress_points CHECK (points >= 0)
);
-- UPSERT-идемпотентность двух строк на десятку (агрегат + личный вклад).
CREATE UNIQUE INDEX challenge_progress_row_ux ON public.challenge_progress(challenge_id, ten_id, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX challenge_progress_ten_idx ON public.challenge_progress(ten_id, challenge_id);

CREATE TABLE public.ratings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period        varchar(6) NOT NULL,
  subject_type  varchar(6) NOT NULL DEFAULT 'ten',
  subject_id    uuid NOT NULL, -- полиморф без FK: целостность — пересчётчик (ЦЛ-17)
  total_points  int NOT NULL DEFAULT 0,
  breakdown     jsonb NOT NULL DEFAULT '{"revenue":0,"activity":0,"learning":0,"deals":0}'::jsonb,
  position      int NOT NULL DEFAULT 1,
  computed_at   timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  is_seed       boolean NOT NULL DEFAULT false,
  CONSTRAINT ratings_slot_ux UNIQUE (period, subject_type, subject_id),
  CONSTRAINT CK_ratings_period CHECK (period IN ('week','month','season')),
  CONSTRAINT CK_ratings_subject_type CHECK (subject_type IN ('ten','clan')),
  CONSTRAINT CK_ratings_total_points CHECK (total_points >= 0),
  CONSTRAINT CK_ratings_breakdown CHECK (breakdown ?& ARRAY['revenue','activity','learning','deals']),
  CONSTRAINT CK_ratings_position CHECK (position >= 1)
);
CREATE INDEX ratings_board_idx ON public.ratings(period, subject_type, position);
CREATE INDEX ratings_points_idx ON public.ratings(period, subject_type, total_points DESC);

CREATE TABLE public.awards (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season       varchar(20) NOT NULL,
  place        int NOT NULL,
  subject_type varchar(6) NOT NULL DEFAULT 'ten',
  subject_id   uuid NOT NULL, -- полиморф без FK (как ratings)
  prize_title  varchar(200) NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT awards_place_ux UNIQUE (season, place, subject_type),
  CONSTRAINT CK_awards_season CHECK (season ~ '^S[0-9]{2}$'),
  CONSTRAINT CK_awards_place CHECK (place BETWEEN 1 AND 10),
  CONSTRAINT CK_awards_subject_type CHECK (subject_type IN ('ten','clan'))
);

COMMIT;
