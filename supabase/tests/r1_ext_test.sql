-- =============================================================================
-- r1_ext_test.sql — pgTAP-набор для таблиц волны R1 ext-мок (миграция 0017)
-- плюс защитные (defensive) проверки объектов миграции 0018 (post_comments,
-- rpc event_rsvp / post_comment_add / listing_offer_decide), которые пишутся
-- параллельно и могут ещё НЕ существовать на момент прогона.
--
-- КАК ЗАПУСКАТЬ
--   1) Через CLI (предпочтительно, локальный стек Supabase):
--        supabase start
--        supabase db reset                 -- миграции + seed (иначе не будет is_seed-родителей)
--        supabase test db                  # подхватывает файлы из supabase/tests/
--      Если ваш CLI требует суффикса `.test.sql` — переименуйте файл в
--      r1_ext_test.test.sql, содержимое от этого не меняется.
--   2) Напрямую через psql (CI / удалённая БД):
--        psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -X -q \
--             -f repo/anomaliya/supabase/tests/r1_ext_test.sql
--
-- ТРЕБОВАНИЯ К РОЛИ ПОДКЛЮЧЕНИЯ
--  Superuser или service_role: тесты вставляют строки напрямую, а RLS в 0017
--   объявлена ENABLE (без FORCE), поэтому владелец/суперюзер её обходит.
--  Само наличие RLS и политик проверяется по системным каталогам
--   (pg_policies / pg_class.relrowsecurity), а не поведению клиента —
--   поведенческие тесты RLS живут в отдельном наборе под `authenticated`.
--
-- КОНТРАКТ ПЛАНА (важно для сопровождения)
--   plan(N) в pgTAP фиксирован, поэтому каждая ветка «объекта нет» обязана
--   выдавать ровно столько же проверок, сколько соответствующая «объект есть»
--   ветка: вместо падения теста она выдаёт pass('SKIP: ...'). Так план всегда
--   сходится, а в выводе pg_prove видно, что реально было пропущено.
--   Всего проверок: 22 (см. разбивку перед select plan(22)).
--
--   Все изменения делаются внутри одной транзакции и в конце откатываются
--   (rollback) — тест не оставляет мусора в БД, его можно гонять многократно.
-- =============================================================================

create extension if not exists pgtap;

-- pgTAP в чистом PostgreSQL ставится в public, в Supabase — в схему extensions.
-- Добавляем в поиск оба варианта, чтобы ok()/plan()/finish() резолвились везде.
set search_path = public, extensions, pgtap;

begin;

-- ─────────────────────────────────────────────────────────────────────────────
-- Разбивка плана (22 проверки):
--   §1 listings: kind/status good/bad ............................ 4
--   §2 listing_offers: частичный unique на accepted .............. 4
--   §3 loan_applications: regex кода good/bad .................... 4
--   §4 kb_articles: body должен быть jsonb-массивом .............. 3
--   §5 saved_posts: уникальность пары user+post .................. 2
--   §6 post_comments (0018, условно): политики + рел. RLS ........ 2
--   §7 RPC-гранты (0018, условно): EXECUTE для authenticated ..... 3
--                                                              ИТОГО  22
-- ─────────────────────────────────────────────────────────────────────────────
select plan(22);

-- =============================================================================
-- §1. public.listings — CHECK на kind и status (0017: CK_listings_kind,
--     CK_listings_status). Корректные вставки идут на реального seed-бизнеса.
-- =============================================================================
do $$
declare
  v_b   uuid;
  v_cnt int;
