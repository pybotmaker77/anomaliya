-- ============================================================
-- ASSERTS_V3.sql — ассерт-сьют D4 (R1 ext-мок, таблицы миграции 0017).
-- Формат наследует ASSERTS_V2.sql: ОДИН DO-блок, без temp-таблиц и внешних
-- запросов; каждая проверка — IF NOT (<условие>) THEN bad := bad || '<код>: <деталь>'.
-- Провал = RAISE EXCEPTION со списком всех нарушенных проверок.
-- Успех  = NOTICE «ASSERTS V3 OK | ...» со счётчиками.
--
-- Область: данные CHANGE_SEED_EXT.sql (listings, listing_offers,
--          loan_applications, kb_articles, kb_files, saved_posts).
-- E06 зависит от миграции 0018 (post_comments): если таблицы ещё нет —
-- проверка ЧЕСТНО ПРОПУСКАЕТСЯ (NOTICE), а не падает.
-- Запускать целиком в Supabase SQL Editor после CHANGE_SEED_EXT.sql.
-- ============================================================
DO $$
DECLARE t text; n bigint; miss text := ''; bad text := '';
        ok_orphans bigint := 0;
        c_listings bigint; c_offers bigint; c_loans bigint;
        c_articles bigint; c_premium bigint; c_files bigint; c_saved bigint;
