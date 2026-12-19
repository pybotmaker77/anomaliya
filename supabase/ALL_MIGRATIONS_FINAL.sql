-- ===== 0001_up_extensions_and_helpers.sql =====
-- 0001 UP. Расширения и служебные функции. Канон: 02a G0/G2/G8, 04 §2.4, 07 §5.2 (АРХ-26).
BEGIN;

-- Тела функций ссылаются на таблицы более поздних миграций — анализ тела отложен до первого вызова.
SET LOCAL check_function_bodies = off;

CREATE EXTENSION IF NOT EXISTS pgcrypto;        -- gen_random_uuid() (G0)
CREATE EXTENSION IF NOT EXISTS pg_trgm;         -- GIN-поиск blog_posts.body / events_calendar.title
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";     -- uuid_generate_v5 для детерминированных seeded-id (G8)

CREATE SCHEMA IF NOT EXISTS app;

-- Namespace «АномалиЯ» для name-based uuidv5 (G8). Фиксирован, не меняется.
CREATE OR REPLACE FUNCTION app.anomaly_ns() RETURNS uuid
LANGUAGE sql IMMUTABLE AS
$$ SELECT 'a7b1c2d3-0a2a-4a11-9c0f-0de11a000001'::uuid $$;

-- G0: единый триггер updated_at для всех 57 таблиц.
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- Текущий пользователь по JWT (auth.uid()-эквивалент).
CREATE OR REPLACE FUNCTION app.jwt_claim(p_claim text) RETURNS text
LANGUAGE sql STABLE SET search_path = public, pg_temp AS
$$ SELECT nullif(current_setting('request.jwt.claims', true), '')::json ->> p_claim $$;

CREATE OR REPLACE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = public, pg_temp AS
$$ SELECT nullif(app.jwt_claim('sub'), '')::uuid $$;

-- 04 §2.4: helper ролей (security definer, чтобы не тянуть profiles в каждую политику).
CREATE OR REPLACE FUNCTION app.auth_role() RETURNS varchar[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT coalesce((SELECT u.role_set FROM public.users u WHERE u.id = app.current_user_id()), '{}') $$;

-- Р-5 админ: R5 в role_set либо service_role JWT.
CREATE OR REPLACE FUNCTION app.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT coalesce(app.jwt_claim('role') IN ('service_role','supabase_admin'), false)
          OR 'R5' = ANY (app.auth_role()) $$;

-- 07 §5.2 АРХ-26: канонический отказ RLS — 42501 + JSON-payload {code,reason,feature_key,action_hint}.
CREATE OR REPLACE FUNCTION app.rls_deny(p_reason text, p_feature_key text DEFAULT NULL,
                                        p_action_hint text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql AS
$$ BEGIN
  RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = json_build_object(
    'code','RLS_DENIED','reason',p_reason,
    'feature_key',p_feature_key,'action_hint',p_action_hint)::text;
END $$;

-- 02a §15.1: машинный код отказа ветки (CHECK-подобный, SQLSTATE 23514, код — начало сообщения).
CREATE OR REPLACE FUNCTION app.fail(p_code text, p_sqlstate text DEFAULT '23514')
RETURNS boolean LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION USING ERRCODE = p_sqlstate, MESSAGE = p_code; END $$;

-- 02a §15.1: отказ запрещённого перехода машины состояний.
CREATE OR REPLACE FUNCTION app.fail_transition(p_from text, p_to text)
RETURNS boolean LANGUAGE plpgsql AS
$$ BEGIN PERFORM app.fail('FORBIDDEN_TRANSITION:' || coalesce(p_from,'null') || E'\2264' || coalesce(p_to,'null')); END $$;

GRANT USAGE ON SCHEMA app TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION app.anomaly_ns(), app.jwt_claim(text), app.is_admin(), app.auth_role(), app.current_user_id(),
     app.rls_deny(text,text,text), app.fail(text,text), app.fail_transition(text,text)
  TO authenticated, anon, service_role;

COMMENT ON SCHEMA app IS 'Служебные функции гейтинга/отказов (02a G9, 04 §2.4, 07 АРХ-26).';

COMMIT;

-- ===== 0002a_up_identity.sql =====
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
  CONSTRAINT CK_users_role_set CHECK (role_set <@ ARRAY['R1','R2','R3','R4','R5','R6']::varchar[] AND cardinality(role_set) >= 1),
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

-- ===== 0002b_up_tariffs_and_features.sql =====
-- 0002b UP. Домен «Тарифы, права доступа, гейтинг» (02a §2): app_features, subscription_plans,
-- plan_options (FK feature_key — отложенный ALTER в 0010, А.2 п.2), entitlements, subscription_changes.
BEGIN;

CREATE TABLE public.app_features (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key              varchar(60) NOT NULL,
  title            varchar(120) NOT NULL,
  benefit_text     varchar(200) NOT NULL DEFAULT 'Только для подписчиков',
  lock_variant     varchar(20) NOT NULL DEFAULT 'lock-inline',
  target_screen    varchar(60) NOT NULL DEFAULT 'E71',
  alt_target_screen varchar(60) DEFAULT 'E72',
  kyc_required     boolean NOT NULL DEFAULT false,
  membership_only  boolean NOT NULL DEFAULT false,
  screen_hint      varchar(40),
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  is_seed          boolean NOT NULL DEFAULT false,
  CONSTRAINT app_features_key_ux UNIQUE (key),
  -- G12/Б-8: ровно 14 ключей словаря 02d §3.2.C0.2, alias удалены.
  CONSTRAINT CK_app_features_key CHECK (key IN (
    'premium_content','project_financials','project_private_chat','project_documents_premium',
    'contract_full_terms','project_participate','contract_create','ten_private_stats',
    'rating_analytics','certificate_paid_download','business_finance','profile_finance_blocks',
    'search_advanced_filters','knowledge_premium_article')),
  CONSTRAINT CK_app_features_lock_variant CHECK (lock_variant IN
    ('lock-card','lock-banner','lock-inline','lock-blur-feed','lock-empty')),
  CONSTRAINT CK_app_features_target_screen CHECK (target_screen IN ('E71','E72','E02')),
  CONSTRAINT CK_app_features_title CHECK (length(trim(title)) > 0),
  CONSTRAINT CK_app_features_benefit_text CHECK (length(trim(benefit_text)) > 0)
);
CREATE INDEX idx_features_kyc ON public.app_features(key) WHERE kyc_required = true;
CREATE INDEX idx_features_membership ON public.app_features(key) WHERE membership_only = true;

CREATE TABLE public.subscription_plans (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code         varchar(30) NOT NULL,
  name         varchar(60) NOT NULL,
  price_month  numeric(12,0) NOT NULL,
  price_year   numeric(12,0),
  features     jsonb NOT NULL DEFAULT '[]'::jsonb,
  feature_keys varchar[] NOT NULL DEFAULT '{}',
  highlight    boolean NOT NULL DEFAULT false,
  sort_order   smallint NOT NULL DEFAULT 100,
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT subscription_plans_code_ux UNIQUE (code),
  CONSTRAINT CK_subscription_plans_code CHECK (code IN ('start','growth','syndicate')),
  CONSTRAINT CK_subscription_plans_name CHECK (length(trim(name)) > 0),
  CONSTRAINT CK_subscription_plans_price_month CHECK (price_month >= 1000),
  -- DDL-8 жёсткий вариант: 10 месячных — нижняя граница годовой цены.
  CONSTRAINT CK_subscription_plans_price_year CHECK (price_year IS NULL OR price_year >= price_month * 10),
  CONSTRAINT CK_subscription_plans_features CHECK (jsonb_typeof(features) = 'array' AND jsonb_array_length(features) >= 1),
  CONSTRAINT CK_subscription_plans_feature_keys CHECK (cardinality(feature_keys) >= 1),
  CONSTRAINT CK_subscription_plans_sort_order CHECK (sort_order BETWEEN 0 AND 9999)
);
CREATE INDEX idx_plans_active_sort ON public.subscription_plans(sort_order) WHERE active = true;
-- Канон «UNIQUE ((true)) WHERE highlight» не исполним (константа в индексе); индекс по колонке с тем же смыслом:
CREATE UNIQUE INDEX subscription_plans_one_highlight_ux ON public.subscription_plans(highlight) WHERE highlight = true;

CREATE TABLE public.plan_options (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code          varchar(40) NOT NULL,
  name          varchar(80) NOT NULL,
  price_month   numeric(12,0) NOT NULL,
  feature_key   varchar(60) NOT NULL,
  available_in  varchar[] NOT NULL DEFAULT '{}',
  active        boolean NOT NULL DEFAULT true,
  sort_order    smallint NOT NULL DEFAULT 100,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  is_seed       boolean NOT NULL DEFAULT false,
  CONSTRAINT plan_options_code_ux UNIQUE (code),
  CONSTRAINT plan_options_feature_key_ux UNIQUE (feature_key),
  CONSTRAINT CK_plan_options_code CHECK (code IN ('invest_radar','boosted_profile','second_business','early_challenges')),
  CONSTRAINT CK_plan_options_name CHECK (length(trim(name)) > 0),
  CONSTRAINT CK_plan_options_price_month CHECK (price_month >= 100),
  CONSTRAINT CK_plan_options_available_in CHECK (available_in <@ ARRAY['start','growth','syndicate']::varchar[]),
  CONSTRAINT CK_plan_options_sort_order CHECK (sort_order BETWEEN 0 AND 9999)
);
-- FK feature_key → app_features(key) ON DELETE RESTRICT — отложенный ALTER (А.2 п.2) в 0010.
CREATE INDEX idx_plan_options_feature ON public.plan_options(feature_key);

COMMIT;

-- ===== 0002c_up_entitlements.sql =====
-- 0002c UP. Домен гейтинга (продолжение, 02a §2): entitlements, subscription_changes.
BEGIN;

CREATE TABLE public.entitlements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL,
  kind            varchar(20) NOT NULL,
  ref_id          uuid,
  feature_keys    varchar[] NOT NULL DEFAULT '{}',
  status          varchar(10) NOT NULL DEFAULT 'active',
  starts_at       timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz,
  granted_by      varchar(20) NOT NULL,
  amount_snapshot numeric(12,0),
  revoked_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  is_seed         boolean NOT NULL DEFAULT false,
  CONSTRAINT FK_entitlements_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  CONSTRAINT CK_entitlements_kind CHECK (kind IN ('subscription_plan','plan_option','qualification','admin_grant','demo_mode')),
  CONSTRAINT CK_entitlements_feature_keys CHECK (cardinality(feature_keys) >= 1),
  CONSTRAINT CK_entitlements_status CHECK (status IN ('active','expired','revoked')),
  CONSTRAINT CK_entitlements_granted_by CHECK (granted_by IN ('self_purchase','qualification','admin','demo_switch')),
  CONSTRAINT CK_entitlements_expires_at CHECK (expires_at IS NULL OR expires_at > starts_at),
  CONSTRAINT CK_entitlements_amount_snapshot CHECK (amount_snapshot IS NULL OR amount_snapshot >= 0),
  CONSTRAINT CK_entitlements_revoked_at CHECK (revoked_at IS NULL OR status = 'revoked')
);
-- ref_id полиморфная ссылка без FK (Д-4); существование цели — триггер ЦЛ-15 (0012).
CREATE INDEX idx_entitlements_user_active ON public.entitlements(user_id, expires_at) WHERE status = 'active';
CREATE INDEX idx_entitlements_ref ON public.entitlements(kind, ref_id) WHERE ref_id IS NOT NULL;
CREATE INDEX idx_entitlements_expires ON public.entitlements(id) WHERE status = 'active' AND expires_at IS NOT NULL;
-- Частичные уникальности активных выдач [СШИВКА из ч2]:
CREATE UNIQUE INDEX entitlements_one_active_plan_ux ON public.entitlements(user_id) WHERE kind = 'subscription_plan' AND status = 'active';
CREATE UNIQUE INDEX entitlements_one_active_option_ux ON public.entitlements(user_id, ref_id) WHERE kind = 'plan_option' AND status = 'active';
CREATE UNIQUE INDEX entitlements_one_active_qualification_ux ON public.entitlements(user_id, ref_id) WHERE kind = 'qualification' AND status = 'active';

CREATE TABLE public.subscription_changes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL,
  action         varchar(20) NOT NULL,
  from_plan_code varchar(30),
  to_plan_code   varchar(30),
  option_code    varchar(40),
  entitlement_id uuid REFERENCES public.entitlements(id) ON DELETE SET NULL,
  actor_id       uuid REFERENCES public.users(id) ON DELETE SET NULL,
  at             timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  is_seed        boolean NOT NULL DEFAULT false,
  CONSTRAINT FK_subscription_changes_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  CONSTRAINT CK_subscription_changes_action CHECK (action IN
    ('subscribe','change_plan','cancel','add_option','remove_option','admin_grant','revoke','demo_reset')),
  CONSTRAINT CK_subscription_changes_from_plan_code CHECK (from_plan_code IS NULL OR from_plan_code IN ('start','growth','syndicate')),
  CONSTRAINT CK_subscription_changes_to_plan_code CHECK (to_plan_code IS NULL OR to_plan_code IN ('start','growth','syndicate'))
);
CREATE INDEX idx_subs_changes_user ON public.subscription_changes(user_id, at DESC);
CREATE INDEX idx_subs_changes_action ON public.subscription_changes(action, at);

COMMIT;

-- ===== 0003a_up_content_posts.sql =====
-- 0003a UP. Домен «Контент и лента» (02a §3): blog_posts, comments, likes.
-- FK blog_posts.business_id/project_id ведут в домены 7–8 (ещё не созданы) — отложенный ALTER в 0010 (А.1).
BEGIN;