begin
  select id into v_b from public.businesses where is_seed order by id limit 1;
  if v_b is null then
    -- Нет ни одного seed-бизнеса (не залиты seed-данные) — пропускаем 4 проверки.
    perform pass('SKIP: нет seed-бизнеса (businesses.is_seed) — listings kind-good пропущен');
    perform pass('SKIP: нет seed-бизнеса — listings status-good пропущен');
    perform pass('SKIP: нет seed-бизнеса — listings bad-kind пропущен');
    perform pass('SKIP: нет seed-бизнеса — listings bad-status пропущен');
    return;
  end if;

  -- 1) корректные kind (+ цена договорная NULL допустима)
  insert into public.listings (business_id, kind, title, price, status)
  values (v_b, 'sell',    'R1 ТЕСТ: продажа станка',   150000, 'published'),
         (v_b, 'buy',     'R1 ТЕСТ: покупка сырья',        null, 'draft'),
         (v_b, 'service', 'R1 ТЕСТ: бухгалтерские услуги', 99000, 'closed');
  select count(*) into v_cnt
    from public.listings
   where business_id = v_b
     and title like 'R1 ТЕСТ:%'
     and (kind, status) in (('sell','published'), ('buy','draft'), ('service','closed'));
  perform ok(v_cnt = 3,
             'listings: корректные комбинации kind/status приняты (sell|buy|service × published|draft|closed)');

  -- 2) корректный статус по умолчанию: без поля status обязан встать 'draft'
  insert into public.listings (business_id, kind, title)
  values (v_b, 'service', 'R1 ТЕСТ: статус по умолчанию');
  perform ok(
    exists (select 1 from public.listings
             where business_id = v_b
               and title = 'R1 ТЕСТ: статус по умолчанию'
               and status = 'draft'),
    'listings: status по умолчанию = draft (DEFAULT ''draft'' работает)');

  -- 3) битный kind обязан утонуть в CK_listings_kind
  begin
    insert into public.listings (business_id, kind, title, status)
    values (v_b, 'exchange', 'R1 ТЕСТ: битный kind', 'draft');
    perform ok(false, 'listings: битный kind=''exchange'' должен отвергаться (CK_listings_kind)');
  exception when check_violation then
    perform ok(true, 'listings: битный kind=''exchange'' отвергнут (CK_listings_kind)');
  when others then
    perform ok(false, 'listings: битный kind дал не CHECK-violation: ' || sqlerrm);
  end;

  -- 4) битный status обязан утонуть в CK_listings_status
  begin
    insert into public.listings (business_id, kind, title, status)
    values (v_b, 'sell', 'R1 ТЕСТ: битный status', 'archived');
    perform ok(false, 'listings: битный status=''archived'' должен отвергаться (CK_listings_status)');
  exception when check_violation then
    perform ok(true, 'listings: битный status=''archived'' отвергнут (CK_listings_status)');
  when others then
    perform ok(false, 'listings: битный status дал не CHECK-violation: ' || sqlerrm);
  end;
end $$;

-- =============================================================================
-- §2. public.listing_offers — частичный уникальный индекс
--     listing_offers_accepted_ux ON (listing_id) WHERE status='accepted':
--     ровно один принятый отклик на объявление. Листинг создаём свой (свежий),
--     чтобы seed-данные не могли исказить результат.
-- =============================================================================
do $$
declare
  v_b  uuid;
  v_l  uuid;
  v_u1 uuid;
  v_u2 uuid;
begin
  select id into v_b from public.businesses where is_seed order by id limit 1;
  if v_b is null then
    perform pass('SKIP: нет seed-бизнеса — listing_offers accepted-#1 пропущен');
    perform pass('SKIP: нет seed-бизнеса — listing_offers переход в accepted пропущен');
    perform pass('SKIP: нет seed-бизнеса — listing_offers второй accepted пропущен');
    perform pass('SKIP: нет seed-бизнеса — listing_offers declined-второго пропущен');
    return;
  end if;

  insert into public.listings (business_id, kind, title, status)
  values (v_b, 'sell', 'R1 ТЕСТ: листинг под оферты', 'published')
  returning id into v_l;

  select id into v_u1 from public.users where is_seed order by id limit 1;
  select id into v_u2 from public.users where is_seed and id is distinct from v_u1
    order by id limit 1;
  if v_u1 is null or v_u2 is null then
    -- нужен второй независимый покупатель, иначе уникальность accepted не проверить
    perform pass('SKIP: меньше двух seed-пользователей — listing_offers accepted-#1 пропущен');
    perform pass('SKIP: меньше двух seed-пользователей — listing_offers accepted-переход пропущен');
    perform pass('SKIP: меньше двух seed-пользователей — listing_offers второй accepted пропущен');
    perform pass('SKIP: меньше двух seed-пользователей — listing_offers declined-второго пропущен');
    return;
  end if;

  -- 1) первая оферта в статусе pending проходит (CHECK суммы 10000..1000000)
  insert into public.listing_offers (listing_id, bidder_user_id, amount_offered, message, status)
  values (v_l, v_u1, 120000, 'R1 ТЕСТ: оферта покупателя №1', 'pending');
  perform ok(exists (select 1 from public.listing_offers
                      where listing_id = v_l and bidder_user_id = v_u1 and status = 'pending'),
             'listing_offers: первый pending-отклик вставлен');

  -- 2) перевод первого отклика в accepted проходит
  update public.listing_offers set status = 'accepted'
   where listing_id = v_l and bidder_user_id = v_u1;
  perform ok(exists (select 1 from public.listing_offers
                      where listing_id = v_l and bidder_user_id = v_u1 and status = 'accepted'),
             'listing_offers: перевод отклика в accepted выполнен');

  -- 3) второй accepted на ТОТ ЖЕ листинг обязан упасть на listing_offers_accepted_ux
  begin
    insert into public.listing_offers (listing_id, bidder_user_id, amount_offered, message, status)
    values (v_l, v_u2, 130000, 'R1 ТЕСТ: вторая accepted-оферта', 'accepted');
    perform ok(false,
      'listing_offers: второй accepted того же листинга обязан падать (listing_offers_accepted_ux)');
  exception when unique_violation then
    perform ok(true,
      'listing_offers: второй accepted того же листинга отвергнут (listing_offers_accepted_ux)');
  when others then
    perform ok(false, 'listing_offers: второй accepted дал не unique-violation: ' || sqlerrm);
  end;

  -- 4) частичность индекса: declined/accepted разных пользователей сосуществуют
  begin
    insert into public.listing_offers (listing_id, bidder_user_id, amount_offered, message, status)
    values (v_l, v_u2, 110000, 'R1 ТЕСТ: отклонённая оферта №2', 'declined');
    perform ok(true,
      'listing_offers: declined второго пользователя принят рядом с accepted (индекс частичный)');
  exception when others then
    perform ok(false, 'listing_offers: declined не должен нарушать уникальность: ' || sqlerrm);
  end;
