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
