-- 0017 UP. R1: таблицы, которых не хватило волне Ф1 (живут как ext-моки): listings, listing_offers,
-- loan_applications, kb_articles, kb_files, saved_posts. Стиль — 0006/0008a (DDL), 0013a (триггеры
-- set_updated_at), 0014d (RLS). FK-цели проверены: users, blog_posts, knowledge_sections — список
-- таблиц 0013a и типы BlogPostsRow/KnowledgeSectionsRow/UsersRow; businesses — 0006.
BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) listings — объявления бизнеса (продажа/покупка/услуга).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.listings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  kind        varchar(10) NOT NULL,
  title       varchar(120) NOT NULL,
  description text,
  price       numeric(12,0),                                -- NULL — «цена договорная»
  status      varchar(10) NOT NULL DEFAULT 'draft',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_listings_kind CHECK (kind IN ('sell','buy','service')),
  CONSTRAINT CK_listings_title CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  CONSTRAINT CK_listings_description CHECK (description IS NULL OR char_length(description) <= 2000),
  CONSTRAINT CK_listings_price CHECK (price IS NULL OR price BETWEEN 1000 AND 100000000),
  CONSTRAINT CK_listings_status CHECK (status IN ('draft','published','closed'))
);
CREATE INDEX listings_business_idx ON public.listings(business_id, status);
COMMENT ON TABLE  public.listings             IS 'R1 ext-мок: объявления бизнеса (sell/buy/service). Волна Ф2.';
COMMENT ON COLUMN public.listings.price       IS 'Цена в рублях; NULL — цена договорная (CHECK допускает NULL).';
COMMENT ON COLUMN public.listings.status      IS 'Жизненный цикл: draft → published → closed; переходы ведёт RPC.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) listing_offers — отклики-оферты на объявление (аналог contract_offers, 0008a).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.listing_offers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id     uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  bidder_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount_offered numeric(12,0) NOT NULL,
  message        text,
  status         varchar(10) NOT NULL DEFAULT 'pending',
  decided_at     timestamptz,                                -- только сервер (RPC решения)
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  is_seed        boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_listing_offers_amount_offered CHECK (amount_offered BETWEEN 10000 AND 1000000),
  CONSTRAINT CK_listing_offers_message CHECK (message IS NULL OR char_length(message) <= 500),
  CONSTRAINT CK_listing_offers_status CHECK (status IN ('pending','accepted','declined'))
);
CREATE INDEX listing_offers_listing_idx ON public.listing_offers(listing_id, status);
-- Ровно один accepted-отклик на объявление (третья линия, аналог ЦЛ-10 из 0008a).
CREATE UNIQUE INDEX listing_offers_accepted_ux ON public.listing_offers(listing_id) WHERE status = 'accepted';
COMMENT ON TABLE  public.listing_offers            IS 'R1 ext-мок: оферты покупателей на объявление.';
COMMENT ON COLUMN public.listing_offers.decided_at IS 'Момент решения по оферте; пишет только серверный RPC.';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) loan_applications — заявки на заём (код формата AN-ГГГГ-NNN…, как CK_contracts_code в 0008a).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.loan_applications (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             varchar(20) NOT NULL UNIQUE,
  borrower_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount           numeric(12,0) NOT NULL,
  term_days        int NOT NULL,
  rate_pct         numeric(5,2) NOT NULL,
  purpose          text,
  status           varchar(12) NOT NULL DEFAULT 'draft',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  is_seed          boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_loan_applications_code CHECK (code ~ '^AN-[0-9]{4}-[0-9]{3,6}$'),
  CONSTRAINT CK_loan_applications_amount CHECK (amount BETWEEN 10000 AND 1000000),
  CONSTRAINT CK_loan_applications_term_days CHECK (term_days BETWEEN 1 AND 730),
  CONSTRAINT CK_loan_applications_rate_pct CHECK (rate_pct BETWEEN 1 AND 50),
  CONSTRAINT CK_loan_applications_purpose CHECK (purpose IS NULL OR char_length(purpose) <= 500),
  CONSTRAINT CK_loan_applications_status CHECK
    (status IN ('draft','submitted','review','approved','rejected','withdrawn'))
);
CREATE INDEX loan_applications_borrower_idx ON public.loan_applications(borrower_user_id, status);
COMMENT ON TABLE  public.loan_applications      IS 'R1 ext-мок: заявки на заём до подключения домена contracts.';
COMMENT ON COLUMN public.loan_applications.code IS 'Человекочитаемый код заявки, формат ^AN-[0-9]{4}-[0-9]{3,6}$ (как contracts.code).';

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) kb_articles — статьи базы знаний (секции — существующая knowledge_sections).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.kb_articles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id   uuid NOT NULL REFERENCES public.knowledge_sections(id) ON DELETE CASCADE,
  title        varchar(200) NOT NULL,
  excerpt      text,
  body         jsonb NOT NULL DEFAULT '[]'::jsonb,           -- блоки контента; всегда массив
  is_premium   boolean NOT NULL DEFAULT false,               -- контент под entitlement, как knowledge_articles
  views        integer NOT NULL DEFAULT 0,                   -- счётчик ведёт сервер
  read_minutes int NOT NULL DEFAULT 5,
  tags         varchar(30)[] NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_kb_articles_title CHECK (char_length(btrim(title)) BETWEEN 3 AND 200),
  CONSTRAINT CK_kb_articles_excerpt CHECK (excerpt IS NULL OR char_length(excerpt) <= 400),
  CONSTRAINT CK_kb_articles_body CHECK (jsonb_typeof(body) = 'array'),
  CONSTRAINT CK_kb_articles_views CHECK (views >= 0),
  CONSTRAINT CK_kb_articles_read_minutes CHECK (read_minutes BETWEEN 1 AND 600)
);
CREATE INDEX kb_articles_section_idx ON public.kb_articles(section_id, is_premium);
COMMENT ON TABLE  public.kb_articles          IS 'R1 ext-мок: статьи базы знаний (отдельно от knowledge_articles).';
COMMENT ON COLUMN public.kb_articles.body     IS 'JSONB-массив блоков контента (CHECK jsonb_typeof = array).';
COMMENT ON COLUMN public.kb_articles.is_premium IS 'Premium-статьи отдаются только с entitlement (см. pol_karticles_select в 0014d).';

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) kb_files — файлы-вложения статей KB (Storage-путевые указатели).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.kb_files (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id   uuid NOT NULL REFERENCES public.kb_articles(id) ON DELETE CASCADE,
  file_name    varchar(200) NOT NULL,
  storage_path varchar(400) NOT NULL,                        -- путь в Supabase Storage
  size_bytes   bigint NOT NULL,
  pages        int,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  is_seed      boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_kb_files_size_bytes CHECK (size_bytes > 0),
  CONSTRAINT CK_kb_files_pages CHECK (pages IS NULL OR pages BETWEEN 1 AND 500)
);
CREATE INDEX kb_files_article_idx ON public.kb_files(article_id);
COMMENT ON TABLE  public.kb_files              IS 'R1 ext-мок: вложения статей kb_articles.';
COMMENT ON COLUMN public.kb_files.storage_path IS 'Относительный путь объекта в Supabase Storage (без публичного URL).';

