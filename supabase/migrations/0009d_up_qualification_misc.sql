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
