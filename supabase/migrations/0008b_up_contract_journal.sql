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