-- ─────────────────────────────────────────────────────────────────────────────
-- 6) saved_posts — закладки пользователей на посты блога.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.saved_posts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id    uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean NOT NULL DEFAULT false,
  CONSTRAINT saved_posts_pair_ux UNIQUE (user_id, post_id)
);
CREATE INDEX saved_posts_user_idx ON public.saved_posts(user_id, created_at DESC);
COMMENT ON TABLE public.saved_posts IS 'R1 ext-мок: закладки постов (UNIQUE user_id+post_id).';

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS (образец 0014d). Чтение — аутентифицированным; запись — владельцем строки;
-- где владельца нет (контент KB) — клиентам закрыто вовсе, пишет админ/RPC.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.listings          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_offers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kb_articles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kb_files          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_posts       ENABLE ROW LEVEL SECURITY;

-- listings: владелец = owner бизнеса; переходы статуса ведёт RPC, прямая запись ограничена владельцем.
CREATE POLICY pol_listings_select ON public.listings FOR SELECT TO authenticated
  USING (auth.role() = 'authenticated');
CREATE POLICY pol_listings_write ON public.listings FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = listings.business_id
                  AND b.owner_id = app.current_user_id()))
  WITH CHECK (app.guard(EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = listings.business_id
                  AND b.owner_id = app.current_user_id()), 'own_only'));