end $$;

-- =============================================================================
-- §3. public.loan_applications — регулярка кода CK_loan_applications_code
--     '^AN-[0-9]{4}-[0-9]{3,6}$' (good/bad). Заёмщик — реальный seed-пользователь.
-- =============================================================================
do $$
declare
  v_u   uuid;
  v_cnt int;
begin
  select id into v_u from public.users where is_seed order by id limit 1;
  if v_u is null then
    perform pass('SKIP: нет seed-пользователя — loan_applications code-good пропущен');
    perform pass('SKIP: нет seed-пользователя — loan_applications code-bad(year) пропущен');
    perform pass('SKIP: нет seed-пользователя — loan_applications code-bad(prefix) пропущен');
    perform pass('SKIP: нет seed-пользователя — loan_applications code-bad(digits) пропущен');
    return;
  end if;

  -- 1) корректные коды: 3 цифры и 6 цифр в хвосте
  insert into public.loan_applications (code, borrower_user_id, amount, term_days, rate_pct, purpose)
  values ('AN-2099-777',    v_u, 250000, 180, 12.50, 'R1 ТЕСТ: оборотка'),
         ('AN-2099-900001', v_u, 900000, 730,  8.00, 'R1 ТЕСТ: оборудование');
  select count(*) into v_cnt
    from public.loan_applications
   where borrower_user_id = v_u and code in ('AN-2099-777', 'AN-2099-900001');
  perform ok(v_cnt = 2, 'loan_applications: корректные коды AN-ГГГГ-NNN / AN-ГГГГ-NNNNNN приняты');

  -- 2) год из двух цифр
  begin
    insert into public.loan_applications (code, borrower_user_id, amount, term_days, rate_pct)
    values ('AN-26-001', v_u, 100000, 90, 10.00);
    perform ok(false, 'loan_applications: код ''AN-26-001'' должен отвергаться (CK_loan_applications_code)');
  exception when check_violation then
    perform ok(true, 'loan_applications: код ''AN-26-001'' (год из 2 цифр) отвергнут');
  when others then
    perform ok(false, 'loan_applications: код AN-26-001 дал не CHECK-violation: ' || sqlerrm);
  end;

  -- 3) неверный префикс
  begin
    insert into public.loan_applications (code, borrower_user_id, amount, term_days, rate_pct)
    values ('XM-2099-001', v_u, 100000, 90, 10.00);
    perform ok(false, 'loan_applications: код ''XM-2099-001'' должен отвергаться (префикс не AN)');
  exception when check_violation then
    perform ok(true, 'loan_applications: код ''XM-2099-001'' (битный префикс) отвергнут');
  when others then
    perform ok(false, 'loan_applications: код XM-2099-001 дал не CHECK-violation: ' || sqlerrm);
  end;

  -- 4) хвост из 7 цифр (> {3,6})
  begin
    insert into public.loan_applications (code, borrower_user_id, amount, term_days, rate_pct)
    values ('AN-2099-0012345', v_u, 100000, 90, 10.00);
    perform ok(false, 'loan_applications: код ''AN-2099-0012345'' должен отвергаться (7 цифр в хвосте)');
  exception when check_violation then
    perform ok(true, 'loan_applications: код ''AN-2099-0012345'' (хвост вне {3,6}) отвергнут');
  when others then
    perform ok(false, 'loan_applications: код AN-2099-0012345 дал не CHECK-violation: ' || sqlerrm);
  end;