CREATE TABLE public.blog_posts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(), -- генерируется клиентом (идемпотентность ТЗ-E14-L07)
  author_id         uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  business_id       uuid,
  project_id        uuid,
  kind              varchar(12) NOT NULL DEFAULT 'post',
  title             varchar(160),
  body              text NOT NULL,
  media             jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_premium        boolean NOT NULL DEFAULT false,
  status            varchar(10) NOT NULL DEFAULT 'draft',
  deleted_at        timestamptz,
  moderation_status varchar(16) NOT NULL DEFAULT 'pending_ai',
  ai_verdict        jsonb,
  moderation_reason varchar(300),
  likes_count       integer NOT NULL DEFAULT 0,
  comments_count    integer NOT NULL DEFAULT 0,
  edited_at         timestamptz,
  published_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  is_seed           boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_blog_posts_kind CHECK (kind IN ('post','announcement')),
  CONSTRAINT CK_blog_posts_title CHECK (title IS NULL OR length(title) <= 160),
  CONSTRAINT CK_blog_posts_body CHECK (length(trim(body)) > 0 OR status = 'draft'),
  CONSTRAINT CK_blog_posts_media CHECK (jsonb_typeof(media) = 'array' AND jsonb_array_length(media) <= 4),
  CONSTRAINT CK_blog_posts_status CHECK (status IN ('draft','published','deleted')),
  CONSTRAINT CK_blog_posts_deleted_at CHECK (deleted_at IS NULL OR status = 'deleted'),
  CONSTRAINT CK_blog_posts_moderation_status CHECK (moderation_status IN
    ('pending_ai','approved_auto','approved_human','flagged_ai','removed')),
  CONSTRAINT CK_blog_posts_likes_count CHECK (likes_count >= 0),
  CONSTRAINT CK_blog_posts_comments_count CHECK (comments_count >= 0),
  CONSTRAINT CK_blog_posts_published_at CHECK (published_at IS NULL OR status <> 'draft')
);
CREATE INDEX idx_posts_feed ON public.blog_posts(published_at DESC) WHERE status = 'published' AND moderation_status IN ('approved_auto','approved_human');
CREATE INDEX idx_posts_author ON public.blog_posts(author_id, published_at DESC) WHERE status = 'published';
CREATE INDEX idx_posts_drafts ON public.blog_posts(author_id, updated_at DESC) WHERE status = 'draft';
CREATE INDEX idx_posts_business ON public.blog_posts(business_id, published_at DESC) WHERE status = 'published' AND business_id IS NOT NULL;
CREATE INDEX idx_posts_project ON public.blog_posts(project_id, published_at DESC) WHERE status = 'published' AND project_id IS NOT NULL;
CREATE INDEX idx_posts_moderation ON public.blog_posts(created_at) WHERE moderation_status IN ('pending_ai','flagged_ai');
CREATE INDEX idx_posts_body_trgm ON public.blog_posts USING gin (body gin_trgm_ops);

CREATE TABLE public.comments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id       uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
  author_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  parent_id     uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  body          varchar(1000) NOT NULL,
  status        varchar(10) NOT NULL DEFAULT 'active',
  removed_reason varchar(300),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  is_seed       boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_comments_body CHECK (length(trim(body)) BETWEEN 1 AND 1000),
  CONSTRAINT CK_comments_status CHECK (status IN ('active','removed'))
);
-- trg_comments_depth (ровно 1 уровень) — 0012.
CREATE INDEX idx_comments_post ON public.comments(post_id, created_at) WHERE status = 'active';
CREATE INDEX idx_comments_parent ON public.comments(parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX idx_comments_author ON public.comments(author_id, created_at DESC) WHERE status = 'active';

CREATE TABLE public.likes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT likes_pair_ux UNIQUE (post_id, user_id)
);
CREATE INDEX idx_likes_user ON public.likes(user_id, created_at DESC);

COMMIT;

-- ===== 0003b_up_content_social.sql =====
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
CREATE INDEX idx_stories_active ON public.stories(author_id, expires_at);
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

-- ===== 0004_up_messenger.sql =====
-- 0004 UP. Домен «Мессенджер» (02a §4) + community_profile (домен 1, отложен из-за FK на chats).
-- FK chats.linked_project_id / linked_contract_id — отложенный ALTER в 0010 (А.1); UNIQUE contract-чата здесь.
BEGIN;

CREATE TABLE public.chats (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type                varchar(10) NOT NULL,
  title               varchar(120),
  avatar_url          text,
  linked_project_id   uuid,
  linked_contract_id  uuid,
  visibility          varchar(8) NOT NULL DEFAULT 'open',
  pinned_context      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by          uuid REFERENCES public.users(id) ON DELETE SET NULL,
  last_message_at     timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  is_seed             boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_chats_type CHECK (type IN ('direct','group','project','contract','support')),
  CONSTRAINT CK_chats_title CHECK (title IS NULL OR length(trim(title)) <= 120),
  CONSTRAINT CK_chats_visibility CHECK (visibility IN ('open','closed')),
  CONSTRAINT CK_chats_pinned_context CHECK (jsonb_typeof(pinned_context) = 'object')
);
-- Ровно один чат контракта (заммок гонок get_or_create_contract_chat, ТРАНЗ-3):
CREATE UNIQUE INDEX chats_linked_contract_ux ON public.chats(linked_contract_id) WHERE linked_contract_id IS NOT NULL;
CREATE INDEX idx_chats_project ON public.chats(linked_project_id) WHERE linked_project_id IS NOT NULL;
CREATE INDEX idx_chats_last_msg ON public.chats(last_message_at DESC NULLS LAST);

CREATE TABLE public.chat_members (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id     uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role        varchar(6) NOT NULL DEFAULT 'member',
  joined_at   timestamptz NOT NULL DEFAULT now(),
  muted_until timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_chat_members_role CHECK (role IN ('member','admin')),
  CONSTRAINT chat_members_pair_ux UNIQUE (chat_id, user_id)
);
CREATE INDEX idx_chat_members_user ON public.chat_members(user_id, chat_id);
CREATE INDEX idx_chat_members_chat ON public.chat_members(chat_id);

CREATE TABLE public.messages (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(), -- клиентский uuid (optimistic-пузырь)
  chat_id        uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_id      uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  kind           varchar(8) NOT NULL DEFAULT 'text',
  body           text,
  media_url      text,
  system_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_by        uuid[] NOT NULL DEFAULT '{}',
  delivered_at   timestamptz,
  client_ref     varchar(40),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  is_seed        boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_messages_kind CHECK (kind IN ('text','image','system')),
  CONSTRAINT CK_messages_body CHECK (kind = 'system' OR length(trim(body)) BETWEEN 1 AND 4000),
  CONSTRAINT CK_messages_media_url CHECK (kind <> 'image' OR media_url IS NOT NULL),
  CONSTRAINT CK_messages_system_payload CHECK (kind <> 'system' OR jsonb_typeof(system_payload) = 'object')
);
CREATE UNIQUE INDEX uq_messages_client_ref ON public.messages(client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX idx_messages_chat_time ON public.messages USING BTREE (chat_id, created_at DESC);

CREATE TABLE public.bot_replies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern_hint varchar(120),
  reply_text  varchar(1000) NOT NULL,
  delay_ms    integer NOT NULL DEFAULT 3000,
  scope       varchar(8) NOT NULL DEFAULT 'any',
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_bot_replies_reply_text CHECK (length(trim(reply_text)) BETWEEN 1 AND 1000),
  CONSTRAINT CK_bot_replies_delay_ms CHECK (delay_ms BETWEEN 2000 AND 5000),
  CONSTRAINT CK_bot_replies_scope CHECK (scope IN ('any','direct','support'))
);
CREATE INDEX idx_bot_replies_pick ON public.bot_replies(scope, active);

-- Единственная строка бренда комьюнити (G6 single_row_guard). FK support_chat_id → chats — отложенный ALTER (А.2 п.1) в 0010.
CREATE TABLE public.community_profile (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  single_row_guard       boolean NOT NULL DEFAULT true,
  name                   varchar(120) NOT NULL,
  tagline                varchar(200) NOT NULL DEFAULT 'Эксклюзивное пространство для участников',
  logo_url               text,
  theme_overrides        jsonb NOT NULL DEFAULT '{}'::jsonb,
  support_chat_id        uuid,
  legal_disclaimer_invest varchar(500) NOT NULL DEFAULT
    'Платформа не является инвестиционной платформой и не гарантирует доходность. Расчёты участники производят напрямую между собой',
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  is_seed                boolean NOT NULL DEFAULT false,
  CONSTRAINT community_profile_single_row_ux UNIQUE (single_row_guard),
  CONSTRAINT CK_community_profile_name CHECK (length(trim(name)) > 0),
  CONSTRAINT CK_community_profile_tagline CHECK (length(trim(tagline)) > 0),
  CONSTRAINT CK_community_profile_theme_overrides CHECK (jsonb_typeof(theme_overrides) = 'object')
);

COMMIT;

-- ===== 0005a_up_calendar_notifications.sql =====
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

-- ===== 0005b_up_moderation_settings.sql =====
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

-- ===== 0006_up_businesses.sql =====
-- 0006 UP. Домен «Бизнесы» (02a §7): businesses. Циклическая FK businesses.project_id ↔ projects —
-- колонка без inline-FK; ALTER NOT VALID + VALIDATE в 0010 (А.2 п.3, вердикт DDL-7, без DEFERRABLE).
BEGIN;

CREATE TABLE public.businesses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name        varchar(120) NOT NULL,
  industry    varchar(60) NOT NULL DEFAULT 'other',
  city        varchar(60),
  stage       varchar(16) NOT NULL DEFAULT 'idea',
  description text,
  finance     jsonb NOT NULL DEFAULT '{}'::jsonb, -- скрыт RLS от не-владельцев без entitlement business_finance
  logo_url    text,
  site_url    text,
  tg_url      text,
  project_id  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_businesses_name CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT CK_businesses_industry CHECK (industry IN
    ('ho.reca','retail','it','production','construction','education','services','finance','logistics','other')),
  CONSTRAINT CK_businesses_stage CHECK (stage IN ('idea','u1m','1_10m','over_10m')),
  CONSTRAINT CK_businesses_description CHECK (description IS NULL OR char_length(description) <= 2000),
  CONSTRAINT CK_businesses_logo_url CHECK (logo_url IS NULL OR logo_url ~ '^https?://'),
  CONSTRAINT CK_businesses_site_url CHECK (site_url IS NULL OR site_url ~ '^https?://'),
  CONSTRAINT CK_businesses_tg_url CHECK (tg_url IS NULL OR tg_url ~ '^https?://')
);
CREATE INDEX businesses_owner_idx ON public.businesses(owner_id, updated_at DESC);
CREATE INDEX businesses_industry_idx ON public.businesses(industry, city);
CREATE UNIQUE INDEX businesses_owner_name_ux ON public.businesses(owner_id, lower(name)) WHERE project_id IS NULL;

COMMIT;

-- ===== 0007a_up_projects_core.sql =====
-- 0007a UP. Домен «Проекты и участие» (02a §8): projects, project_metrics, project_events.
BEGIN;

CREATE TABLE public.projects (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id           uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  business_id         uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  title               varchar(160) NOT NULL,
  cover_url           text,
  description         text NOT NULL,
  sector              varchar(60) NOT NULL,
  raise_amount        numeric(12,0) NOT NULL DEFAULT 0,
  raised_amount       numeric(12,0) NOT NULL DEFAULT 0, -- пишет только сервер (ЦЛ-09)
  min_ticket          numeric(12,0) NOT NULL DEFAULT 0,
  term_months         int NOT NULL DEFAULT 12,
  expected_return_pct numeric(5,2),
  risks               jsonb NOT NULL DEFAULT '[]'::jsonb,
  collateral          varchar(300),
  slots_total         int NOT NULL DEFAULT 10,
  status              varchar(16) NOT NULL DEFAULT 'draft',
  reject_reason       varchar(300),
  listed_at           timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  is_seed             boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_projects_title CHECK (char_length(btrim(title)) BETWEEN 3 AND 160),
  CONSTRAINT CK_projects_description CHECK (char_length(description) >= 20),
  -- DDL-1: диапазон витринный 100 тыс.…50 млн.
  CONSTRAINT CK_projects_raise_amount CHECK (raise_amount BETWEEN 100000 AND 50000000),
  CONSTRAINT CK_projects_raised_amount CHECK (raised_amount >= 0),
  CONSTRAINT CK_projects_min_ticket CHECK (min_ticket >= 0 AND min_ticket <= raise_amount),
  CONSTRAINT CK_projects_term_months CHECK (term_months BETWEEN 1 AND 600),
  CONSTRAINT CK_projects_expected_return_pct CHECK (expected_return_pct IS NULL OR expected_return_pct BETWEEN 0 AND 200),
  CONSTRAINT CK_projects_risks CHECK (jsonb_typeof(risks) = 'array'),
  CONSTRAINT CK_projects_slots_total CHECK (slots_total BETWEEN 1 AND 100),
  CONSTRAINT CK_projects_status CHECK (status IN
    ('draft','moderating','rejected','collecting','funded','running','completed')),
  CONSTRAINT CK_projects_reject_reason CHECK (reject_reason IS NULL OR char_length(reject_reason) >= 5)
);
CREATE INDEX projects_showcase_idx ON public.projects(status, raise_amount DESC, created_at DESC) WHERE status IN ('collecting','funded','running');
CREATE INDEX projects_author_idx ON public.projects(author_id, status);
CREATE INDEX projects_sector_idx ON public.projects(sector) WHERE status = 'collecting';
CREATE INDEX projects_business_idx ON public.projects(business_id) WHERE business_id IS NOT NULL;

CREATE TABLE public.project_metrics (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name       varchar(80) NOT NULL,
  plan       varchar(40),
  fact       varchar(40),
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_project_metrics_name CHECK (char_length(btrim(name)) BETWEEN 1 AND 80)
);
CREATE INDEX project_metrics_project_idx ON public.project_metrics(project_id, sort_order);

CREATE TABLE public.project_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  event_type varchar(16) NOT NULL DEFAULT 'milestone',
  title      varchar(160) NOT NULL,
  detail     text,
  event_date timestamptz NOT NULL DEFAULT now(),
  delta_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_project_events_event_type CHECK (event_type IN ('status','milestone','funding','participant','blog'))
);
CREATE INDEX project_events_project_idx ON public.project_events(project_id, event_date DESC);
CREATE INDEX project_events_feed_idx ON public.project_events(event_date DESC) WHERE event_type IN ('status','funding');

COMMIT;

-- ===== 0007b_up_projects_participation.sql =====
-- 0007b UP. Домен «Проекты» (продолжение): project_participants, project_documents.
BEGIN;

CREATE TABLE public.project_participants (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role          varchar(12) NOT NULL DEFAULT 'investor',
  amount        numeric(12,0) NOT NULL DEFAULT 0,
  share_pct     numeric(5,2),
  status        varchar(12) NOT NULL DEFAULT 'requested',
  decision_note varchar(300),
  decided_by    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  decided_at    timestamptz,
  signed_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  is_seed       boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_project_participants_role CHECK (role IN ('author','investor','partner')),
  CONSTRAINT CK_project_participants_amount CHECK (amount >= 0),
  CONSTRAINT CK_project_participants_share_pct CHECK (share_pct IS NULL OR share_pct BETWEEN 0 AND 100),
  CONSTRAINT CK_project_participants_status CHECK (status IN
    ('requested','approved','signed','topped_up','exited','declined','withdrawn')),
  CONSTRAINT CK_project_participants_decision_note CHECK (decision_note IS NULL OR char_length(decision_note) >= 5)
);
-- ЦЛ-03: один активный ряд на пару (частичный unique).
CREATE UNIQUE INDEX project_participants_active_ux ON public.project_participants(project_id, user_id)
  WHERE status IN ('requested','approved','signed','topped_up');
CREATE INDEX project_participants_project_idx ON public.project_participants(project_id, user_id)
  WHERE status IN ('approved','signed','topped_up');
