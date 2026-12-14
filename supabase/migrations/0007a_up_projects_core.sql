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