end $$;

-- =============================================================================
-- §4. public.kb_articles — тело статьи всегда jsonb-МАССИВ блоков
--     (CK_kb_articles_body: jsonb_typeof(body) = 'array'). Секция — реальная seed.
-- =============================================================================
do $$
declare
  v_s uuid;
begin
  select id into v_s from public.knowledge_sections where is_seed order by sort_order, id limit 1;
  if v_s is null then
    perform pass('SKIP: нет seed-секции (knowledge_sections.is_seed) — kb_articles body-array пропущен');
    perform pass('SKIP: нет seed-секции — kb_articles body-object пропущен');
    perform pass('SKIP: нет seed-секции — kb_articles body-scalar пропущен');
    return;
  end if;

  -- 1) массив блоков принимается
  insert into public.kb_articles (section_id, title, body, read_minutes)
  values (v_s, 'R1 ТЕСТ: статья с блоками',
          '[{"type":"h2","text":"Заголовок"},{"type":"p","text":"Абзац"}]'::jsonb, 7);
  perform ok(exists (select 1 from public.kb_articles
                      where section_id = v_s
                        and title = 'R1 ТЕСТ: статья с блоками'
                        and jsonb_typeof(body) = 'array'),
             'kb_articles: body=jsonb-массив блоков принят (CK_kb_articles_body)');

  -- 2) jsonb-ОБЪЕКТ обязан отвергаться
  begin
    insert into public.kb_articles (section_id, title, body)
    values (v_s, 'R1 ТЕСТ: тело-объект', '{"type":"p","text":"не массив"}'::jsonb);
    perform ok(false, 'kb_articles: body=jsonb-объект должен отвергаться (ожидается array)');
  exception when check_violation then
    perform ok(true, 'kb_articles: body=jsonb-объект отвергнут (jsonb_typeof = array)');
  when others then
    perform ok(false, 'kb_articles: body-объект дал не CHECK-violation: ' || sqlerrm);
  end;

  -- 3) скалярная строка тоже обязана отвергаться
  begin
    insert into public.kb_articles (section_id, title, body)
    values (v_s, 'R1 ТЕСТ: тело-строка', '"просто текст"'::jsonb);
    perform ok(false, 'kb_articles: body=скалярная строка должен отвергаться (ожидается array)');
  exception when check_violation then
    perform ok(true, 'kb_articles: body=скалярная строка отвергнут (jsonb_typeof = array)');
  when others then
    perform ok(false, 'kb_articles: body-строка дал не CHECK-violation: ' || sqlerrm);
  end;
end $$;

-- =============================================================================
-- §5. public.saved_posts — UNIQUE (user_id, post_id): повтор пары падает.
--     Пару берём из реальных seed-сущностей и заведомо свободную, чтобы
--     предсуществующая seed-закладка не дала ложного падения.
-- =============================================================================
do $$
declare
  v_u uuid;
  v_p uuid;
begin
  select u.id, p.id into v_u, v_p
    from (select id from public.users       where is_seed order by id limit 20) u
   cross join (select id from public.blog_posts where is_seed order by id limit 20) p
   where not exists (select 1 from public.saved_posts sp
                      where sp.user_id = u.id and sp.post_id = p.id)
   limit 1;
  if v_u is null or v_p is null then
    perform pass('SKIP: нет свободной seed-пары user+post — saved_posts first-insert пропущен');
    perform pass('SKIP: нет свободной seed-пары user+post — saved_posts duplicate пропущен');
    return;
  end if;

  -- 1) первая закладка проходит
  insert into public.saved_posts (user_id, post_id) values (v_u, v_p);
  perform ok(exists (select 1 from public.saved_posts
                      where user_id = v_u and post_id = v_p),
             'saved_posts: первая закладка пары (user, post) вставлена');

  -- 2) повтор той же пары обязан упасть на saved_posts_pair_ux
  begin
    insert into public.saved_posts (user_id, post_id) values (v_u, v_p);
    perform ok(false, 'saved_posts: повтор пары (user, post) обязан падать (saved_posts_pair_ux)');
  exception when unique_violation then
    perform ok(true, 'saved_posts: повтор пары (user, post) отвергнут (saved_posts_pair_ux)');
  when others then
    perform ok(false, 'saved_posts: дубль пары дал не unique-violation: ' || sqlerrm);
  end;
end $$;

