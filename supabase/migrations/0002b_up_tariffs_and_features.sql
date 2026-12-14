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
  CONSTRAINT CK_plan_options_available_in CHECK (available_in <@ ARRAY['start','growth','syndicate']),
  CONSTRAINT CK_plan_options_sort_order CHECK (sort_order BETWEEN 0 AND 9999)
);
-- FK feature_key → app_features(key) ON DELETE RESTRICT — отложенный ALTER (А.2 п.2) в 0010.
CREATE INDEX idx_plan_options_feature ON public.plan_options(feature_key);

COMMIT;
