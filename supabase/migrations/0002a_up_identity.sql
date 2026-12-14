-- 0002a UP. Домен «Идентичность» (02a §1): users, profiles, kyc_verification_steps, auth_login_events.
-- G0 (id/created_at/updated_at/is_seed + триггер updated_at вешается пакетно в 0013), G2 varchar+CHECK, G3 каскады.
BEGIN;

CREATE TABLE public.users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone          varchar(20) NOT NULL,
  display_name   varchar(80) NOT NULL,
  avatar_url     text,
  role_set       varchar[]   NOT NULL DEFAULT ARRAY['R3']::varchar[],
  status         varchar(10) NOT NULL DEFAULT 'active',
  blocked_reason varchar(300),
  last_seen_at   timestamptz,
  deleted_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  is_seed        boolean     NOT NULL DEFAULT false,
  CONSTRAINT uq_users_phone UNIQUE (phone),
  CONSTRAINT CK_users_role_set CHECK (role_set <@ ARRAY['R1','R2','R3','R4','R5','R6'] AND cardinality(role_set) >= 1),
  CONSTRAINT CK_users_status CHECK (status IN ('active','blocked')),
  CONSTRAINT CK_users_display_name CHECK (length(trim(display_name)) BETWEEN 2 AND 80)
);
CREATE INDEX idx_users_last_seen ON public.users USING BTREE (last_seen_at DESC NULLS LAST);
CREATE INDEX idx_users_status ON public.users(id) WHERE status = 'blocked';
CREATE INDEX idx_users_active ON public.users(id) WHERE deleted_at IS NULL;

CREATE TABLE public.profiles (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid NOT NULL,
  bio                   varchar(300) NOT NULL DEFAULT '',
  city                  varchar(60),
  gender                varchar(2) NOT NULL DEFAULT 'na',
  direction             varchar(60),
  interests             varchar[] NOT NULL DEFAULT '{}',
  links                 jsonb NOT NULL DEFAULT '[]'::jsonb,
  onboarding_completed  boolean NOT NULL DEFAULT false,
  onboarding_step       smallint NOT NULL DEFAULT 1,
  kyc_status            varchar(12) NOT NULL DEFAULT 'none',
  kyc_steps             jsonb NOT NULL DEFAULT '{"passport":"none","photo":"none","selfie":"none","system":"none"}'::jsonb,
  kyc_provider_ref      varchar(120),
  verified_at           timestamptz,
  feed_filter_presets   jsonb NOT NULL DEFAULT '{}'::jsonb,
  notification_prefs    jsonb NOT NULL DEFAULT '{"likes_comments":true,"chats":true,"challenges":true,"broadcast":true}'::jsonb,
  privacy               jsonb NOT NULL DEFAULT '{"profile_visibility":"all","calendar_visibility":"all"}'::jsonb,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  is_seed               boolean NOT NULL DEFAULT false,
  CONSTRAINT profiles_user_id_ux UNIQUE (user_id),
  CONSTRAINT FK_profiles_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  CONSTRAINT CK_profiles_bio CHECK (length(bio) <= 300),
  CONSTRAINT CK_profiles_gender CHECK (gender IN ('m','f','na')),
  CONSTRAINT CK_profiles_interests CHECK (cardinality(interests) <= 12),
  CONSTRAINT CK_profiles_links CHECK (jsonb_typeof(links) = 'array'),
  CONSTRAINT CK_profiles_onboarding_step CHECK (onboarding_step BETWEEN 1 AND 3),
  CONSTRAINT CK_profiles_kyc_status CHECK (kyc_status IN ('none','in_progress','verified')),
  CONSTRAINT CK_profiles_notification_prefs CHECK (jsonb_typeof(notification_prefs) = 'object')
);
CREATE INDEX idx_profiles_city ON public.profiles(city);
CREATE INDEX idx_profiles_gender ON public.profiles(gender);
CREATE INDEX idx_profiles_onboarding ON public.profiles(user_id) WHERE onboarding_completed = false;
CREATE INDEX idx_profiles_interests ON public.profiles USING gin (interests);

CREATE TABLE public.kyc_verification_steps (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  step_code  varchar(10) NOT NULL,
  sort_order smallint NOT NULL,
  status     varchar(12) NOT NULL DEFAULT 'none',
  started_at timestamptz,
  passed_at  timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT kyc_steps_pair_ux UNIQUE (user_id, step_code),
  CONSTRAINT CK_kyc_verification_steps_step_code CHECK (step_code IN ('passport','photo','selfie','system')),
  CONSTRAINT CK_kyc_verification_steps_sort_order CHECK (sort_order BETWEEN 1 AND 4),
  CONSTRAINT CK_kyc_verification_steps_status CHECK (status IN ('none','in_progress','passed'))
);
CREATE INDEX idx_kyc_steps_user ON public.kyc_verification_steps(user_id, sort_order);

CREATE TABLE public.auth_login_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid REFERENCES public.users(id) ON DELETE SET NULL,
  phone_attempted varchar(20) NOT NULL,
  outcome         varchar(14) NOT NULL,
  method          varchar(12) NOT NULL DEFAULT 'code',
  at              timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  is_seed         boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_auth_login_events_outcome CHECK (outcome IN ('success','wrong_code','new_user','blocked_denied')),
  CONSTRAINT CK_auth_login_events_method CHECK (method IN ('code','demo_preset')),
  CONSTRAINT CK_auth_login_events_phone CHECK (length(phone_attempted) BETWEEN 10 AND 20)
);
CREATE INDEX idx_auth_events_at ON public.auth_login_events(at DESC);
CREATE INDEX idx_auth_events_user ON public.auth_login_events(user_id, at DESC) WHERE user_id IS NOT NULL;

COMMIT;