CREATE INDEX project_participants_user_idx ON public.project_participants(user_id, status);
CREATE INDEX project_participants_author_idx ON public.project_participants(project_id) WHERE role = 'author';

CREATE TABLE public.project_documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  doc_type    varchar(12) NOT NULL DEFAULT 'other',
  title       varchar(160) NOT NULL,
  file_url    text NOT NULL,
  size_bytes  bigint,
  is_premium  boolean NOT NULL DEFAULT false,
  for_user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_project_documents_doc_type CHECK (doc_type IN ('offer','agreement','appendix','report','other')),
  CONSTRAINT CK_project_documents_file_url CHECK (file_url ~ '^https?://'),
  -- DDL-5: лимит 20 МБ.
  CONSTRAINT CK_project_documents_size_bytes CHECK (size_bytes IS NULL OR size_bytes BETWEEN 1 AND 20971520)
);
CREATE INDEX project_documents_project_idx ON public.project_documents(project_id, doc_type);
CREATE INDEX project_documents_private_idx ON public.project_documents(for_user_id) WHERE for_user_id IS NOT NULL;

COMMIT;

-- ===== 0008a_up_contracts.sql =====
-- 0008a UP. Домен «Короткие контракты (займы)» (02a §9): contracts, contract_offers.
BEGIN;

CREATE TABLE public.contracts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code               varchar(20) NOT NULL,
  borrower_id        uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  lender_id          uuid REFERENCES public.users(id) ON DELETE SET NULL, -- NULL до выбора отклика (ЦЛ-07)
  guarantor_id       uuid REFERENCES public.users(id) ON DELETE SET NULL,
  amount             numeric(12,0) NOT NULL,
  term_days          int NOT NULL DEFAULT 30,
  rate_pct           numeric(5,2) NOT NULL DEFAULT 10,
  overpay            numeric(12,0) NOT NULL DEFAULT 0,  -- только сервер (ЦЛ-09)
  total_due          numeric(12,0) NOT NULL DEFAULT 0,  -- только сервер (ЦЛ-09)
  schedule           varchar(12) NOT NULL DEFAULT 'end_of_term',
  purpose            varchar(140) NOT NULL,
  conditions         varchar(500),
  collateral_type    varchar(12) NOT NULL DEFAULT 'none',
  collateral_detail  varchar(300),
  due_date           date NOT NULL,
  status             varchar(12) NOT NULL DEFAULT 'draft',
  is_public          boolean NOT NULL DEFAULT true,
  signed_at_borrower timestamptz,
  signed_at_lender   timestamptz,
  borrower_rating    numeric(3,2),
  published_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  is_seed            boolean NOT NULL DEFAULT false,
  CONSTRAINT contracts_code_ux UNIQUE (code),
  CONSTRAINT CK_contracts_code CHECK (code ~ '^AN-[0-9]{4}-[0-9]{3,6}$'),
  CONSTRAINT CK_contracts_amount CHECK (amount BETWEEN 10000 AND 1000000),
  CONSTRAINT CK_contracts_term_days CHECK (term_days BETWEEN 1 AND 730),
  CONSTRAINT CK_contracts_rate_pct CHECK (rate_pct BETWEEN 1 AND 50),
  CONSTRAINT CK_contracts_overpay CHECK (overpay >= 0),
  CONSTRAINT CK_contracts_total_due CHECK (total_due >= amount),
  CONSTRAINT CK_contracts_schedule CHECK (schedule IN ('end_of_term','monthly')),
  CONSTRAINT CK_contracts_purpose CHECK (char_length(btrim(purpose)) BETWEEN 3 AND 140),
  CONSTRAINT CK_contracts_collateral_type CHECK (collateral_type IN ('none','surety','pledge','personal')),
  CONSTRAINT CK_contracts_status CHECK (status IN ('draft','proposed','signed','active','completed','overdue')),
  CONSTRAINT CK_contracts_borrower_rating CHECK (borrower_rating IS NULL OR borrower_rating BETWEEN 0 AND 5)
);
CREATE INDEX contracts_showcase_idx ON public.contracts(due_date, amount DESC) WHERE status = 'proposed' AND is_public = true;
CREATE INDEX contracts_borrower_idx ON public.contracts(borrower_id, status);
CREATE INDEX contracts_lender_idx ON public.contracts(lender_id, status) WHERE lender_id IS NOT NULL;
CREATE INDEX contracts_overdue_scan_idx ON public.contracts(due_date) WHERE status = 'active';

CREATE TABLE public.contract_offers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id    uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  lender_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount_offered numeric(12,0) NOT NULL,
  message        varchar(300),
  status         varchar(12) NOT NULL DEFAULT 'pending',
  decided_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  is_seed        boolean NOT NULL DEFAULT false,
  -- DDL-3: повторный отклик после withdrawn невозможен на Э1 (осознанно).
  CONSTRAINT contract_offers_pair_ux UNIQUE (contract_id, lender_id),
  CONSTRAINT CK_contract_offers_amount_offered CHECK (amount_offered BETWEEN 10000 AND 1000000),
  CONSTRAINT CK_contract_offers_status CHECK (status IN ('pending','accepted','rejected','withdrawn'))
);
CREATE INDEX contract_offers_contract_idx ON public.contract_offers(contract_id, status);
-- ЦЛ-10 третья линия: ровно один accepted-отклик на контракт.
CREATE UNIQUE INDEX contract_offers_accepted_ux ON public.contract_offers(contract_id) WHERE status = 'accepted';

COMMIT;

-- ===== 0008b_up_contract_journal.sql =====
-- 0008b UP. Домен «Займы» (продолжение): contract_events, contract_documents.
BEGIN;

CREATE TABLE public.contract_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  from_status varchar(12),
  to_status   varchar(12) NOT NULL,
  actor_id    uuid REFERENCES public.users(id) ON DELETE SET NULL, -- NULL — системный переход (cron)
  note        varchar(300),
  event_date  timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_contract_events_from_status CHECK (from_status IS NULL OR from_status IN
    ('draft','proposed','signed','active','completed','overdue')),
  CONSTRAINT CK_contract_events_to_status CHECK (to_status IN
    ('draft','proposed','signed','active','completed','overdue')),
  CONSTRAINT CK_contract_events_note CHECK (note IS NULL OR char_length(note) >= 5)
);
CREATE INDEX contract_events_contract_idx ON public.contract_events(contract_id, event_date DESC);

CREATE TABLE public.contract_documents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id   uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  doc_type      varchar(14) NOT NULL DEFAULT 'loan_agreement',
  title         varchar(160) NOT NULL,
  file_url      text NOT NULL,
  version       int NOT NULL DEFAULT 1,
  generated_at  timestamptz NOT NULL DEFAULT now(),
  quality_flag  varchar(24),
  watermark     varchar(24),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  is_seed       boolean NOT NULL DEFAULT false,
  CONSTRAINT contract_documents_version_ux UNIQUE (contract_id, doc_type, version),
  CONSTRAINT CK_contract_documents_doc_type CHECK (doc_type IN ('loan_agreement','receipt','act','other')),
  CONSTRAINT CK_contract_documents_file_url CHECK (file_url ~ '^https?://'),
  CONSTRAINT CK_contract_documents_version CHECK (version >= 1),
  CONSTRAINT CK_contract_documents_quality_flag CHECK (quality_flag IS NULL OR quality_flag IN ('partial_names')),
  CONSTRAINT CK_contract_documents_watermark CHECK (watermark IS NULL OR watermark IN ('project_draft'))
);
CREATE INDEX contract_documents_latest_idx ON public.contract_documents(contract_id, doc_type, version DESC);

COMMIT;

-- ===== 0009a_up_tens.sql =====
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

-- ===== 0009b_up_challenges_ratings.sql =====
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

-- ===== 0009c_up_knowledge.sql =====
-- 0009c UP. Домен «База знаний и квалификация» (02a §11): knowledge_sections, knowledge_articles
-- (FK qualification_requirement_id — отложенный ALTER в 0010, А.2 п.4), article_progress, test_questions, test_attempts.
BEGIN;

CREATE TABLE public.knowledge_sections (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title       varchar(80) NOT NULL,
  cover_url   text,
  description varchar(300),
  sort_order  int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_knowledge_sections_title CHECK (char_length(btrim(title)) BETWEEN 2 AND 80)
);
CREATE INDEX knowledge_sections_sort_idx ON public.knowledge_sections(sort_order);

CREATE TABLE public.knowledge_articles (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id                  uuid NOT NULL REFERENCES public.knowledge_sections(id) ON DELETE RESTRICT,
  kind                        varchar(8) NOT NULL DEFAULT 'article',
  title                       varchar(160) NOT NULL,
  cover_url                   text,
  body                        jsonb NOT NULL DEFAULT '[]'::jsonb,
  read_minutes                int,
  is_premium                  boolean NOT NULL DEFAULT false,
  qualification_requirement_id uuid, -- FK → qualification_requirements: отложенный ALTER (А.2 п.4)
  pass_threshold_pct          int NOT NULL DEFAULT 70,
  sort_order                  int NOT NULL DEFAULT 0,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now(),
  is_seed                     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_knowledge_articles_kind CHECK (kind IN ('article','course','test')),
  CONSTRAINT CK_knowledge_articles_title CHECK (char_length(btrim(title)) BETWEEN 3 AND 160),
  CONSTRAINT CK_knowledge_articles_body CHECK (jsonb_typeof(body) = 'array'),
  CONSTRAINT CK_knowledge_articles_read_minutes CHECK (read_minutes IS NULL OR read_minutes BETWEEN 1 AND 600),
  CONSTRAINT CK_knowledge_articles_pass_threshold_pct CHECK (pass_threshold_pct BETWEEN 1 AND 100)
);
CREATE INDEX knowledge_articles_catalog_idx ON public.knowledge_articles(section_id, sort_order);
CREATE INDEX knowledge_articles_feed_idx ON public.knowledge_articles(created_at DESC) WHERE kind = 'article';
CREATE INDEX knowledge_articles_req_idx ON public.knowledge_articles(qualification_requirement_id) WHERE qualification_requirement_id IS NOT NULL;

CREATE TABLE public.article_progress (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id   uuid NOT NULL REFERENCES public.knowledge_articles(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  progress_pct int NOT NULL DEFAULT 0, -- не уменьшается (ЦЛ-13, триггер 0012)
  completed_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT article_progress_pair_ux UNIQUE (article_id, user_id),
  CONSTRAINT CK_article_progress_progress_pct CHECK (progress_pct BETWEEN 0 AND 100)
);
CREATE INDEX article_progress_user_idx ON public.article_progress(user_id, progress_pct);

CREATE TABLE public.test_questions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id    uuid NOT NULL REFERENCES public.knowledge_articles(id) ON DELETE CASCADE,
  question      varchar(300) NOT NULL,
  options       jsonb NOT NULL,
  correct_index int NOT NULL DEFAULT 0, -- скрыт RLS от authenticated (ТЗ-БЕЗ-05)
  sort_order    int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  is_seed       boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_test_questions_options CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) BETWEEN 2 AND 6)
);
CREATE INDEX test_questions_article_idx ON public.test_questions(article_id, sort_order);

CREATE TABLE public.test_attempts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id      uuid NOT NULL REFERENCES public.knowledge_articles(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  score_pct    int NOT NULL DEFAULT 0, -- считает сервер (ЦЛ-09)
  passed       boolean NOT NULL DEFAULT false,
  answers      jsonb NOT NULL DEFAULT '{}'::jsonb,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_test_attempts_score_pct CHECK (score_pct BETWEEN 0 AND 100),
  CONSTRAINT CK_test_attempts_answers CHECK (jsonb_typeof(answers) = 'object')
);
CREATE INDEX test_attempts_user_idx ON public.test_attempts(user_id, test_id, passed);
CREATE INDEX test_attempts_learning_idx ON public.test_attempts(attempted_at) WHERE passed = true;

COMMIT;

-- ===== 0009d_up_qualification_misc.sql =====
-- 0009d UP. Домен «Квалификация и сертификаты» (02a §11) + монетизация-demo (§12) + служебное (§13):
-- qualifications, qualification_requirements, qualification_progress, certificates, payments_demo, audit_log.
BEGIN;

CREATE TABLE public.qualifications (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                      varchar(32) NOT NULL,
  name                      varchar(80) NOT NULL,
  description               text,
  requires_qualification_id uuid REFERENCES public.qualifications(id) ON DELETE RESTRICT, -- цикл гасит сервер при сохранении
  alt_paid_plan             varchar(32),
  feature_keys              varchar(60)[] NOT NULL DEFAULT '{}',
  sort_order                int NOT NULL DEFAULT 0,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  is_seed                   boolean NOT NULL DEFAULT false,
  CONSTRAINT qualifications_code_ux UNIQUE (code),
  -- DDL-6: четыре кода — канон.
  CONSTRAINT CK_qualifications_code CHECK (code IN
    ('investor_basic','investor_loans','project_author','community_moderator')),
  CONSTRAINT CK_qualifications_feature_keys CHECK (array_length(feature_keys,1) >= 1)
);

CREATE TABLE public.qualification_requirements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  qualification_id uuid NOT NULL REFERENCES public.qualifications(id) ON DELETE CASCADE,
  type            varchar(10) NOT NULL,
  ref_id          uuid, -- полиморф course/test → knowledge_articles.id; триггер ЦЛ-14 (0012)
  label           varchar(140) NOT NULL,
  sort_order      int NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  is_seed         boolean NOT NULL DEFAULT false,
  CONSTRAINT qual_req_order_ux UNIQUE (qualification_id, sort_order),
  CONSTRAINT CK_qualification_requirements_type CHECK (type IN ('course','test','document','payment'))
);
CREATE INDEX qual_req_ref_idx ON public.qualification_requirements(ref_id) WHERE ref_id IS NOT NULL;

CREATE TABLE public.qualification_progress (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  requirement_id uuid NOT NULL REFERENCES public.qualification_requirements(id) ON DELETE CASCADE,
  status        varchar(6) NOT NULL DEFAULT 'todo', -- done ставит сервер
  score         int,
  completed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  is_seed       boolean NOT NULL DEFAULT false,
  CONSTRAINT qual_progress_pair_ux UNIQUE (user_id, requirement_id),
  CONSTRAINT CK_qualification_progress_status CHECK (status IN ('todo','done')),
  CONSTRAINT CK_qualification_progress_score CHECK (score IS NULL OR score BETWEEN 0 AND 100)
);
CREATE INDEX qual_progress_user_idx ON public.qualification_progress(user_id, status);