-- listing_offers: читает и автор оферты, и владелец объявления; пишет только автор оферты (решение — RPC).
CREATE POLICY pol_loffers_select ON public.listing_offers FOR SELECT TO authenticated
  USING (auth.role() = 'authenticated');
CREATE POLICY pol_loffers_insert ON public.listing_offers FOR INSERT TO authenticated
  WITH CHECK (app.guard(bidder_user_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_loffers_update ON public.listing_offers FOR UPDATE TO authenticated
  USING (bidder_user_id = app.current_user_id()
         OR EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_offers.listing_id
                     AND l.business_id IN (SELECT b.id FROM public.businesses b
                                            WHERE b.owner_id = app.current_user_id())))
  WITH CHECK (app.guard(bidder_user_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_loffers_delete ON public.listing_offers FOR DELETE TO authenticated
  USING (bidder_user_id = app.current_user_id());

-- loan_applications: заявка своя; решение по ней принимает только серверный RPC (ADM-RPC-ONLY для статусов).
CREATE POLICY pol_loanapps_select ON public.loan_applications FOR SELECT TO authenticated
  USING (auth.role() = 'authenticated');
CREATE POLICY pol_loanapps_write ON public.loan_applications FOR ALL TO authenticated
  USING (borrower_user_id = app.current_user_id())
  WITH CHECK (app.guard(borrower_user_id = app.current_user_id(), 'own_only'));

-- kb_articles / kb_files: витрина читается, записи нет ни у клиента, ни у рядового админа напрямую —
-- ADM-RPC-ONLY: контент KB публикует сервисный путь (edge-функция service-role обходит RLS).
CREATE POLICY pol_kbarticles_select ON public.kb_articles FOR SELECT TO authenticated
  USING (auth.role() = 'authenticated');
CREATE POLICY pol_kbarticles_write ON public.kb_articles FOR ALL TO authenticated
  USING (false) WITH CHECK (false); -- ADM-RPC-ONLY: прав нет ни на одну операцию; пишет только service-role
CREATE POLICY pol_kbfiles_select ON public.kb_files FOR SELECT TO authenticated
  USING (auth.role() = 'authenticated');
CREATE POLICY pol_kbfiles_write ON public.kb_files FOR ALL TO authenticated
  USING (false) WITH CHECK (false); -- ADM-RPC-ONLY: вложения загружает сервисный путь

-- saved_posts: строго свои закладки.
CREATE POLICY pol_savedposts_rw ON public.saved_posts FOR ALL TO authenticated
  USING (user_id = app.current_user_id())
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only'));

-- Чтение таблиц клиентам (Supabase-выдача через PostgREST без явного GRANT невозможна).
GRANT SELECT ON public.listings, public.listing_offers, public.loan_applications,
                public.kb_articles, public.kb_files, public.saved_posts TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Триггеры updated_at (образец 0013a: public.set_updated_at()).
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['listings','listing_offers','loan_applications',
                           'kb_articles','kb_files','saved_posts']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON public.%I
                      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t);
  END LOOP;
END $$;

COMMIT;
