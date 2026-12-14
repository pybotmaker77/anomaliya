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