CREATE TABLE public.certificates (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  article_id uuid NOT NULL REFERENCES public.knowledge_articles(id) ON DELETE RESTRICT,
  number    varchar(30) NOT NULL,
  title     varchar(160) NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  is_paid   boolean NOT NULL DEFAULT false,
  price     numeric(12,0),
  pdf_url   text,
  status    varchar(8) NOT NULL DEFAULT 'issued',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed   boolean NOT NULL DEFAULT false,
  CONSTRAINT certificates_number_ux UNIQUE (number),
  CONSTRAINT CK_certificates_number CHECK (number ~ '^AN-CERT-[0-9]{6}$'),
  CONSTRAINT CK_certificates_price CHECK (price IS NULL OR (price > 0 AND is_paid = true)),
  CONSTRAINT CK_certificates_pdf_url CHECK (pdf_url IS NULL OR pdf_url ~ '^https?://'),
  CONSTRAINT CK_certificates_status CHECK (status IN ('issued','revoked'))
);
CREATE INDEX certificates_user_idx ON public.certificates(user_id, issued_at DESC) WHERE status = 'issued';

CREATE TABLE public.payments_demo (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan_code    varchar(30),  -- слабая ссылка subscription_plans.code (журнал переживает правку тарифа)
  option_code  varchar(40),  -- слабая ссылка plan_options.code
  period       varchar(6) NOT NULL DEFAULT 'month',
  amount       numeric(12,0) NOT NULL, -- пишет сервер из справочника (ЦЛ-09)
  status       varchar(10) NOT NULL DEFAULT 'simulated',
  simulated_at timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_payments_demo_period CHECK (period IN ('month','year','option')),
  CONSTRAINT CK_payments_demo_amount CHECK (amount > 0),
  CONSTRAINT CK_payments_demo_status CHECK (status IN ('simulated','failed'))
);
CREATE INDEX payments_demo_users_idx ON public.payments_demo(simulated_at, user_id);
CREATE INDEX payments_demo_mrr_idx ON public.payments_demo(plan_code, period, simulated_at) WHERE status = 'simulated';

CREATE TABLE public.audit_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id   uuid REFERENCES public.users(id) ON DELETE SET NULL,
  action     varchar(60) NOT NULL,
  payload    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), -- G0 единообразие policy, не используется
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_audit_log_action CHECK (action IN
    ('demo_mode_on','demo_mode_off','manual_points','admin_grant','env_reset','user_block','admin_login_denied')),
  CONSTRAINT CK_audit_log_payload CHECK (jsonb_typeof(payload) = 'object')
);
CREATE INDEX audit_log_time_idx ON public.audit_log(created_at DESC);
CREATE INDEX audit_log_actor_idx ON public.audit_log(actor_id, created_at DESC) WHERE actor_id IS NOT NULL;

COMMIT;

-- ===== 0010_up_deferred_fks.sql =====
-- 0010 UP. Приложение А (02a §17): перекрёстные FK доменов 1–6 → 7–13 и отложенные ALTER А.2.
-- Единый приём циклических FK (вердикт DDL-7): ADD CONSTRAINT ... NOT VALID + VALIDATE в конце миграции; DEFERRABLE не используется.
BEGIN;

-- А.1: прямые FK, ставятся после появления целевых таблиц.
ALTER TABLE public.blog_posts
  ADD CONSTRAINT FK_blog_posts_business FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL,
  ADD CONSTRAINT FK_blog_posts_project  FOREIGN KEY (project_id)  REFERENCES public.projects(id)  ON DELETE SET NULL;
ALTER TABLE public.chats
  ADD CONSTRAINT FK_chats_linked_project  FOREIGN KEY (linked_project_id)  REFERENCES public.projects(id)  ON DELETE CASCADE,
  ADD CONSTRAINT FK_chats_linked_contract FOREIGN KEY (linked_contract_id) REFERENCES public.contracts(id) ON DELETE CASCADE;
ALTER TABLE public.events_calendar
  ADD CONSTRAINT FK_events_calendar_project  FOREIGN KEY (project_id)  REFERENCES public.projects(id)  ON DELETE SET NULL,
  ADD CONSTRAINT FK_events_calendar_business FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL;

-- А.2 п.1: цикл бренд↔чат.
ALTER TABLE public.community_profile
  ADD CONSTRAINT FK_community_profile_support_chat FOREIGN KEY (support_chat_id) REFERENCES public.chats(id) ON DELETE SET NULL NOT VALID;

-- А.2 п.2: реестр фич должен жить до опций.
ALTER TABLE public.plan_options
  ADD CONSTRAINT FK_plan_options_feature FOREIGN KEY (feature_key) REFERENCES public.app_features(key) ON DELETE RESTRICT NOT VALID;

-- А.2 п.3: цикл businesses ↔ projects.
ALTER TABLE public.businesses
  ADD CONSTRAINT FK_businesses_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL NOT VALID;

-- А.2 п.4: цикл knowledge_articles ↔ qualification_requirements.
ALTER TABLE public.knowledge_articles
  ADD CONSTRAINT FK_knowledge_articles_qual_req FOREIGN KEY (qualification_requirement_id) REFERENCES public.qualification_requirements(id) ON DELETE SET NULL NOT VALID;

