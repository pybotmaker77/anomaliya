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