-- =============================================================================
-- §6. Условно (0018 пишется параллельно): public.post_comments — наличие RLS.
--     Проверяем каталоги, а не данные: политики (pg_policies) и сам флаг
--     relrowsecurity. Если таблицы ещё нет — два SKIP вместо падений.
-- =============================================================================
do $$
declare
  v_pol int;
  v_rls boolean;
begin
  if to_regclass('public.post_comments') is null then
    perform pass('SKIP: post_comments ещё не создана (миграция 0018 в работе) — политики RLS не проверены');
    perform pass('SKIP: post_comments ещё не создана (миграция 0018 в работе) — relrowsecurity не проверен');
    return;
  end if;

  select count(*) into v_pol
    from pg_policies
   where schemaname = 'public' and tablename = 'post_comments';
  perform ok(v_pol >= 1,
             'post_comments: политики RLS объявлены (найдено политик: ' || v_pol || ')');

  select c.relrowsecurity into v_rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'post_comments';
  perform ok(coalesce(v_rls, false),
             'post_comments: на таблице включён RLS (pg_class.relrowsecurity = true)');
end $$;

-- =============================================================================
-- §7. Условно (0018): GRANT EXECUTE на серверные RPC event_rsvp,
--     post_comment_add, listing_offer_decide — читаем pg_proc.proacl.
--     Перегруженные версии не важны: проверяем ВСЕ найденные сигнатуры.
--     proacl IS NULL означает диволные права (EXECUTE есть у PUBLIC) — считается
--     пройденным, но в описании проверки это помечено, чтобы не потерять сигнал
--     «явного GRANT нет». Роли Supabase (authenticated) может не быть в чистом
--     PG — тогда разбираем текст proacl регуляркой.
-- =============================================================================
do $$
declare
  r            record;
  v_cnt        int;
  v_all_named  boolean;   -- явный GRANT EXECUTE на authenticated у всех перегрузок
  v_any_null   boolean;   -- хоть у одной перегрузки proacl NULL (права по умолчанию)
  v_role_exists boolean;
begin
  select exists (select 1 from pg_roles where rolname = 'authenticated') into v_role_exists;

  for r in select fn from unnest(array['event_rsvp','post_comment_add','listing_offer_decide'])
                  as t(fn)
  loop
    select count(*) into v_cnt
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = r.fn;

    if v_cnt = 0 then
      perform pass('SKIP: RPC public.' || r.fn || ' ещё не существует (миграция 0018 в работе) — GRANT не проверен');
    else
      if v_role_exists then
        select bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE')),
               bool_and(p.proacl is null)
          into v_all_named, v_any_null
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = r.fn;
      else
        -- роль authenticated отсутствует (чистый PG без Supabase-ролей): читаем
        -- текстовое представление ACL; EXECUTE кодируется буквой X, например
        -- «authenticated=UX/authenticated» или «=UX» (грант на PUBLIC).
        select bool_and(
                 p.proacl is null
                 or array_to_string(p.proacl::text[], ' ') ~ '(^| )authenticated=[A-Za-z*]*X'
                 or array_to_string(p.proacl::text[], ' ') ~ '(^| )=[A-Za-z*]*X'
               ),
               bool_and(p.proacl is null)
          into v_all_named, v_any_null
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = r.fn;
      end if;

      if coalesce(v_any_null, false) then
        -- сначала проверяем NULL: при пустом ACL has_function_privilege тоже true,
        -- иначе дефолтные права ошибочно выглядели бы как «явный GRANT»
        perform ok(true, 'RPC public.' || r.fn
                          || ': EXECUTE доступен по умолчанию (proacl NULL, явного GRANT нет — проверить стиль 0017)');
      elsif coalesce(v_all_named, false) then
        perform ok(true, 'RPC public.' || r.fn
                          || ': EXECUTE для authenticated выдан явно (' || v_cnt || ' сигнатур)');
      else
        perform ok(false, 'RPC public.' || r.fn
                           || ': EXECUTE для authenticated НЕ выдан (proacl: '
                           || coalesce((select string_agg(a, ', ')
                                         from pg_proc p2
                                         join pg_namespace n2 on n2.oid = p2.pronamespace
                                         cross join lateral unnest(p2.proacl::text[]) as a
                                        where n2.nspname = 'public' and p2.proname = r.fn),
                                       'NULL/пусто') || ')');
      end if;
    end if;
  end loop;
end $$;

-- =============================================================================
-- Итог: сверяем фактическое число выполненных проверок с планом и завершаем.
-- rollback откатывает все тестовые вставки — набор идемпотентен.
-- =============================================================================
select * from check(22);
select * from finish();

rollback;