-- А.2 п.5: feature_keys entitlement ⊆ словарь app_features.key (FEATURE_KEY_UNKNOWN, §15.1).
CREATE OR REPLACE FUNCTION public.trg_entitlements_feature_keys_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF EXISTS (SELECT 1 FROM unnest(NEW.feature_keys) k
              WHERE NOT EXISTS (SELECT 1 FROM public.app_features f WHERE f.key = k))
  THEN PERFORM app.fail('FEATURE_KEY_UNKNOWN'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entitlements_feature_keys BEFORE INSERT OR UPDATE OF feature_keys ON public.entitlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_entitlements_feature_keys_fn();

-- А.2 п.6 / Д-4: существование цели полиморфной ссылки entitlements.ref_id (REF_TARGET_MISSING).
CREATE OR REPLACE FUNCTION public.trg_entitlements_ref_exists_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.kind = 'subscription_plan' AND NOT EXISTS (SELECT 1 FROM public.subscription_plans p WHERE p.id = NEW.ref_id)
    OR NEW.kind = 'plan_option'     AND NOT EXISTS (SELECT 1 FROM public.plan_options o WHERE o.id = NEW.ref_id)
    OR NEW.kind = 'qualification'   AND NOT EXISTS (SELECT 1 FROM public.qualifications q WHERE q.id = NEW.ref_id)
  THEN PERFORM app.fail('REF_TARGET_MISSING'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entitlements_ref_exists BEFORE INSERT OR UPDATE OF ref_id, kind ON public.entitlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_entitlements_ref_exists_fn();

-- VALIDATE всех NOT VALID-констрейнтов этой миграции (данные на момент миграции пусты — проходит всегда).
ALTER TABLE public.community_profile        VALIDATE CONSTRAINT FK_community_profile_support_chat;
ALTER TABLE public.plan_options             VALIDATE CONSTRAINT FK_plan_options_feature;
ALTER TABLE public.businesses               VALIDATE CONSTRAINT FK_businesses_project;
ALTER TABLE public.knowledge_articles       VALIDATE CONSTRAINT FK_knowledge_articles_qual_req;

-- А.1: полиморфная связь follows.target_id (user→users / project→projects) — существование цели триггером.
CREATE OR REPLACE FUNCTION public.trg_follows_target_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF (NEW.target_type = 'user'    AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.target_id))
     OR (NEW.target_type = 'project' AND NOT EXISTS (SELECT 1 FROM public.projects p WHERE p.id = NEW.target_id))
  THEN PERFORM app.fail('REF_TARGET_MISSING'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_follows_target BEFORE INSERT OR UPDATE ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.trg_follows_target_fn();

COMMIT;

-- ===== 0011_up_v_user_access_and_features_dict.sql =====
-- 0011 UP. Вью гейтинга v_user_access (02a G12 «серверная вью v_user_access», 04 АРХ-07: единственный источник isPremium)
-- и сид словаря app_features — ровно 14 эталонных ключей 02d §3.2.C0.2 (перечень зафиксирован в карточке app_features.key 02a §2).
-- Порядок hasAccess ТЗ-LC-01: ШАГ1 blocked→пусто; ШАГ2 entitlement∪demo (membership_only демо НЕ открывает); KYC-гейт kyc_required-точек.
BEGIN;

CREATE OR REPLACE VIEW public.v_user_access AS
WITH u AS (
  SELECT usr.id AS user_id, usr.status, p.kyc_status
    FROM public.users usr
    LEFT JOIN public.profiles p ON p.user_id = usr.id
),
ent AS (
  SELECT e.user_id, fk.key
    FROM public.entitlements e
    CROSS JOIN LATERAL unnest(e.feature_keys) AS fk(key)
   WHERE e.status = 'active'
     AND (e.expires_at IS NULL OR e.expires_at > now())
),
base AS (
  SELECT u.user_id, u.kyc_status, f.key, f.kyc_required, f.membership_only,
         (u.status = 'active')                                              AS allowed_by_state, -- ШАГ1
         (e.key IS NOT NULL)                                                AS granted,           -- ШАГ3
         (s.demo_premium_mode AND NOT f.membership_only)                    AS demo_ok            -- ТЗ-LC-02
    FROM u
    CROSS JOIN public.app_features f
    LEFT JOIN ent e ON e.user_id = u.user_id AND e.key = f.key
    CROSS JOIN LATERAL (SELECT coalesce(
        (SELECT s0.demo_premium_mode FROM public.app_settings s0 LIMIT 1), false) AS demo_premium_mode) s
   WHERE f.active
)
SELECT b.user_id,
       bool_or(b.allowed_by_state AND (b.granted OR b.demo_ok))               AS is_premium,
       coalesce(jsonb_agg(b.key ORDER BY b.key) FILTER (
         WHERE b.allowed_by_state AND (b.granted OR b.demo_ok)
           AND (NOT b.kyc_required OR b.kyc_status = 'verified')),             -- ШАГ2 KYC
         '[]'::jsonb)                                                          AS features
  FROM base b
 -- Каждый клиент видит только свою строку доступа (view читается под правами владельца — фильтр обязателен).
 WHERE b.user_id = app.current_user_id() OR app.is_admin()
 GROUP BY b.user_id;

COMMENT ON VIEW public.v_user_access IS
  'Единая точка истины isPremium/features (G12, АРХ-07). Клиентский флаг запрещён.';

-- Сид словаря 14 ключей (детерминированные seeded-id uuidv5, G8; повторный засев идемпотентен UPSERT по key).
INSERT INTO public.app_features (id, key, title, benefit_text, lock_variant, target_screen, alt_target_screen,
                                 kyc_required, membership_only, screen_hint, active, is_seed)
SELECT uuid_generate_v5(app.anomaly_ns(), 'app_features/' || v.key),
       v.key, v.title, 'Только для подписчиков', v.lock_variant, v.target_screen,
       CASE WHEN v.kyc THEN 'E72' ELSE NULL END, v.kyc, v.member, v.hint, true, true
  FROM (VALUES
    ('premium_content','Премиум-контент','lock-blur-feed','E71',false,false,'E10'),
    ('project_financials','Финансовые показатели проекта','lock-card','E71',false,false,'E43'),
    ('project_private_chat','Приватный чат проекта','lock-banner','E71',false,true,'E43'),
    ('project_documents_premium','Документы проекта','lock-inline','E71',false,false,'E43'),
    ('contract_full_terms','Полные условия договора','lock-inline','E71',false,false,'E47'),
    ('project_participate','Участие в проекте','lock-inline','E71',true,false,'E44'),
    ('contract_create','Создание займа','lock-inline','E71',true,false,'E48'),
    ('ten_private_stats','Статистика десятки','lock-card','E71',false,true,'E49'),
    ('rating_analytics','Аналитика рейтинга','lock-card','E71',false,false,'E50'),
    ('certificate_paid_download','Платный сертификат','lock-inline','E71',false,false,'E55'),
    ('business_finance','Финансы бизнеса','lock-card','E71',false,false,'E61'),
    ('profile_finance_blocks','Финансовые блоки профиля','lock-inline','E71',false,false,'E70'),
    ('search_advanced_filters','Расширенные фильтры поиска','lock-inline','E71',false,false,'E12'),
    ('knowledge_premium_article','Премиум-материалы знаний','lock-blur-feed','E71',false,false,'E53')
  ) AS v(key,title,lock_variant,target_screen,kyc,member,hint)
ON CONFLICT (key) DO UPDATE
   SET title = EXCLUDED.title, lock_variant = EXCLUDED.lock_variant,
       target_screen = EXCLUDED.target_screen, alt_target_screen = EXCLUDED.alt_target_screen,
       kyc_required = EXCLUDED.kyc_required, membership_only = EXCLUDED.membership_only,
       screen_hint = EXCLUDED.screen_hint, active = true, is_seed = true;

COMMIT;

-- ===== 0012a_up_content_triggers.sql =====
-- 0012a UP. Триггеры контента (02a §3/§6): очередь модерации постов (ТРАНЗ-1), счётчики формой x=x±1
-- (вердикты ТРАНЗ-2/Б-9; форма SET = (SELECT COUNT(*)) запрещена), глубина тредов ровно 1 уровень.
BEGIN;

-- ОБЯЗАТЕЛЬНО: trg_blog_posts_enqueue — клиент выполняет один INSERT поста, второй путь записи в очередь исключён.
CREATE OR REPLACE FUNCTION public.trg_blog_posts_enqueue_fn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  PERFORM set_config('app.server_write', 'on', true);
  INSERT INTO public.moderation_queue AS q (item_type, item_id, source, status, decided_at, decision_note, is_seed)
  VALUES ('post', NEW.id, 'manual',
          CASE NEW.moderation_status
            WHEN 'approved_auto'   THEN 'approved_auto'
            WHEN 'approved_human'  THEN 'approved'
            WHEN 'removed'         THEN 'removed'
            ELSE 'pending' END,
          CASE WHEN NEW.moderation_status IN ('pending_ai','flagged_ai') THEN NULL ELSE now() END,
          CASE WHEN NEW.moderation_status = 'removed'
               THEN coalesce(NEW.moderation_reason, 'Снято при публикации') END,
          NEW.is_seed)
  ON CONFLICT (item_type, item_id) WHERE status = 'pending' DO NOTHING; -- идемпотентность повторной публикации/засева
  RETURN NEW;
END $$;
CREATE TRIGGER trg_blog_posts_enqueue AFTER INSERT ON public.blog_posts
  FOR EACH ROW EXECUTE FUNCTION public.trg_blog_posts_enqueue_fn();

-- Likes: нормативная форма x = x ± 1 (не пересчёт агрегатом). SECURITY DEFINER + server_write:
-- счётчик правит триггер даже при действующих RLS/protect_columns (иначе UPDATE дал бы 0 строк у чужого поста).
CREATE OR REPLACE FUNCTION public.trg_likes_counter_fn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  PERFORM set_config('app.server_write', 'on', true);
  IF TG_OP = 'INSERT' THEN
    UPDATE public.blog_posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.blog_posts SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_likes_count_incdec AFTER INSERT OR DELETE ON public.likes
  FOR EACH ROW EXECUTE FUNCTION public.trg_likes_counter_fn();

-- Comments: тот же норматив; учитывается только status='active', переход active↔removed — UPDATE-дельта той же формы.
CREATE OR REPLACE FUNCTION public.trg_comments_counter_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ DECLARE was_active boolean; is_active boolean; pid uuid;
  BEGIN
    PERFORM set_config('app.server_write', 'on', true);
    IF TG_OP = 'INSERT' THEN
      IF NEW.status = 'active' THEN
        UPDATE public.blog_posts SET comments_count = comments_count + 1 WHERE id = NEW.post_id;
      END IF;
      RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
      IF OLD.status = 'active' THEN
        UPDATE public.blog_posts SET comments_count = GREATEST(comments_count - 1, 0) WHERE id = OLD.post_id;
      END IF;
      RETURN OLD;
    ELSE -- UPDATE: дельта только при смене активности
      was_active := OLD.status = 'active';
      is_active  := NEW.status = 'active';
      IF was_active AND NOT is_active THEN
        UPDATE public.blog_posts SET comments_count = GREATEST(comments_count - 1, 0) WHERE id = NEW.post_id;
      ELSIF is_active AND NOT was_active THEN
        UPDATE public.blog_posts SET comments_count = comments_count + 1 WHERE id = NEW.post_id;
      END IF;
      RETURN NEW;
    END IF;
  END $$;
CREATE TRIGGER trg_comments_count_incdec AFTER INSERT OR UPDATE OF status OR DELETE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.trg_comments_counter_fn();

-- Ровно один уровень вложенности (ТЗ-E13-L07).
CREATE OR REPLACE FUNCTION public.trg_comments_depth_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.parent_id IS NOT NULL AND
     EXISTS (SELECT 1 FROM public.comments p WHERE p.id = NEW.parent_id AND p.parent_id IS NOT NULL)
  THEN PERFORM app.fail('COMMENT_DEPTH_LIMIT'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_comments_depth BEFORE INSERT OR UPDATE OF parent_id ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.trg_comments_depth_fn();

COMMIT;

-- ===== 0012b_up_integrity_triggers.sql =====
-- 0012b UP. Серверные инварианты ЦЛ и чатовые функции (02a §15, ТРАНЗ-3):
-- ten_full (ЦЛ-01), SHARE_OVERFLOW (ЦЛ-06), NO_LENDER (ЦЛ-07), GUARANTOR_REQUIRED (ЦЛ-08),
-- REQ_REF_MISMATCH (ЦЛ-14), ENTITLEMENT_INVALID (ЦЛ-15), PROGRESS_READONLY (ЦЛ-13),
-- trg_chats_direct_unique, триггер last_message_at, get_or_create_contract_chat (идемпотентна под UNIQUE).
BEGIN;

-- ЦЛ-01: >10 активных участников десятки → RAISE 'TEN_FULL' (ERRCODE 23514). Покрывает все пути записи.
CREATE OR REPLACE FUNCTION public.ten_full_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.left_at IS NULL AND
     (SELECT count(*) FROM public.ten_members m WHERE m.ten_id = NEW.ten_id AND m.left_at IS NULL) >= 10
  THEN RAISE EXCEPTION 'TEN_FULL' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ten_full BEFORE INSERT ON public.ten_members
  FOR EACH ROW WHEN (NEW.left_at IS NULL) EXECUTE FUNCTION public.ten_full_fn();

-- ЦЛ-06: Σ долей активных участников ≤ 100 %.
CREATE OR REPLACE FUNCTION public.trg_share_sum_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF (SELECT coalesce(sum(share_pct),0) FROM public.project_participants
       WHERE project_id = NEW.project_id AND share_pct IS NOT NULL
         AND status IN ('approved','signed','topped_up')) > 100
  THEN PERFORM app.fail('SHARE_OVERFLOW'); END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER trg_share_sum AFTER INSERT OR UPDATE OF share_pct, status ON public.project_participants
  FOR EACH ROW EXECUTE FUNCTION public.trg_share_sum_fn();

-- ЦЛ-07: подписание/активация невозможны без lender_id.
CREATE OR REPLACE FUNCTION public.trg_contracts_no_lender_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status IN ('signed','active') AND NEW.lender_id IS NULL
  THEN PERFORM app.fail('NO_LENDER'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contracts_no_lender BEFORE UPDATE OF status ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.trg_contracts_no_lender_fn();

-- ЦЛ-08: поручительство без поручителя.
CREATE OR REPLACE FUNCTION public.trg_contracts_guarantor_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.collateral_type = 'surety' AND NEW.guarantor_id IS NULL
  THEN PERFORM app.fail('GUARANTOR_REQUIRED'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contracts_guarantor BEFORE INSERT OR UPDATE OF collateral_type, guarantor_id ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.trg_contracts_guarantor_fn();

-- ЦЛ-13: прогресс материала не уменьшается.
CREATE OR REPLACE FUNCTION public.trg_article_progress_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.progress_pct < OLD.progress_pct THEN PERFORM app.fail('PROGRESS_READONLY'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_article_progress BEFORE UPDATE OF progress_pct ON public.article_progress
  FOR EACH ROW EXECUTE FUNCTION public.trg_article_progress_fn();

-- ЦЛ-14: требование course/test обязано ref_id, document/payment — без ref_id.
CREATE OR REPLACE FUNCTION public.trg_qual_req_ref_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF (NEW.type IN ('course','test') AND NEW.ref_id IS NULL)
     OR (NEW.type IN ('document','payment') AND NEW.ref_id IS NOT NULL)
  THEN PERFORM app.fail('REQ_REF_MISMATCH'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_qual_req_ref BEFORE INSERT OR UPDATE OF type, ref_id ON public.qualification_requirements
  FOR EACH ROW EXECUTE FUNCTION public.trg_qual_req_ref_fn();

-- ЦЛ-15: entitlement осмыслен (ref_id для plan/option/qualification; пустой feature_keys запрещён; demo_mode⇒demo_switch).
CREATE OR REPLACE FUNCTION public.trg_entitlements_valid_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.kind IN ('subscription_plan','plan_option','qualification') AND NEW.ref_id IS NULL
     OR cardinality(NEW.feature_keys) < 1
     OR (NEW.kind = 'demo_mode' AND NEW.granted_by <> 'demo_switch')
  THEN PERFORM app.fail('ENTITLEMENT_INVALID'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entitlements_valid BEFORE INSERT OR UPDATE ON public.entitlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_entitlements_valid_fn();

COMMIT;

-- ===== 0012c_up_chat_functions.sql =====
-- 0012c UP. Чаты (02a §4): денормализация last_message_at, идемпотентные серверные входы создания чатов
-- (get_or_create_contract_chat — ТРАНЗ-3; get_or_create_direct_chat — реализация trg_chats_direct_unique как функция:
-- на BEFORE INSERT состав chat_members ещё неизвестен, поэтому «поиск существующего open-direct по паре участников»
-- исполняется в точности создания; фиксация расхождения с карточкой канона — в отчёте D2).
BEGIN;

-- Денормализация сортировки E20 триггером по messages.created_at.
CREATE OR REPLACE FUNCTION public.trg_messages_touch_chat_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  UPDATE public.chats
     SET last_message_at = greatest(coalesce(last_message_at, 'epoch'::timestamptz), NEW.created_at)
   WHERE id = NEW.chat_id;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_messages_touch_chat AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_messages_touch_chat_fn();

-- ТРАНЗ-3: чат контракта создаётся идемпотентно вне транзакции подписания (хук после перехода в signed
-- и при первом открытии E26); UNIQUE chats.linked_contract_ux — замок гонок. Подписание от успеха не зависит.
CREATE OR REPLACE FUNCTION public.get_or_create_contract_chat(p_contract_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_chat uuid; v_c record;
  BEGIN
    SELECT id INTO v_chat FROM public.chats WHERE linked_contract_id = p_contract_id;
    IF v_chat IS NOT NULL THEN RETURN v_chat; END IF;
    SELECT * INTO v_c FROM public.contracts WHERE id = p_contract_id;
    IF NOT FOUND THEN PERFORM app.fail('CONTRACT_NOT_FOUND'); END IF;
    PERFORM set_config('app.bypass_chat_guard', 'on', true); -- разрешить системный insert contract-чата
    INSERT INTO public.chats (type, title, linked_contract_id, visibility, created_by, pinned_context, is_seed)
    VALUES ('contract', 'Договор ' || v_c.code, p_contract_id, 'closed', v_c.borrower_id,
            jsonb_build_object('kind','contract','title',v_c.purpose,'amount',v_c.amount,'status',v_c.status), false)
    ON CONFLICT (linked_contract_id) WHERE linked_contract_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_chat;
    IF v_chat IS NULL THEN -- гонка: победил параллельный вызов
      SELECT id INTO v_chat FROM public.chats WHERE linked_contract_id = p_contract_id;
      RETURN v_chat;
    END IF;
    INSERT INTO public.chat_members (chat_id, user_id, role)
    SELECT v_chat, u, 'member'
      FROM unnest(ARRAY[v_c.borrower_id, v_c.lender_id]) AS u WHERE u IS NOT NULL
    ON CONFLICT (chat_id, user_id) DO NOTHING;
    RETURN v_chat;
  END $$;

-- Идемпотентность прямого direct-чата: повтор возвращает существующий open-direct по паре участников.
CREATE OR REPLACE FUNCTION public.get_or_create_direct_chat(p_with_user uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE me uuid := app.current_user_id(); v_chat uuid;
  BEGIN
    IF me IS NULL OR p_with_user IS NULL OR me = p_with_user THEN PERFORM app.fail('DIRECT_CHAT_PARTICIPANTS'); END IF;
    SELECT c.id INTO v_chat
      FROM public.chats c
      JOIN public.chat_members a ON a.chat_id = c.id AND a.user_id = me
      JOIN public.chat_members b ON b.chat_id = c.id AND b.user_id = p_with_user
     WHERE c.type = 'direct' AND c.visibility = 'open'
     LIMIT 1;
    IF v_chat IS NOT NULL THEN RETURN v_chat; END IF;
    INSERT INTO public.chats (type, visibility, created_by) VALUES ('direct', 'open', me)
    RETURNING id INTO v_chat;
    INSERT INTO public.chat_members (chat_id, user_id) VALUES (v_chat, me), (v_chat, p_with_user)
    ON CONFLICT (chat_id, user_id) DO NOTHING;
    RETURN v_chat;
  END $$;

-- Contract-чат нельзя вставить напрямую: единственный вход — get_or_create_contract_chat (session-флаг функции).
CREATE OR REPLACE FUNCTION public.trg_chats_contract_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.type = 'contract'
     AND coalesce(current_setting('app.bypass_chat_guard', true), '') <> 'on'
     AND coalesce(app.jwt_claim('role'), '') <> 'service_role'
  THEN PERFORM app.rls_deny('own_only', NULL, 'use:get_or_create_contract_chat'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_chats_contract_guard BEFORE INSERT ON public.chats
  FOR EACH ROW EXECUTE FUNCTION public.trg_chats_contract_guard_fn();

GRANT EXECUTE ON FUNCTION public.get_or_create_contract_chat(uuid), public.get_or_create_direct_chat(uuid)
  TO authenticated, service_role;

COMMIT;

-- ===== 0013a_up_updated_at_triggers.sql =====
-- 0013a UP. G0: пакетная навеска триггера set_updated_at на все таблицы схемы + current_profile()
-- (тип public.profiles теперь существует).
BEGIN;

-- Текущий профиль участника (строка profiles или NULL).
CREATE OR REPLACE FUNCTION app.current_profile() RETURNS public.profiles
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT p.* FROM public.profiles p WHERE p.user_id = app.current_user_id() $$;
GRANT EXECUTE ON FUNCTION app.current_profile() TO authenticated, anon, service_role;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','profiles','kyc_verification_steps','auth_login_events','community_profile',
    'subscription_plans','plan_options','app_features','entitlements','subscription_changes',
    'blog_posts','comments','likes','stories','follows','reports',
    'chats','chat_members','messages','bot_replies',
    'events_calendar','event_participants',
    'notifications','moderation_queue','moderation_log','app_settings','view_events',
    'businesses',
    'projects','project_metrics','project_events','project_participants','project_documents',
    'contracts','contract_offers','contract_events','contract_documents',
    'tens','clans','ten_members','ten_invites','ten_events','challenges','challenge_progress','ratings','awards',
    'knowledge_sections','knowledge_articles','article_progress','test_questions','test_attempts',
    'qualifications','qualification_requirements','qualification_progress','certificates',
    'payments_demo','audit_log'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON public.%I
                      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t);
  END LOOP;
END $$;

COMMIT;

-- ===== 0013b_up_state_machine_guards.sql =====
-- 0013b UP. Машины состояний §14: guard-триггеры переходов (02a §14.1–14.6, §15.1 FORBIDDEN_TRANSITION:<from>→<to>).
-- Прямой UPDATE статуса клиентом дополнительно закрыт политиками (0014); здесь — второй контур целостности для service-role/seed.
BEGIN;

-- §14.1 projects.status
CREATE OR REPLACE FUNCTION public.trg_projects_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'draft'      AND NEW.status = 'moderating') -- §14.1: draft→collecting запрещён (минует модерацию);
                                                                 -- при auto_moderate_listings=true цепочку moderating→collecting ведёт RPC публикации
    OR (OLD.status = 'moderating' AND NEW.status IN ('collecting','rejected'))
    OR (OLD.status = 'rejected'   AND NEW.status = 'moderating')
    OR (OLD.status = 'collecting' AND NEW.status IN ('funded','moderating'))
    OR (OLD.status = 'funded'     AND NEW.status = 'running')
    OR (OLD.status = 'running'    AND NEW.status = 'completed')
  ) THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  IF NEW.status = 'rejected' AND (NEW.reject_reason IS NULL OR char_length(NEW.reject_reason) < 5)
  THEN PERFORM app.fail('REJECT_REASON_REQUIRED'); END IF;
  IF NEW.status = 'collecting' AND OLD.listed_at IS NULL THEN NEW.listed_at := now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_projects_status_guard BEFORE UPDATE OF status ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.trg_projects_status_guard_fn();

-- §14.2 project_participants.status (терминальные declined/withdrawn/exited; requested→signed запрещён)
CREATE OR REPLACE FUNCTION public.trg_pp_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'requested' AND NEW.status IN ('approved','declined','withdrawn'))
    OR (OLD.status = 'approved'  AND NEW.status = 'signed')
    OR (OLD.status = 'signed'    AND NEW.status IN ('topped_up','exited'))
    OR (OLD.status = 'topped_up' AND NEW.status = 'exited')
  ) THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  IF NEW.status = 'declined' AND (NEW.decision_note IS NULL OR char_length(NEW.decision_note) < 5)
  THEN PERFORM app.fail('DECISION_NOTE_REQUIRED'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_pp_status_guard BEFORE UPDATE OF status ON public.project_participants
  FOR EACH ROW EXECUTE FUNCTION public.trg_pp_status_guard_fn();

-- §14.3 contracts.status (+ промежуточные события подписи allowed как from=to='proposed' не через UPDATE статуса)
CREATE OR REPLACE FUNCTION public.trg_contracts_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'draft'     AND NEW.status = 'proposed')
    OR (OLD.status = 'proposed'  AND NEW.status = 'signed')
    OR (OLD.status = 'signed'    AND NEW.status = 'active')
    OR (OLD.status = 'active'    AND NEW.status IN ('completed','overdue'))
    OR (OLD.status = 'overdue'   AND NEW.status = 'completed')
  ) THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  -- note>=5 для ручных active→completed/overdue обеспечивает actor_id+note RPC contract_transition (§14.3);
  -- контракт журнала задан CHECK contract_events.note (char_length>=5).
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contracts_status_guard BEFORE UPDATE OF status ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.trg_contracts_status_guard_fn();

-- §14.5 entitlements.status (revoked → active запрещён тем же рядом)
CREATE OR REPLACE FUNCTION public.trg_entitlements_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'active'  AND NEW.status IN ('expired','revoked'))
    OR (OLD.status = 'expired' AND NEW.status = 'active')
  ) THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  IF OLD.status = 'active' AND NEW.status = 'revoked' AND NEW.revoked_at IS NULL
  THEN NEW.revoked_at := now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entitlements_status_guard BEFORE UPDATE OF status ON public.entitlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_entitlements_status_guard_fn();

-- §14.6 challenges.status (finished → active запрещён)
CREATE OR REPLACE FUNCTION public.trg_challenges_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT ((OLD.status = 'upcoming' AND NEW.status = 'active')
       OR (OLD.status = 'active'   AND NEW.status = 'finished'))
  THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_challenges_status_guard BEFORE UPDATE OF status ON public.challenges
  FOR EACH ROW EXECUTE FUNCTION public.trg_challenges_status_guard_fn();

COMMIT;

-- ===== 0013c_up_rpc_apply_and_accept_offer.sql =====
-- 0014a UP. RPC гонок Ф1 «первые дни» (07 D2-24/АРХ-23): project_apply(), contract_accept_offer().
-- SECURITY DEFINER, один транзакционный вход с блокировкой; коды отказов точно по §15.1 (ERRCODE 23514, код — начало сообщения).
BEGIN;

-- E44-L03 / ЦЛ-04/ЦЛ-05: заявка на участие. Гонка снимается SELECT ... FOR UPDATE на projects.
CREATE OR REPLACE FUNCTION public.project_apply(p_project_id uuid, p_amount numeric,
                                               p_share_pct numeric DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_p record; v_me uuid := app.current_user_id(); v_pp uuid; v_cnt int; v_sum numeric;
  BEGIN
    IF v_me IS NULL THEN PERFORM app.rls_deny('own_only'); END IF;
    PERFORM set_config('app.server_write', 'on', true); -- серверный контекст: защищённые колонки (0014e) доступны функции
    SELECT * INTO v_p FROM public.projects WHERE id = p_project_id FOR UPDATE; -- замок гонки ЦЛ-04
    IF NOT FOUND THEN PERFORM app.fail('PROJECT_NOT_FOUND'); END IF;
    IF v_p.status <> 'collecting' THEN PERFORM app.fail('GATE_LOCKED'); END IF;   -- §15.1
    IF coalesce((SELECT kyc_status FROM public.profiles WHERE user_id = v_me),'none') <> 'verified'
    THEN PERFORM app.fail('KYC_REQUIRED'); END IF;                                 -- §15.1
    IF NOT (SELECT bool_or(v_me = e.user_id) FROM public.entitlements e
             WHERE e.status = 'active' AND (e.expires_at IS NULL OR e.expires_at > now())
               AND 'project_participate' = ANY (e.feature_keys))
       -- demo_premium_mode НЕ открывает точки с membership_only=true; project_participate к ним не относится (02d словарь)
       AND NOT coalesce((SELECT demo_premium_mode FROM public.app_settings LIMIT 1), false)
    THEN PERFORM app.fail('GATE_LOCKED'); END IF;                                  -- hasAccess ШАГ4
    IF p_amount < v_p.min_ticket THEN PERFORM app.fail('MIN_TICKET'); END IF;      -- §15.1
    SELECT count(*), coalesce(sum(amount),0) INTO v_cnt, v_sum
      FROM public.project_participants
     WHERE project_id = p_project_id AND status IN ('requested','approved','signed','topped_up');
    IF v_cnt >= v_p.slots_total THEN PERFORM app.fail('SLOTS_FULL'); END IF;       -- §15.1
    IF v_sum + p_amount > v_p.raise_amount                                          -- множитель 1.0, оверфан запрещён (DDL-2)
    THEN PERFORM app.fail('RAISE_EXCEEDED'); END IF;                                -- §15.1
    INSERT INTO public.project_participants (project_id, user_id, role, amount, share_pct, status)
    VALUES (p_project_id, v_me, 'investor', p_amount, p_share_pct, 'requested')
    RETURNING id INTO v_pp;
    INSERT INTO public.project_events (project_id, event_type, title, delta_json)
    VALUES (p_project_id, 'participant', 'Новая заявка на участие',
            jsonb_build_object('amount', p_amount, 'user_id', v_me));
    RETURN v_pp;
  END $$;

-- E47-L04 / ЦЛ-10: выбор кредитора. Одна транзакция: FOR UPDATE при lender_id IS NULL → accepted/остальные rejected.
CREATE OR REPLACE FUNCTION public.contract_accept_offer(p_contract_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_c record; v_me uuid := app.current_user_id();
  BEGIN
    IF v_me IS NULL THEN PERFORM app.rls_deny('own_only'); END IF;
    SELECT * INTO v_c FROM public.contracts WHERE id = p_contract_id FOR UPDATE; -- гонка выбора (ЦЛ-10)
    IF NOT FOUND THEN PERFORM app.fail('CONTRACT_NOT_FOUND'); END IF;
    IF v_c.borrower_id <> v_me THEN PERFORM app.rls_deny('wrong_role'); END IF; -- победителя выбирает заёмщик (E47-L04)
    IF v_c.lender_id IS NOT NULL THEN PERFORM app.fail('OFFER_ALREADY_ACCEPTED','23505'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.contract_offers o
                    WHERE o.contract_id = p_contract_id AND o.lender_id = v_me AND o.status = 'pending')
    THEN PERFORM app.fail('OFFER_NOT_PENDING'); END IF;
    UPDATE public.contract_offers
       SET status = CASE WHEN lender_id = v_me THEN 'accepted' ELSE 'rejected' END,
           decided_at = now()
     WHERE contract_id = p_contract_id AND status = 'pending';                   -- частичный unique accepted_ux — третий замок
    UPDATE public.contracts SET lender_id = v_me WHERE id = p_contract_id AND lender_id IS NULL;
    INSERT INTO public.contract_events (contract_id, from_status, to_status, actor_id, note)
    VALUES (p_contract_id, v_c.status, v_c.status, v_me, 'Кредитор выбран из откликов');
  END $$;

GRANT EXECUTE ON FUNCTION public.project_apply(uuid,numeric,numeric), public.contract_accept_offer(uuid)
  TO authenticated, service_role;

COMMIT;

-- ===== 0014a_up_rls_identity_gating.sql =====
-- 0014a UP. RLS, часть 1 (матрица 04 §2.4; G9; АРХ-26). Deny-by-default: включён RLS на всех таблицах,
-- политики только перечисленные. SELECT — фильтрация (пустая выборка при отсутствии прав, §15.1);
-- INSERT/UPDATE/DELETE — WITH CHECK через guard() → 42501 + JSON-payload {code,reason,feature_key,action_hint}.
BEGIN;

-- Guard для WITH CHECK: истинно — пропускает, ложно — канонический отказ 42501+payload.
CREATE OR REPLACE FUNCTION app.guard(p_ok boolean, p_reason text,
                                     p_feature_key text DEFAULT NULL, p_action_hint text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql STABLE AS
$$ BEGIN
  IF coalesce(p_ok, false) THEN RETURN true; END IF;
  RETURN app.rls_deny(p_reason, p_feature_key, p_action_hint);
END $$;
GRANT EXECUTE ON FUNCTION app.guard(boolean,text,text,text) TO authenticated, anon, service_role;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','profiles','kyc_verification_steps','auth_login_events','community_profile',
    'subscription_plans','plan_options','app_features','entitlements','subscription_changes',
    'blog_posts','comments','likes','stories','follows','reports',
    'chats','chat_members','messages','bot_replies',
    'events_calendar','event_participants','notifications','moderation_queue','moderation_log',
    'app_settings','view_events','businesses','projects','project_metrics','project_events',
    'project_participants','project_documents','contracts','contract_offers','contract_events',
    'contract_documents','tens','clans','ten_members','ten_invites','ten_events','challenges',
    'challenge_progress','ratings','awards','knowledge_sections','knowledge_articles',
    'article_progress','test_questions','test_attempts','qualifications','qualification_requirements',
    'qualification_progress','certificates','payments_demo','audit_log']
  LOOP EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t); END LOOP;
END $$;
-- Защита вычисляемых колонок (ЦЛ-09/G0 счётчики) и статусных машин (§14, АРХ-23 «прямой UPDATE статусов
-- политиками запрещён») реализуется политиками UPDATE вида new.col IS NOT DISTINCT FROM old.col в 0015b/c/d;
-- service_role обходит RLS (bypassrls), guard-триггеры 0013b — второй контур для seed.

-- FORCE ROW LEVEL SECURITY намеренно НЕ включается: таблицы владеет миграционная роль, FORCE сломал бы
-- штатный seed/db-reset; клиенты (anon/authenticated) не являются владельцами и подчиняются RLS всегда,
-- service_role обходит RLS штатным bypassrls (ТЗ-БЕЗ-06: ключ только в seed/edge).

-- Идентичность: публичные поля читают все аутентифицированные; пишет только владелец (или админ).
CREATE POLICY pol_users_select ON public.users FOR SELECT TO authenticated
  USING (deleted_at IS NULL);
CREATE POLICY pol_users_write ON public.users FOR UPDATE TO authenticated
  USING (id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_profiles_select ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_profiles_write ON public.profiles FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_kyc_steps_rw ON public.kyc_verification_steps FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_auth_events_insert ON public.auth_login_events FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id IS NULL OR user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_community_read ON public.community_profile FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_community_write ON public.community_profile FOR UPDATE TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));

-- Гейтинг: справочники читаются всеми, пишутся только из админки (ТЗ-БЕЗ-05).
CREATE POLICY pol_plans_read ON public.subscription_plans FOR SELECT TO authenticated, anon
  USING (active OR app.is_admin());
CREATE POLICY pol_plans_admin ON public.subscription_plans FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_options_read ON public.plan_options FOR SELECT TO authenticated, anon
  USING (active OR app.is_admin());
CREATE POLICY pol_options_admin ON public.plan_options FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_features_read ON public.app_features FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_features_admin ON public.app_features FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_entitlements_select ON public.entitlements FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_entitlements_admin ON public.entitlements FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_subs_changes_select ON public.subscription_changes FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_subs_changes_insert ON public.subscription_changes FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));

COMMIT;

-- ===== 0014b_up_rls_content_chat.sql =====
-- 0014b UP. RLS, часть 2: контент, мессенджер, календарь, уведомления/модерация (матрица 04 §2.4).
-- Чтение только опубликованного+одобренного; removed выпадает из лент ≤5 с (ТЗ-A02-01).
-- Защита служебных колонок (счётчики, статусные машины, is_seed — §15.1 «клиентский UPDATE служебных колонок → 403»)
-- реализована BEFORE UPDATE триггером app.protect_columns (0014e): в WITH CHECK политики OLD недоступен.
BEGIN;

CREATE POLICY pol_posts_select ON public.blog_posts FOR SELECT TO authenticated USING (
  author_id = app.current_user_id() OR app.is_admin()
  OR (status = 'published' AND moderation_status IN ('approved_auto','approved_human')));
CREATE POLICY pol_posts_insert ON public.blog_posts FOR INSERT TO authenticated
  WITH CHECK (app.guard(author_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_posts_update ON public.blog_posts FOR UPDATE TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()))
  WITH CHECK (app.guard(author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()),
                        'wrong_role'));