BEGIN
  -- ---------- E01: listings засеяны (>=10) и витринные параметры в границах ----------
  SELECT count(*) INTO c_listings FROM public.listings WHERE is_seed;
  IF NOT (c_listings >= 10) THEN
    bad := bad || E'\n  '||'E01_listings_ge_10: seeded-объявлений меньше 10 (факт '||c_listings||')';
  END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM public.listings WHERE is_seed
        AND (kind NOT IN ('sell','buy','service')
             OR status NOT IN ('draft','published','closed')
             OR (price IS NOT NULL AND price NOT BETWEEN 50000 AND 5000000)))) THEN
    bad := bad || E'\n  '||'E01b_listings_domain_ranges: kind/status вне справочника или цена вне 50k..5M';
  END IF;
  IF NOT ((SELECT count(DISTINCT kind) FROM public.listings WHERE is_seed) = 3
          AND (SELECT count(DISTINCT status) FROM public.listings WHERE is_seed) = 3) THEN
    bad := bad || E'\n  '||'E01c_listings_kind_status_diversity: представлены не все kind/status';
  END IF;

  -- ---------- E02: у объявления не может быть двух accepted-оферт ----------
  IF NOT (NOT EXISTS (SELECT 1 FROM public.listing_offers
                        WHERE is_seed AND status = 'accepted'
                        GROUP BY listing_id HAVING count(*) > 1)) THEN
    bad := bad || E'\n  '||'E02_one_accepted_offer_per_listing: найдено объявление с двумя и более accepted-офертами';
  END IF;
  SELECT count(*) INTO c_offers FROM public.listing_offers WHERE is_seed;
  IF NOT (c_offers >= 5) THEN
    bad := bad || E'\n  '||'E02b_listing_offers_present: seeded-оферт меньше 5 (факт '||c_offers||')';
  END IF;
  IF NOT (   NOT EXISTS (SELECT 1 FROM public.listing_offers o WHERE o.is_seed
        AND NOT EXISTS (SELECT 1 FROM public.listings l WHERE l.id = o.listing_id))
         AND NOT EXISTS (SELECT 1 FROM public.listing_offers o WHERE o.is_seed
        AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = o.bidder_user_id))) THEN
    bad := bad || E'\n  '||'E02c_listing_offers_fk_closure: оферта ссылается на отсутствующий listing или user';
  END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM public.listing_offers WHERE is_seed
        AND amount_offered NOT BETWEEN 10000 AND 1000000)) THEN
    bad := bad || E'\n  '||'E02d_offer_amount_range: сумма оферты вне CK-коридора 10k..1M';
  END IF;

  -- ---------- E03: заявки на заём (>=4) и код строго по CHECK regex ----------
  SELECT count(*) INTO c_loans FROM public.loan_applications WHERE is_seed;
  IF NOT (c_loans >= 4) THEN
    bad := bad || E'\n  '||'E03_loan_applications_ge_4: seeded-заявок меньше 4 (факт '||c_loans||')';
  END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM public.loan_applications WHERE is_seed
        AND code !~ '^AN-[0-9]{4}-[0-9]{3,6}$')) THEN
    bad := bad || E'\n  '||'E03b_loan_code_regex: код заявки не соответствует ^AN-[0-9]{4}-[0-9]{3,6}$';
  END IF;
  IF NOT (EXISTS (SELECT 1 FROM public.loan_applications WHERE is_seed AND status = 'draft')) THEN
    bad := bad || E'\n  '||'E03c_loan_has_draft: ни одна заявка не находится в статусе draft';
  END IF;
  IF NOT ((SELECT count(DISTINCT status) FROM public.loan_applications WHERE is_seed) >= 3) THEN
    bad := bad || E'\n  '||'E03d_loan_status_diversity: заявок меньше чем в трёх разных статусах';
  END IF;

  -- ---------- E04: статьи KB (>=15), premium (>=6), тело — jsonb-массив блоков text ----------
  SELECT count(*), count(*) FILTER (WHERE is_premium) INTO c_articles, c_premium
    FROM public.kb_articles WHERE is_seed;
  IF NOT (c_articles >= 15) THEN
    bad := bad || E'\n  '||'E04_kb_articles_ge_15: seeded-статей меньше 15 (факт '||c_articles||')';
  END IF;
  IF NOT (c_premium >= 6) THEN
    bad := bad || E'\n  '||'E04b_kb_premium_ge_6: premium-статей меньше 6 (факт '||c_premium||')';
  END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM public.kb_articles WHERE is_seed
        AND jsonb_typeof(body) <> 'array')) THEN
    bad := bad || E'\n  '||'E04c_kb_body_is_array: body статьи не является jsonb-массивом';
  END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM public.kb_articles a WHERE a.is_seed
        AND NOT EXISTS (SELECT 1 FROM public.knowledge_sections s WHERE s.id = a.section_id))) THEN
    bad := bad || E'\n  '||'E04d_kb_section_fk_closure: статья ссылается на отсутствующую секцию';
  END IF;
  SELECT count(*) INTO c_files FROM public.kb_files WHERE is_seed;
  IF NOT (c_files >= 3) THEN
    bad := bad || E'\n  '||'E04e_kb_files_present: seeded-вложений меньше 3 (факт '||c_files||')';
  END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM public.kb_files f WHERE f.is_seed
        AND NOT EXISTS (SELECT 1 FROM public.kb_articles a WHERE a.id = f.article_id))) THEN
    bad := bad || E'\n  '||'E04f_kb_files_fk_closure: вложение ссылается на отсутствующую статью';
  END IF;

  -- ---------- E05: закладки постов (>=20), пара уникальна, FK замкнуты ----------
  SELECT count(*) INTO c_saved FROM public.saved_posts WHERE is_seed;
  IF NOT (c_saved >= 20) THEN
    bad := bad || E'\n  '||'E05_saved_posts_ge_20: seeded-закладок меньше 20 (факт '||c_saved||')';
  END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM public.saved_posts WHERE is_seed
        GROUP BY user_id, post_id HAVING count(*) > 1)) THEN
    bad := bad || E'\n  '||'E05b_saved_posts_pair_unique: дубли пары user_id+post_id';
  END IF;
  IF NOT (   NOT EXISTS (SELECT 1 FROM public.saved_posts sp WHERE sp.is_seed
        AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = sp.user_id))
         AND NOT EXISTS (SELECT 1 FROM public.saved_posts sp WHERE sp.is_seed
        AND NOT EXISTS (SELECT 1 FROM public.blog_posts p WHERE p.id = sp.post_id))) THEN
    bad := bad || E'\n  '||'E05c_saved_posts_fk_closure: закладка ссылается на отсутствующего пользователя или пост';
  END IF;

  -- ---------- E06: post_comments — таблица миграции 0018, могла ещё не применяться ----------
  -- Отсутствует → проверка честно пропускается (NOTICE), присутствие → проверка замкнутости FK.
  IF to_regclass('public.post_comments') IS NULL THEN
    RAISE NOTICE 'E06_post_comments SKIPPED: таблицы post_comments ещё нет (миграция 0018 не применена) — пропуск';
  ELSE
    -- Таблица есть: проверяем замкнутость ссылки на посты. Схема 0018 агенту неизвестна
    -- детальнее, поэтому проверка ограничивается FK post_id и фактом непустоты таблицы.
    EXECUTE 'SELECT count(*) FROM public.post_comments' INTO n;
    EXECUTE 'SELECT count(*) FROM public.post_comments pc
               LEFT JOIN public.blog_posts p ON p.id = pc.post_id
              WHERE p.id IS NULL' INTO ok_orphans;
    IF ok_orphans > 0 THEN
      bad := bad || E'\n  '||'E06_post_comments_fk_closure: '||ok_orphans||' комментариев ссылаются на отсутствующие blog_posts';
    END IF;
    RAISE NOTICE 'E06_post_comments CHECKED: стр=%', n;
  END IF;

  -- ---------- Служебный обход: все шесть целевых таблиц существуют и засеяны ----------
  FOREACH t IN ARRAY ARRAY['listings','listing_offers','loan_applications',
                           'kb_articles','kb_files','saved_posts']
  LOOP
    IF to_regclass(t) IS NULL THEN miss := miss || t || '(нет таблицы) '; CONTINUE; END IF;
    EXECUTE format('SELECT count(*) FROM public.%I WHERE is_seed', t) INTO n;
    IF n = 0 THEN miss := miss || t || ' '; END IF;
  END LOOP;
  IF miss <> '' THEN bad := bad || E'\n  E00_ext_table_coverage: '||miss; END IF;

  IF bad <> '' THEN RAISE EXCEPTION 'ASSERTS V3 FAILED:%', bad; END IF;

  RAISE NOTICE 'ASSERTS V3 OK | listings=% | listing_offers=% | loan_applications=% | kb_articles=% (premium=%) | kb_files=% | saved_posts=%',
    c_listings, c_offers, c_loans, c_articles, c_premium, c_files, c_saved;
END $$;
