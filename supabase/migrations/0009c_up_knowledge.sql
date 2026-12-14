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