CREATE POLICY pol_posts_delete ON public.blog_posts FOR DELETE TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin());

CREATE POLICY pol_comments_select ON public.comments FOR SELECT TO authenticated
  USING (status = 'active' OR author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()));
CREATE POLICY pol_comments_insert ON public.comments FOR INSERT TO authenticated
  WITH CHECK (app.guard(author_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_comments_update ON public.comments FOR UPDATE TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()))
  WITH CHECK (app.guard(author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()),
                        'wrong_role'));
CREATE POLICY pol_likes_select ON public.likes FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_likes_write ON public.likes FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_stories_select ON public.stories FOR SELECT TO authenticated
  USING (expires_at > now() OR author_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_stories_write ON public.stories FOR ALL TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(author_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_follows_select ON public.follows FOR SELECT TO authenticated
  USING (follower_id = app.current_user_id() OR app.is_admin() OR target_type = 'project'
         OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = follows.target_id));
CREATE POLICY pol_follows_write ON public.follows FOR ALL TO authenticated
  USING (follower_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(follower_id = app.current_user_id(), 'own_only'));
-- Жалобы: чтение — автор жалобы и модератор/админ (в матрице клиентам —, оставлено автору для E41-статуса).
CREATE POLICY pol_reports_select ON public.reports FOR SELECT TO authenticated
  USING (reporter_id = app.current_user_id() OR 'R4' = ANY (app.auth_role()) OR app.is_admin());
CREATE POLICY pol_reports_insert ON public.reports FOR INSERT TO authenticated
  WITH CHECK (app.guard(reporter_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_reports_update ON public.reports FOR UPDATE TO authenticated
  USING ('R4' = ANY (app.auth_role()) OR app.is_admin())
  WITH CHECK (app.guard('R4' = ANY (app.auth_role()) OR app.is_admin(), 'wrong_role'));

-- Мессенджер: доступ строго по составу chat_members.
CREATE OR REPLACE FUNCTION app.am_member(p_chat uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM public.chat_members m
                   WHERE m.chat_id = p_chat AND m.user_id = app.current_user_id()) $$;
GRANT EXECUTE ON FUNCTION app.am_member(uuid) TO authenticated;

CREATE POLICY pol_chats_select ON public.chats FOR SELECT TO authenticated
  USING (app.am_member(id) OR app.is_admin() OR 'R4' = ANY (app.auth_role()));
CREATE POLICY pol_chats_insert ON public.chats FOR INSERT TO authenticated
  WITH CHECK (app.guard(created_by = app.current_user_id() AND type <> 'contract', 'own_only',
                        NULL, 'use:get_or_create_contract_chat'));
CREATE POLICY pol_chats_update ON public.chats FOR UPDATE TO authenticated
  USING (app.am_member(id) OR app.is_admin())
  WITH CHECK (app.guard(app.am_member(id) OR app.is_admin(), 'not_participant'));
CREATE POLICY pol_chat_members_select ON public.chat_members FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.am_member(chat_id) OR app.is_admin());
CREATE POLICY pol_chat_members_write ON public.chat_members FOR ALL TO authenticated
  USING (app.am_member(chat_id) OR user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(app.am_member(chat_id) OR user_id = app.current_user_id() OR app.is_admin(),
                        'not_participant'));
CREATE POLICY pol_messages_select ON public.messages FOR SELECT TO authenticated
  USING (app.am_member(chat_id) OR app.is_admin() OR 'R4' = ANY (app.auth_role()));
CREATE POLICY pol_messages_insert ON public.messages FOR INSERT TO authenticated
  WITH CHECK (app.guard((sender_id = app.current_user_id() OR sender_id IS NULL) AND app.am_member(chat_id),
                        'not_participant'));
CREATE POLICY pol_messages_update ON public.messages FOR UPDATE TO authenticated
  USING (app.am_member(chat_id) OR app.is_admin())          -- append read_by; содержимое закрыто protect-триггером
  WITH CHECK (app.guard(app.am_member(chat_id) OR app.is_admin(), 'not_participant'));
CREATE POLICY pol_bot_replies_select ON public.bot_replies FOR SELECT TO authenticated USING (active);
CREATE POLICY pol_bot_replies_admin ON public.bot_replies FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));

-- Календарь.
CREATE POLICY pol_events_select ON public.events_calendar FOR SELECT TO authenticated USING (
  visibility = 'public' OR owner_id = app.current_user_id() OR app.is_admin()
  OR EXISTS (SELECT 1 FROM public.event_participants ep
              WHERE ep.event_id = events_calendar.id AND ep.user_id = app.current_user_id()));
CREATE POLICY pol_events_insert ON public.events_calendar FOR INSERT TO authenticated
  WITH CHECK (app.guard(owner_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_events_update ON public.events_calendar FOR UPDATE TO authenticated
  USING (owner_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(owner_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_event_part_select ON public.event_participants FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.events_calendar e
                     WHERE e.id = event_participants.event_id AND e.visibility = 'public'));
CREATE POLICY pol_event_part_write ON public.event_participants FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));

-- Уведомления строго свои; очередь модерации — R4/R5; журнал — только админ (ТЗ-БЕЗ-05).
CREATE POLICY pol_notifications_select ON public.notifications FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_notifications_write ON public.notifications FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_modq_select ON public.moderation_queue FOR SELECT TO authenticated
  USING ('R4' = ANY (app.auth_role()) OR app.is_admin());
CREATE POLICY pol_modq_write ON public.moderation_queue FOR ALL TO authenticated
  USING ('R4' = ANY (app.auth_role()) OR app.is_admin())
  WITH CHECK (app.guard('R4' = ANY (app.auth_role()) OR app.is_admin(), 'wrong_role'));
CREATE POLICY pol_modlog_select ON public.moderation_log FOR SELECT TO authenticated USING (app.is_admin());
CREATE POLICY pol_viewevents_insert ON public.view_events FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id IS NULL OR user_id = app.current_user_id(), 'own_only'));

COMMIT;

-- ===== 0014c_up_rls_projects.sql =====
-- 0014c UP. RLS, часть 3: бизнесы, проекты, займы (матрица 04 §2.4). Гейтинг данных — политиками (G9):
-- finance-колонки и залоченные строки не отдаются клиенту вовсе; проверки критичны и на запись (Р-04).
BEGIN;

-- Хелпер предиката entitlement по вью v_user_access (G12/АРХ-07).
CREATE OR REPLACE FUNCTION app.has_feature(p_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM public.v_user_access v
                   WHERE v.user_id = app.current_user_id() AND v.features ? p_key) $$;
GRANT EXECUTE ON FUNCTION app.has_feature(text) TO authenticated;

-- Бизнесы: чужие читаются публично; пишет владелец; финансы скрыты колонковой политикой невозможно —
-- колонки policy нет, поэтому finance закрывается отдельной view v_business_finance (гейтинг business_finance).
CREATE POLICY pol_businesses_select ON public.businesses FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_businesses_insert ON public.businesses FOR INSERT TO authenticated
  WITH CHECK (app.guard(owner_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_businesses_update ON public.businesses FOR UPDATE TO authenticated
  USING (owner_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(owner_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_businesses_delete ON public.businesses FOR DELETE TO authenticated
  USING (owner_id = app.current_user_id() OR app.is_admin());

-- Проекты: витрина collecting/funded/running открыта всем аутентифицированным; черновики — автору/админу.
CREATE POLICY pol_projects_select ON public.projects FOR SELECT TO authenticated USING (
  status IN ('collecting','funded','running') OR author_id = app.current_user_id()
  OR app.is_admin() OR 'R4' = ANY (app.auth_role())
  OR EXISTS (SELECT 1 FROM public.project_participants pp
              WHERE pp.project_id = projects.id AND pp.user_id = app.current_user_id()));
CREATE POLICY pol_projects_insert ON public.projects FOR INSERT TO authenticated
  WITH CHECK (app.guard(author_id = app.current_user_id()
                        AND (SELECT kyc_status FROM public.profiles WHERE user_id = app.current_user_id()) = 'verified',
                        'kyc_required')); -- Р-04: KYC-гейт на запись финансовых сущностей
CREATE POLICY pol_projects_update ON public.projects FOR UPDATE TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()))
  WITH CHECK (app.guard(author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()),
                        'wrong_role'));
CREATE POLICY pol_metrics_select ON public.project_metrics FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_metrics.project_id
                  AND (p.status IN ('collecting','funded','running') OR p.author_id = app.current_user_id())));
CREATE POLICY pol_metrics_write ON public.project_metrics FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_metrics.project_id
                  AND (p.author_id = app.current_user_id() OR app.is_admin())))
  WITH CHECK (app.guard(EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_metrics.project_id
                  AND (p.author_id = app.current_user_id() OR app.is_admin())), 'own_only'));
CREATE POLICY pol_pevents_select ON public.project_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_events.project_id
                  AND (p.status IN ('collecting','funded','running') OR p.author_id = app.current_user_id()
                       OR app.is_admin())));
CREATE POLICY pol_pevents_insert ON public.project_events FOR INSERT TO authenticated
  WITH CHECK (app.guard(app.is_admin() OR EXISTS (SELECT 1 FROM public.projects p
                    WHERE p.id = project_events.project_id AND p.author_id = app.current_user_id()), 'own_only'));

-- Участие: пишет только свой ряд (заявку создаёт RPC project_apply), читает свои + автор проекта свои заявки.
CREATE POLICY pol_pp_select ON public.project_participants FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_participants.project_id
                     AND p.author_id = app.current_user_id()));
CREATE POLICY pol_pp_insert ON public.project_participants FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id()
                        AND (SELECT kyc_status FROM public.profiles WHERE user_id = app.current_user_id()) = 'verified',
                        'kyc_required')); -- Р-04
CREATE POLICY pol_pp_update ON public.project_participants FOR UPDATE TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_participants.project_id
                     AND p.author_id = app.current_user_id()))
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_participants.project_id
                     AND p.author_id = app.current_user_id()), 'own_only'));

-- Документы проекта: публичные видны, premium — только с entitlement; личные — адресату.
CREATE POLICY pol_pdocs_select ON public.project_documents FOR SELECT TO authenticated USING (
  (for_user_id IS NULL AND (NOT is_premium OR app.has_feature('project_documents_premium') OR app.is_admin()))
  OR for_user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_pdocs_write ON public.project_documents FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_documents.project_id
                  AND (p.author_id = app.current_user_id() OR app.is_admin())))
  WITH CHECK (app.guard(EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_documents.project_id
                  AND (p.author_id = app.current_user_id() OR app.is_admin())), 'own_only'));

COMMIT;

-- ===== 0014d_up_rls_finance_knowledge.sql =====
-- 0014d UP. RLS, часть 4: займы, десятки/челленджи/рейтинги, знания, монетизация-demo, служебное
-- + BEFORE UPDATE триггер app.protect_columns (§15.1 «клиентский UPDATE служебных колонок → 403», ЦЛ-09/G0/§14 АРХ-23).
BEGIN;

CREATE POLICY pol_contracts_select ON public.contracts FOR SELECT TO authenticated USING (
  (status = 'proposed' AND is_public) OR borrower_id = app.current_user_id() OR lender_id = app.current_user_id()
  OR guarantor_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role())
  OR EXISTS (SELECT 1 FROM public.contract_offers o WHERE o.contract_id = contracts.id AND o.lender_id = app.current_user_id()));
CREATE POLICY pol_contracts_insert ON public.contracts FOR INSERT TO authenticated
  WITH CHECK (app.guard(borrower_id = app.current_user_id()
                        AND (SELECT kyc_status FROM public.profiles WHERE user_id = app.current_user_id()) = 'verified',
                        'kyc_required')); -- Р-04 + точка contract_create гейтится на экране и в RPC
CREATE POLICY pol_contracts_update ON public.contracts FOR UPDATE TO authenticated
  USING (borrower_id = app.current_user_id() OR lender_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(borrower_id = app.current_user_id() OR lender_id = app.current_user_id() OR app.is_admin(),
                        'not_participant')); -- статусные колонки дополнительно закрыты protect_columns
CREATE POLICY pol_offers_select ON public.contract_offers FOR SELECT TO authenticated
  USING (lender_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_offers.contract_id
                     AND c.borrower_id = app.current_user_id()));
CREATE POLICY pol_offers_insert ON public.contract_offers FOR INSERT TO authenticated
  WITH CHECK (app.guard(lender_id = app.current_user_id()
                        AND (SELECT kyc_status FROM public.profiles WHERE user_id = app.current_user_id()) = 'verified',
                        'kyc_required'));
CREATE POLICY pol_offers_update ON public.contract_offers FOR UPDATE TO authenticated
  USING (lender_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_offers.contract_id
                     AND c.borrower_id = app.current_user_id())) -- отзыв своего / выбор победителя ведёт RPC
  WITH CHECK (app.guard(lender_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_cevents_select ON public.contract_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_events.contract_id
                  AND (c.borrower_id = app.current_user_id() OR c.lender_id = app.current_user_id() OR app.is_admin())));
CREATE POLICY pol_cdocs_select ON public.contract_documents FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_documents.contract_id
                  AND (c.borrower_id = app.current_user_id() OR c.lender_id = app.current_user_id()
                       OR (c.status = 'proposed' AND c.is_public) OR app.is_admin())));

-- Десятки: рейтинговая витрина открыта; приватная статистика — entitlement ten_private_stats (membership-точка);
-- состав/баллы пишет A04 (админ) и серверные функции.
CREATE POLICY pol_tens_select ON public.tens FOR SELECT TO authenticated
  USING ((NOT is_private_stats) OR app.has_feature('ten_private_stats') OR app.is_admin()
         OR captain_user_id = app.current_user_id()
         OR EXISTS (SELECT 1 FROM public.ten_members m WHERE m.ten_id = tens.id
                     AND m.user_id = app.current_user_id() AND m.left_at IS NULL));
CREATE POLICY pol_tens_write ON public.tens FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_clans_select ON public.clans FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_clans_write ON public.clans FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_ten_members_select ON public.ten_members FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.ten_members m2 WHERE m2.ten_id = ten_members.ten_id
                     AND m2.user_id = app.current_user_id() AND m2.left_at IS NULL));
CREATE POLICY pol_ten_members_write ON public.ten_members FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_invites_select ON public.ten_invites FOR SELECT TO authenticated
  USING (to_user_id = app.current_user_id() OR from_user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_invites_insert ON public.ten_invites FOR INSERT TO authenticated
  WITH CHECK (app.guard(from_user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_invites_update ON public.ten_invites FOR UPDATE TO authenticated
  USING (to_user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(to_user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_ten_events_select ON public.ten_events FOR SELECT TO authenticated
  USING (app.is_admin() OR user_id = app.current_user_id()
         OR EXISTS (SELECT 1 FROM public.ten_members m WHERE m.ten_id = ten_events.ten_id
                     AND m.user_id = app.current_user_id() AND m.left_at IS NULL));
CREATE POLICY pol_challenges_select ON public.challenges FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_challenges_write ON public.challenges FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_cprog_select ON public.challenge_progress FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_ratings_select ON public.ratings FOR SELECT TO authenticated
  USING (app.has_feature('rating_analytics') OR app.is_admin()
         OR position <= 10); -- топ-лист E50 виден всем, аналитика breakdown — под замком
CREATE POLICY pol_awards_select ON public.awards FOR SELECT TO authenticated USING (true);

-- Знания: каталог открыт; premium-материал — только с entitlement (lock-blur превью отдаёт клиент отдельный read-only view);
-- correct_index скрыт от всех клиентов (ТЗ-БЕЗ-05): SELECT-политика не отдаёт строку без права на тест.
CREATE POLICY pol_ksections_select ON public.knowledge_sections FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_karticles_select ON public.knowledge_articles FOR SELECT TO authenticated USING (
  NOT is_premium OR app.has_feature('knowledge_premium_article') OR app.is_admin()
  OR EXISTS (SELECT 1 FROM public.article_progress ap
              WHERE ap.article_id = knowledge_articles.id AND ap.user_id = app.current_user_id()));
CREATE POLICY pol_karticles_write ON public.knowledge_articles FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_aprog_rw ON public.article_progress FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only'));
-- correct_index скрыт от клиентов полностью (ТЗ-БЕЗ-05): строка с колонкой не отдаётся; выдача теста —
-- через v_test_questions (security_invoker, без correct_index), сама таблица — только админ/service-role.
CREATE POLICY pol_tq_select ON public.test_questions FOR SELECT TO authenticated USING (app.is_admin());
-- Вопросы теста до сдачи недоступны клиенту вовсе (correct_index утёк бы вместе со строкой);
-- выдача теста идёт edge-функцией service-role, это осознанная форма сокрытия (ТЗ-БЕЗ-05).
CREATE POLICY pol_ta_select ON public.test_attempts FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_ta_insert ON public.test_attempts FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only')); -- score/passed закрывает protect_columns
CREATE POLICY pol_quals_select ON public.qualifications FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_qualreq_select ON public.qualification_requirements FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_qual_write ON public.qualifications FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_qprog_rw ON public.qualification_progress FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_certs_select ON public.certificates FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_certs_insert ON public.certificates FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));

-- Монетизация-demo: клиент читает свою историю, пишет через сервисный путь (имитацию проводит edge-функция);
-- прямое чтение чужих платежей запрещено (ТЗ-БЕЗ-05).
CREATE POLICY pol_paydemo_select ON public.payments_demo FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_paydemo_insert ON public.payments_demo FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only'));
-- Служебный журнал: клиентам закрыт полностью (service-role пишет напрямую, обходя RLS).
CREATE POLICY pol_audit_select ON public.audit_log FOR SELECT TO authenticated USING (app.is_admin());

-- Единственная строка конфига: чтение всем аутентифицированным (realtime-подписка клиентов),
-- запись — только админ (A07/E76 через сервисный путь); смена демо-флагов пишется в audit_log сервером.
CREATE POLICY pol_app_settings_select ON public.app_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_app_settings_update ON public.app_settings FOR UPDATE TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));

COMMIT;

-- ===== 0014e_up_protected_columns_and_finance_view.sql =====
-- 0014e UP. Защита служебных колонок (§15.1 «клиентский UPDATE служебных колонок → 42501», ЦЛ-09, G0, АРХ-23)
-- и view гейтинга финансовых блоков (матрица 04 §2.4: «финблок — отдельная view с проверкой entitlement»).
BEGIN;

CREATE OR REPLACE FUNCTION public.app_protect_columns_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ DECLARE t text := TG_TABLE_NAME;
  BEGIN
    -- Серверные пути: service_role (seed/edge, ТЗ-БЕЗ-06) и SECURITY DEFINER-RPC (app.server_write).
    IF coalesce(app.jwt_claim('role'), '') IN ('service_role','supabase_admin','postgres')
       OR coalesce(current_setting('app.server_write', true), '') = 'on'
    THEN RETURN NEW; END IF;
    IF NEW.is_seed IS DISTINCT FROM OLD.is_seed THEN PERFORM app.rls_deny('protected_column'); END IF; -- G0
    IF t = 'blog_posts' THEN
      IF NEW.likes_count IS DISTINCT FROM OLD.likes_count OR NEW.comments_count IS DISTINCT FROM OLD.comments_count
      THEN PERFORM app.rls_deny('protected_column'); END IF; -- форма x=x±1 принадлежит триггеру (ТРАНЗ-2)
      IF NEW.moderation_status IS DISTINCT FROM OLD.moderation_status
         AND NOT ('R4' = ANY (app.auth_role()) OR app.is_admin())
      THEN PERFORM app.rls_deny('wrong_role'); END IF; -- R-4 пишет moderation_status (A02)
    ELSIF t = 'comments' AND NEW.removed_reason IS DISTINCT FROM OLD.removed_reason
          AND NOT ('R4' = ANY (app.auth_role()) OR app.is_admin()) THEN PERFORM app.rls_deny('wrong_role');
    ELSIF t = 'users' AND NEW.role_set IS DISTINCT FROM OLD.role_set AND NOT app.is_admin()
    THEN PERFORM app.rls_deny('wrong_role'); -- роли выдаёт A01
    ELSIF t = 'profiles' AND (NEW.kyc_status IS DISTINCT FROM OLD.kyc_status
          OR NEW.verified_at IS DISTINCT FROM OLD.verified_at) THEN PERFORM app.rls_deny('protected_column');
    ELSIF t = 'projects' AND (NEW.raised_amount IS DISTINCT FROM OLD.raised_amount
          OR NEW.status IS DISTINCT FROM OLD.status)
          AND NOT app.is_admin() THEN PERFORM app.rls_deny('protected_column'); -- ЦЛ-09 + АРХ-23 (переходы — RPC/A03)
    ELSIF t = 'project_participants' AND (NEW.amount IS DISTINCT FROM OLD.amount
          OR NEW.status IS DISTINCT FROM OLD.status) AND NOT app.is_admin()
    THEN PERFORM app.rls_deny('protected_column'); -- статусы — RPC apply/confirm (АРХ-23)
    ELSIF t = 'contracts' AND (NEW.overpay IS DISTINCT FROM OLD.overpay
          OR NEW.total_due IS DISTINCT FROM OLD.total_due
          OR NEW.borrower_rating IS DISTINCT FROM OLD.borrower_rating
          OR NEW.lender_id IS DISTINCT FROM OLD.lender_id
          OR NEW.status IS DISTINCT FROM OLD.status) AND NOT app.is_admin()
    THEN PERFORM app.rls_deny('protected_column'); -- ЦЛ-09/ЦЛ-10: lender_id пишет contract_accept_offer
    ELSIF t = 'entitlements' AND (NEW.feature_keys IS DISTINCT FROM OLD.feature_keys
          OR NEW.granted_by IS DISTINCT FROM OLD.granted_by
          OR NEW.kind IS DISTINCT FROM OLD.kind
          OR NEW.ref_id IS DISTINCT FROM OLD.ref_id) THEN PERFORM app.rls_deny('protected_column'); -- §14.5
    ELSIF t IN ('tens','clans','ten_members','challenge_progress')
          AND (NEW.season_points IS DISTINCT FROM OLD.season_points
               OR NEW.personal_points IS DISTINCT FROM OLD.personal_points
               OR NEW.points IS DISTINCT FROM OLD.points
               OR NEW.metrics IS DISTINCT FROM OLD.metrics) AND NOT app.is_admin()
    THEN PERFORM app.fail('POINTS_DELTA_LIMIT'); -- ЦЛ-12: баллы — score_award/A04
    ELSIF t = 'test_attempts' AND (NEW.score_pct IS DISTINCT FROM OLD.score_pct
          OR NEW.passed IS DISTINCT FROM OLD.passed) THEN PERFORM app.rls_deny('protected_column'); -- ЦЛ-09
    ELSIF t = 'payments_demo' AND (NEW.amount IS DISTINCT FROM OLD.amount
          OR NEW.status IS DISTINCT FROM OLD.status) THEN PERFORM app.rls_deny('protected_column'); -- ЦЛ-09
    ELSIF t = 'certificates' AND (NEW.number IS DISTINCT FROM OLD.number
          OR NEW.is_paid IS DISTINCT FROM OLD.is_paid OR NEW.price IS DISTINCT FROM OLD.price)
    THEN PERFORM app.rls_deny('protected_column');
    ELSIF t = 'messages' AND (NEW.body IS DISTINCT FROM OLD.body OR NEW.kind IS DISTINCT FROM OLD.kind
          OR NEW.sender_id IS DISTINCT FROM OLD.sender_id OR NEW.chat_id IS DISTINCT FROM OLD.chat_id
          OR NEW.media_url IS DISTINCT FROM OLD.media_url OR NEW.client_ref IS DISTINCT FROM OLD.client_ref)
    THEN PERFORM app.rls_deny('protected_column'); -- сообщение неизменяемо, append только read_by
    END IF;
    RETURN NEW;
  END $$;

DO $$ DECLARE t text;
  BEGIN
    FOREACH t IN ARRAY ARRAY[
      'blog_posts','comments','users','profiles','projects','project_participants',
      'contracts','entitlements','tens','clans','ten_members','challenge_progress',
      'test_attempts','payments_demo','certificates','messages']
    LOOP
      EXECUTE format('DROP TRIGGER IF EXISTS trg_protect_columns ON public.%I', t);
      EXECUTE format('CREATE TRIGGER trg_protect_columns BEFORE UPDATE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.app_protect_columns_fn()', t);
    END LOOP;
  END $$;

-- Гейтинг финансовых колонок отдельной view (матрица 04 §2.4; ТЗ-E61-L02 — контент не отдаётся клиенту вовсе).
CREATE OR REPLACE VIEW public.v_business_finance AS
SELECT b.id, b.name, b.finance
  FROM public.businesses b
 WHERE (b.owner_id = app.current_user_id() OR app.has_feature('business_finance') OR app.is_admin());
GRANT SELECT ON public.v_business_finance TO authenticated;

-- Вопросы теста без правильных ответов: таблица под RLS «только админ», выдача — этой security-definer view
-- (владелец обходит RLS таблицы, колонка correct_index в проекцию не входит — утекать нечему, ТЗ-БЕЗ-05).
CREATE OR REPLACE VIEW public.v_test_questions AS
SELECT q.id, q.article_id, q.question, q.options, q.sort_order
  FROM public.test_questions q;
REVOKE ALL ON public.v_test_questions FROM anon;
GRANT SELECT ON public.v_test_questions TO authenticated;

COMMIT;

-- ===== 0015_up_seed_reference_data.sql =====
-- 0015 UP. Сид справочников (G8: детерминированные uuidv5-id, UPSERT по PK/уникальному коду, is_seed=true):
-- тарифы 3900/7900/14900, опции, квалификации 4 кода, конфигурация-один-ряд, пример челленджа с target_points.
BEGIN;

INSERT INTO public.subscription_plans (id, code, name, price_month, price_year, features, feature_keys, highlight, sort_order, active, is_seed)
VALUES
 (uuid_generate_v5(app.anomaly_ns(),'plan/start'),'start','Старт',3900,3900*12,
  '["Лента и блог сообщества","Каталог проектов и займов","Базовый профиль участника","Уведомления о новых листингах"]'::jsonb,
  ARRAY['premium_content'],false,10,true,true),
 (uuid_generate_v5(app.anomaly_ns(),'plan/growth'),'growth','Рост',7900,7900*10,
  '["Всё из «Старта»","Финансовые показатели проектов","Полные условия договоров","Приватный чат проектов","Аналитика рейтинга"]'::jsonb,
  ARRAY['premium_content','project_financials','contract_full_terms','project_documents_premium','rating_analytics','business_finance','profile_finance_blocks','search_advanced_filters','knowledge_premium_article','certificate_paid_download'],true,20,true,true),
 (uuid_generate_v5(app.anomaly_ns(),'plan/syndicate'),'syndicate','Синдикат',14900,14900*10,
  '["Всё из «Роста»","Участие в проектах без ограничений каталога","Создание займов и сделок","Статистика десяток","Приоритетная поддержка"]'::jsonb,
  ARRAY['premium_content','project_financials','project_private_chat','project_documents_premium','contract_full_terms','project_participate','contract_create','ten_private_stats','rating_analytics','certificate_paid_download','business_finance','profile_finance_blocks','search_advanced_filters','knowledge_premium_article'],false,30,true,true)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, price_month = EXCLUDED.price_month, price_year = EXCLUDED.price_year,
  features = EXCLUDED.features, feature_keys = EXCLUDED.feature_keys, highlight = EXCLUDED.highlight,
  sort_order = EXCLUDED.sort_order, active = true, is_seed = true;

INSERT INTO public.plan_options (id, code, name, price_month, feature_key, available_in, active, sort_order, is_seed)
VALUES
 (uuid_generate_v5(app.anomaly_ns(),'option/invest_radar'),'invest_radar','Инвестиционный радар',1900,'search_advanced_filters','{start,growth}',true,10,true),
 (uuid_generate_v5(app.anomaly_ns(),'option/boosted_profile'),'boosted_profile','Усиленный профиль',990,'profile_finance_blocks','{start,growth,syndicate}',true,20,true),
 (uuid_generate_v5(app.anomaly_ns(),'option/second_business'),'second_business','Второй бизнес',1490,'business_finance','{start,growth}',true,30,true),
 (uuid_generate_v5(app.anomaly_ns(),'option/early_challenges'),'early_challenges','Ранний доступ к челленджам',790,'rating_analytics','{start}',true,40,true)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, price_month = EXCLUDED.price_month,
  feature_key = EXCLUDED.feature_key, available_in = EXCLUDED.available_in, active = true, is_seed = true;

-- Четыре трека квалификации (DDL-6 канон). community_moderator финансовых функций не открывает (полномочия — role_set).
INSERT INTO public.qualifications (id, code, name, description, requires_qualification_id, alt_paid_plan, feature_keys, sort_order, is_seed)
VALUES
 (uuid_generate_v5(app.anomaly_ns(),'qualification/investor_basic'),'investor_basic','Инвестор: базовый',
  'Основы оценки проектов и рисков',NULL,'start',ARRAY['project_financials'],10,true),
 (uuid_generate_v5(app.anomaly_ns(),'qualification/investor_loans'),'investor_loans','Инвестор: займы',
  'Как читать договор займа и оценивать заёмщика',
  uuid_generate_v5(app.anomaly_ns(),'qualification/investor_basic'),'growth',ARRAY['contract_full_terms'],20,true),
 (uuid_generate_v5(app.anomaly_ns(),'qualification/project_author'),'project_author','Автор проекта',
  'Упаковка листинга, слоты, отчётность',NULL,'syndicate',ARRAY['project_participate','contract_create'],30,true),
 (uuid_generate_v5(app.anomaly_ns(),'qualification/community_moderator'),'community_moderator','Модератор сообщества',
  'Правила сообщества и модерация контента. Полномочие A02 живёт в profiles.role_set, НЕ в entitlement (зафиксировано для ТК)',
  NULL,NULL,ARRAY['premium_content'],40,true)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
  requires_qualification_id = EXCLUDED.requires_qualification_id, alt_paid_plan = EXCLUDED.alt_paid_plan,
  feature_keys = EXCLUDED.feature_keys, sort_order = EXCLUDED.sort_order, is_seed = true;

-- Единственные строки конфига (G6/G8 seeded-id).
INSERT INTO public.app_settings (id, single_row_guard, demo_premium_mode, show_demo_panel, auto_moderate_listings,
                                 bot_replies_enabled, season_starts_at, demo_cron_enabled, is_seed)
VALUES (uuid_generate_v5(app.anomaly_ns(),'app_settings/main'), true, false, false, true, true,
        '2026-01-01T00:00:00+03', true, true)
ON CONFLICT (single_row_guard) DO NOTHING;

INSERT INTO public.community_profile (id, single_row_guard, name, tagline, is_seed)
VALUES (uuid_generate_v5(app.anomaly_ns(),'community_profile/main'), true, 'АномалиЯ',
        'Эксклюзивное пространство для участников', true)
ON CONFLICT (single_row_guard) DO NOTHING;

-- Пример активного челленджа: цель хранится в rules (соглашение @> {"target_points": N}, ТЗ-E49-L05).
INSERT INTO public.challenges (id, title, description, rules, starts_at, ends_at, scoring, prize, status, scope, is_seed)
VALUES (uuid_generate_v5(app.anomaly_ns(),'challenge/winter_sprint'), 'Зимний спринт',
        'Накопите 1000 баллов десятки за месяц: сделки, обучение, встречи.',
        '[{"text":"Деals, обучение, встречи"},{"target_points":1000}]'::jsonb,
        now() - interval '1 day', now() + interval '29 days',
        '{"deal":80,"course":40,"post":5,"meeting":20}'::jsonb,
        'Золото сезона S01', 'active', 'ten', true)
ON CONFLICT DO NOTHING;

COMMIT;

-- ===== 0016_d2_seed_compat_and_arx21_toggles.sql =====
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
