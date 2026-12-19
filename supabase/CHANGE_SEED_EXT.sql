-- ============================================================
-- CHANGE_SEED_EXT.sql
-- Идемпотентное наполнение таблиц миграции 0017 (R1 ext-мок) демо-данными
-- ПОВЕРХ уже загруженного base-сида (scripts/seed/seed_demo.sql).
--
-- Таблицы: listings, listing_offers, loan_applications, kb_articles,
--          kb_files, saved_posts.
--
-- Правила (паттерн проекта, см. CHANGE_FIX_ASSERTS.sql):
--   * один BEGIN/COMMIT; в начале транзакции set_config('app.server_write','on',true)
--     — серверная запись проходит охранные триггеры/политики;
--   * НИКАКИХ хардкод-uuid: uuid родителей берутся только ПОДЗАПРОСАМИ
--     SELECT id FROM users|businesses|blog_posts|knowledge_sections
--     WHERE is_seed ORDER BY created_at [OFFSET k] LIMIT 1;
--     для listing_id/article_id — тот же паттерн по собственным seeded-строкам
--     этой таблицы (listings/kb_articles где is_seed);
--   * идемпотентность: WHERE NOT EXISTS по естественному ключу строки;
--   * все значения удовлетворяют CHECK-ограничениям миграции 0017
--     (диапазоны цен/сумм/сроков, regex кода заявки, jsonb-array у тела статьи);
--   * запускать ЦЕЛИКОМ в Supabase SQL Editor после 0017 и base-сида.
--
-- Ожидаемые счётчики после первого прогона (и стабильно при повторных):
--   listings            = 12  (kind: 5 sell / 3 buy / 4 service; status: 8 published / 2 draft / 2 closed)
--   listing_offers      = 8   (accepted 3, pending 3, declined 2; не более одного accepted на листинг)
--   loan_applications   = 5   (коды AN-2026-201..AN-2026-205; один draft)
--   kb_articles         = 20  (из них is_premium = 10)
--   kb_files            = 6
--   saved_posts         = 30  (уникальные пары user_id+post_id)
-- Проверка результата — ASSERTS_V3.sql (E01..E06).
-- ============================================================
BEGIN;
SELECT set_config('app.server_write', 'on', true);

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) listings — 12 объявлений. Родитель: businesses(is_seed), OFFSET 0..11.
--    Цена в витринном коридоре 50 000 .. 5 000 000 ₽ (CHECK 0017: 1 000..100 000 000).
--    Естественный ключ идемпотентности: (is_seed, title).
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO public.listings (business_id, kind, title, description, price, status, is_seed)
SELECT v.business_id, v.kind, v.title, v.description, v.price, v.status, true
  FROM (VALUES
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 0  LIMIT 1),
     'sell',    'Обрабатывающий центр с ЧПУ Haas, 2019 года выпуска',
     'Продаю станок в рабочем состоянии, полная документация, пусконаладка и обучение оператора входят в цену.',
     2400000, 'published'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 1  LIMIT 1),
     'sell',    'Партия керамической плитки 1200 кв. м, складской остаток',
     'Остаток коллекции одного артикула, все партии одного тона, отгрузка со склада самовывозом или транспортом покупателя.',
     350000,  'published'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 2  LIMIT 1),
     'sell',    'Кофейня под ключ: оборудование, поставщики, база гостей',
     'Работающая точка 42 кв. м: оборудование по акту, действующие контракты с поставщиками, программа лояльности на 3800 карт.',
     1200000, 'published'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 3  LIMIT 1),
     'sell',    'Нежилое помещение 86 кв. м на первой линии у метро',
     'Отдельный вход, витрины, согласованная вывеска, электроэнергия 30 кВт. Продажа от собственника, без комиссии.',
     5000000, 'draft'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 4  LIMIT 1),
     'buy',     'Куплю линию гранулирования или зернодробилку производительностью от 500 кг в час',
     'Рассматриваю б/у установки с состоянием от удовлетворительного, рассматриваю лизинг и обмен с доплатой.',
     480000,  'published'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 5  LIMIT 1),
     'buy',     'Закупаю металлолом чёрных и цветных металлов, объём от 20 тонн в месяц',
     'Нужен стабильный поставщик с возможностью самовывоза, оплата по факту взвешивания, договор и ЭДО обязательны.',
     900000,  'published'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 6  LIMIT 1),
     'buy',     'Ищу поставщика гофроупаковки, тираж 30000 коробов в месяц',
     'Требуются клапанные короба двух размеров с флексопечатью в два цвета, отгрузка двумя партиями в месяц.',
     240000,  'closed'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 7  LIMIT 1),
     'service', 'Бухгалтерское сопровождение ООО на УСН, один месяц',
     'Ведение учёта целиком: первичка, банк, кадровые документы, отчётность в ФНС и СФР, сверки и ответы на требования.',
     50000,   'published'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 8  LIMIT 1),
     'service', 'Настройка эквайринга и онлайн-кассы под ключ',
     'Подбор тарифа банка, регистрация ФН, интеграция кассы с учётной системой, обучение смены, сдача регламента.',
     78000,   'published'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 9  LIMIT 1),
     'service', 'Аудит отдела продаж: скрипты, воронка в CRM, обучение менеджеров',
     'Две недели работы: разбор звонков, карта путей клиента, правка скриптов, настройка дисциплины CRM, итоговое обучение.',
     150000,  'draft'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 10 LIMIT 1),
     'sell',    'Складские фронтальные стеллажи, 40 секций, самовывоз',
     'Разборка прошлой сборки, шаг балок регулируется, полимерное покрытие без сквозной коррозии, есть паспорта нагрузок.',
     120000,  'closed'),
    ((SELECT id FROM public.businesses WHERE is_seed ORDER BY created_at, id OFFSET 11 LIMIT 1),
     'service', 'Разработка интернет-магазина на 1С-Битрикс с оплатой и доставкой',
     'Каталог до 3000 позиций, личный кабинет, интеграция со складом и службами доставки, передача исходников и поддержка.',
     690000,  'published')
  ) AS v(business_id, kind, title, description, price, status)
 WHERE NOT EXISTS (SELECT 1 FROM public.listings x
                    WHERE x.is_seed AND x.title = v.title);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) listing_offers — 8 оферт. Родители: listings(is_seed) + users(is_seed).
--    ВАЖНО: CK_listing_offers_amount_offered ограничивает сумму коридором
--    10 000..1 000 000 ₽ — поэтому для дорогих объявлений оферта формулируется
--    как аванс/первый платёж, а не как полная цена объявления.
--    На один листинг приходится НЕ БОЛЕЕ ОДНОГО accepted (частичный уникальный
--    индекс listing_offers_accepted_ux): три accepted стоят на разных листингах
--    (OFFSET 1, 5, 7). Статусы: accepted 3, pending 3, declined 2.
--    decided_at заполняется только для решённых оферт (pending остаётся NULL).
--    Естественный ключ идемпотентности: (is_seed, listing_id, bidder_user_id).
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO public.listing_offers (listing_id, bidder_user_id, amount_offered, message,
                                   status, decided_at, is_seed)
SELECT v.listing_id, v.bidder_user_id, v.amount_offered, v.message, v.status,
       CASE WHEN v.status = 'pending' THEN NULL
            ELSE now() - interval '2 days' END,
       true
  FROM (VALUES
    -- листинг OFFSET 1 — партия плитки, 350 000 ₽: два отклика, один accepted
    ((SELECT id FROM public.listings WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 0 LIMIT 1),
     330000, 'Забираю всю партию целиком, самовывоз своим транспортом в течение трёх рабочих дней.',
     'accepted'),
    ((SELECT id FROM public.listings WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     300000, 'Интересует часть партии, нужна скидка за объём и отсрочка вывоза на две недели.',
     'declined'),
    -- листинг OFFSET 4 — покупка линии гранулирования: оферта поставщика
    ((SELECT id FROM public.listings WHERE is_seed ORDER BY created_at, id OFFSET 4 LIMIT 1),
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 2 LIMIT 1),
     450000, 'Готов поставить б/у линию 600 кг в час с монтажом, возможен выкуп после месяца эксплуатации.',
     'pending'),
    -- листинг OFFSET 5 — закупка металлолома: два отклика, один accepted
    ((SELECT id FROM public.listings WHERE is_seed ORDER BY created_at, id OFFSET 5 LIMIT 1),
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 3 LIMIT 1),
     870000, 'Работаем по договору с постоплатой десять дней, есть собственный транспорт и весовая.',
     'accepted'),
    ((SELECT id FROM public.listings WHERE is_seed ORDER BY created_at, id OFFSET 5 LIMIT 1),
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 4 LIMIT 1),
     900000, 'Объём до двадцати пяти тонн в месяц, готов привозить двумя машинами по графику.',
     'pending'),
    -- листинг OFFSET 7 — бухгалтерское сопровождение, 50 000 ₽/мес
    ((SELECT id FROM public.listings WHERE is_seed ORDER BY created_at, id OFFSET 7 LIMIT 1),
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 5 LIMIT 1),
     48000,  'Нужно сопровождение двух юрлиц на УСН, прошу закрепить ведущего бухгалтера договором.',
     'accepted'),
    -- листинг OFFSET 8 — настройка эквайринга и кассы, 78 000 ₽
    ((SELECT id FROM public.listings WHERE is_seed ORDER BY created_at, id OFFSET 8 LIMIT 1),
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 6 LIMIT 1),
     95000,  'Нужны три кассы и интеграция с 1С, готов оплатить работу по этапам.',
     'declined'),
    -- листинг OFFSET 11 — разработка интернет-магазина, 690 000 ₽: авансовый отклик
    ((SELECT id FROM public.listings WHERE is_seed ORDER BY created_at, id OFFSET 11 LIMIT 1),
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 7 LIMIT 1),
     650000, 'Первый платёж по этапу прототипа, остальное по факту приёмки каталога и оплаты.',
     'pending')
  ) AS v(listing_id, bidder_user_id, amount_offered, message, status)
 WHERE NOT EXISTS (SELECT 1 FROM public.listing_offers x
                    WHERE x.is_seed AND x.listing_id = v.listing_id
                      AND x.bidder_user_id = v.bidder_user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) loan_applications — 5 заявок, коды по CK_loan_applications_code
--    (^AN-[0-9]{4}-[0-9]{3,6}$), разные статусы, ровно одна в draft.
--    amount 10 000..1 000 000, term_days 1..730, rate_pct 1..50 — все в CHECK.
--    Естественный ключ идемпотентности: код заявки (UNIQUE).
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO public.loan_applications (code, borrower_user_id, amount, term_days, rate_pct,
                                      purpose, status, is_seed)
SELECT v.code, v.borrower_user_id, v.amount, v.term_days, v.rate_pct, v.purpose, v.status, true
  FROM (VALUES
    ('AN-2026-201',
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 0 LIMIT 1),
     150000, 90,  12.50,
     'Закупка расходников перед сезоном: плёнка, удобрения, тара.',
     'draft'),
    ('AN-2026-202',
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     300000, 180, 14.00,
     'Ремонт холодильной камеры и замена компрессорного блока на складе.',
     'submitted'),
    ('AN-2026-203',
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 2 LIMIT 1),
     500000, 365, 9.90,
     'Партионная закупка упаковки под растущий объём маркетплейс-отгрузок.',
     'review'),
    ('AN-2026-204',
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 3 LIMIT 1),
     750000, 270, 11.00,
     'Поэтапная оплата разработки модуля интеграции склада и сайта.',
     'approved'),
    ('AN-2026-205',
     (SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 4 LIMIT 1),
     900000, 120, 18.00,
     'Пополнение оборотных средств под крупный контракт с отсрочкой платежа.',
     'rejected')
  ) AS v(code, borrower_user_id, amount, term_days, rate_pct, purpose, status)
 WHERE NOT EXISTS (SELECT 1 FROM public.loan_applications x
                    WHERE x.code = v.code);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) kb_articles — 20 статей по шести seeded-секциям knowledge_sections
--    (OFFSET 0..5), premium = 10 из 20. body — jsonb-МАССИВ блоков type=text
--    (CK_kb_articles_body требует jsonb_typeof = array).
--    Естественный ключ идемпотентности: (is_seed, title).
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO public.kb_articles (section_id, title, excerpt, body, is_premium, views,
                                read_minutes, tags, is_seed)
SELECT v.section_id, v.title, v.excerpt, v.body, v.is_premium, v.views,
       v.read_minutes, v.tags::varchar(30)[] AS tags, true
  FROM (VALUES
    -- секция 0: Финансы и учёт (4 статьи, premium 2)
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 0 LIMIT 1),
     'Платёжный календарь на четыре недели: как вести и не сорвать платежи',
     'Горизонт четыре недели, колонки обязательств, правило приоритета платежей и разбор кассовых разрывов.',
     '[{"type":"text","text":"Платёжный календарь — это таблица обязательств по дням, а не отчёт о прошлом. Начните с остатка на счетах и списка всех обязательных платежей на четыре недели вперёд."},{"type":"text","text":"Каждый день сравнивайте плановый остаток с минимальным порогом. Если остаток уходит в минус, сдвигайте необязательные платежи, ищите поступления или сокращайте партию закупки."},{"type":"text","text":"Раз в неделю фиксируйте причину расхождения плана и факта: без этого календарь превращается в формальность."}]'::jsonb,
     true, 412, 12, ARRAY['финансы','ликвидность']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 0 LIMIT 1),
     'Кассовый разрыв: три признака и что делать за неделю',
     'Признаки надвигающегося разрыва и короткий набор действий: переговоры с поставщиком, дебиторка, график.',
     '[{"type":"text","text":"Признак первый: поставщики начинают требовать предоплату. Признак второй: вы платите из выручки текущего дня. Признак третий: налоги откладываете на неопределённый срок."},{"type":"text","text":"Что делать за неделю: собрать дебиторку звонком и графиком частичных оплат, договориться с двумя крупнейшими поставщиками о переносе, заморозить закупки вне критического списка."},{"type":"text","text":"Разовые действия лечат симптом. Системное решение — горизонт планирования и неснижаемый резерв на две недели расходов."}]'::jsonb,
     true, 388, 9, ARRAY['финансы','разрыв']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 0 LIMIT 1),
     'Управленческий учёт с нуля: какие отчёты действительно нужны',
     'Минимальный комплект из трёх отчётов, кто их ведёт и как проверить корректность цифр.',
     '[{"type":"text","text":"Минимум — три формы: отчёт о прибылях и убытках по месяцам, движение денежных средств, управленческий баланс. Всё остальное строится поверх них."},{"type":"text","text":"Правило проверки простое: прибыль по отчёту и деньги на счетах не обязаны совпадать, но расхождение обязано объясняться конкретной строкой баланса."},{"type":"text","text":"Если цифры меняются задним числом чаще раза в месяц, проблема не в учёте, а в отсутствии регламента закрытия периода."}]'::jsonb,
     false, 205, 14, ARRAY['учёт','отчётность']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 0 LIMIT 1),
     'Точка безубыточности для двух продуктов: пошаговый расчёт',
     'Как разложить постоянные расходы между продуктами и не получить ложную картину по маржинальности.',
     '[{"type":"text","text":"Сначала считаете вклад каждого продукта: выручка минус прямые переменные расходы. Постоянные расходы распределяете позже и только по понятной базе."},{"type":"text","text":"База распределения должна быть измеримой: площадь, машино-часы, количество заказов. Распределение «поровну» искажает результат сильнее всего."},{"type":"text","text":"Точка безубыточности считается по вкладу: постоянные расходы делите на среднюю долю вклада в выручке."}]'::jsonb,
     false, 156, 11, ARRAY['финансы','маржа'])
  ) AS v(section_id, title, excerpt, body, is_premium, views, read_minutes, tags)
 WHERE NOT EXISTS (SELECT 1 FROM public.kb_articles x
                    WHERE x.is_seed AND x.title = v.title);

INSERT INTO public.kb_articles (section_id, title, excerpt, body, is_premium, views,
                                read_minutes, tags, is_seed)
SELECT v.section_id, v.title, v.excerpt, v.body, v.is_premium, v.views,
       v.read_minutes, v.tags::varchar(30)[] AS tags, true
  FROM (VALUES
    -- секция 1: Продажи и маркетинг (4 статьи, premium 2)
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     'Декомпозиция воронки: от звонка до оплаты по числам',
     'Считаем конверсии каждого шага, находим узкое место и ставим цель в деньгах, а не в процентах.',
     '[{"type":"text","text":"Разложите путь клиента на шаги, которые можно посчитать: обращение, квалифицированный лид, встреча или КП, счёт, оплата. Промежуточные состояния без числа людей в воронке не считаются."},{"type":"text","text":"Для каждого шага считайте конверсию за один и тот же период и смотрите её в динамике восьми недель, иначе будете реагировать на шум."},{"type":"text","text":"Узкое место — шаг с наибольшим денежным потерям, а не с наименьшим процентом: считайте недополученную выручку по каждому шагу."}]'::jsonb,
     true, 640, 13, ARRAY['продажи','воронка']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     'Скрипт первичного звонка: структура и типовые ошибки',
     'Пять блоков разговора, формулировки уточняющих вопросов и что убирать из готового текста.',
     '[{"type":"text","text":"Рабочая структура: представились и назвали причину звонка, задали два уточняющих вопроса, предложили следующий шаг с датой, зафиксировали договорённость письменно."},{"type":"text","text":"Типовая ошибка — монолог о компании до того, как выяснена задача клиента. Вторая — вопрос о бюджете первым же вопросом."},{"type":"text","text":"Скрипт живёт, пока его правят по записям звонков. Раз в две недели добавляйте формулировки, которые реально сработали у менеджеров."}]'::jsonb,
     false, 297, 8, ARRAY['продажи','скрипты']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     'Сквозная аналитика без BI-отдела: минимальный набор метрик',
     'Связка «расход канала — лид — сделка — выручка», источники данных и частота снятия срезов.',
     '[{"type":"text","text":"Нужны пять колонок на каждый канал: потрачено, обращений, квалифицированных лидов, оплаченных сделок, выручка. Всё остальное производные."},{"type":"text","text":"Главная техническая задача — идентификатор обращения, который проходит от рекламного клика до карточки сделки. Без него аналитика остаётся набором отдельных отчётов."},{"type":"text","text":"Срез снимайте еженедельно, выводы о канале делайте не раньше чем по двум полным периодам цикла сделки."}]'::jsonb,
     false, 233, 15, ARRAY['маркетинг','аналитика']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     'CAC и LTV при повторяющемся чеке: как считать корректно',
     'Почему средний чек обмана, как считать удержание по когортам и где граница окупаемости.',
     '[{"type":"text","text":"CAC считайте по когорте покупателей месяца, а не по всем обращениям: стоимость привлечения измеряется на тех, кто реально купил."},{"type":"text","text":"LTV считайте когортами: суммарная валовая прибыль клиентов месяца N по месяцам наблюдения. Средний чек на весь период маскирует отток."},{"type":"text","text":"Практический ориентир: окупаемость CAC до третьего повторного заказа, иначе рост финансируется из кассового разрыва."}]'::jsonb,
     true, 512, 16, ARRAY['маркетинг','юнит-экономика'])
  ) AS v(section_id, title, excerpt, body, is_premium, views, read_minutes, tags)
 WHERE NOT EXISTS (SELECT 1 FROM public.kb_articles x
                    WHERE x.is_seed AND x.title = v.title);

INSERT INTO public.kb_articles (section_id, title, excerpt, body, is_premium, views,
                                read_minutes, tags, is_seed)
SELECT v.section_id, v.title, v.excerpt, v.body, v.is_premium, v.views,
       v.read_minutes, v.tags::varchar(30)[] AS tags, true
  FROM (VALUES
    -- секция 2: Команда и найм (3 статьи, premium 1)
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 2 LIMIT 1),
     'Собеседование по компетенциям: восемь вопросов для руководителя продаж',
     'Вопросы с обязательным запросом чисел и признаков, по которым видно реальный опыт.',
     '[{"type":"text","text":"Каждый вопрос строится на конкретном случае: ситуация, действия, результат в цифрах. Нет цифр в ответе — кейс не подтверждён."},{"type":"text","text":"Обязательно спросите про провал: как узнали, что план не выполняется, и что изменили в первые две недели."},{"type":"text","text":"Отдельно проверьте управленческие привычки: как ставит задачи, как снимает отчётность, как расставался со слабыми сотрудниками."}]'::jsonb,
     false, 188, 10, ARRAY['найм','оценка']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 2 LIMIT 1),
     'Испытательный срок: измеримые цели на три месяца',
     'Формулировка целей по месяцам, контрольные точки и как фиксировать итог без споров.',
     '[{"type":"text","text":"Месяц первый — погружение с проверяемым результатом: например, разобранные звонки и карта процесса. Месяц второй — первые самостоятельные результаты. Месяц третий — выход на плановую мощность."},{"type":"text","text":"Цель без числа и даты не является целью. Фиксируйте цели письменно в первый рабочий день, подписи обеих сторон."},{"type":"text","text":"Промежуточные встречи раз в две недели снимают главный риск: несогласованные ожидания в конце срока."}]'::jsonb,
     true, 341, 12, ARRAY['команда','KPI']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 2 LIMIT 1),
     'ФОТ: как связать оклад, премию и измеримые показатели',
     'Соотношения постоянной и переменной части для ролей и ловушки мотивационных схем.',
     '[{"type":"text","text":"Для продающей роли типично 50 на 50, для производственной 70 на 30, для руководящей 60 на 40 с квартальной частью."},{"type":"text","text":"Один показатель премии максимум два. Больше показателей означает, что премия перестаёт управлять поведением."},{"type":"text","text":"Проверьте схему на конфликт интересов: сотрудник не должен зарабатывать на том, на чём компания теряет деньги."}]'::jsonb,
     false, 142, 11, ARRAY['ФОТ','мотивация'])
  ) AS v(section_id, title, excerpt, body, is_premium, views, read_minutes, tags)
 WHERE NOT EXISTS (SELECT 1 FROM public.kb_articles x
                    WHERE x.is_seed AND x.title = v.title);

INSERT INTO public.kb_articles (section_id, title, excerpt, body, is_premium, views,
                                read_minutes, tags, is_seed)
SELECT v.section_id, v.title, v.excerpt, v.body, v.is_premium, v.views,
       v.read_minutes, v.tags::varchar(30)[] AS tags, true
  FROM (VALUES
    -- секция 3: Право и договоры (3 статьи, premium 2)
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 3 LIMIT 1),
     'Договор поставки: пункты о приёмке и скрытых недостатках',
     'Сроки приёмки, порядок фиксации брака, переход риска и что суд не примет без доказательств.',
     '[{"type":"text","text":"Ключевая пара пунктов: срок приёмки по количеству и качеству и форма фиксации разногласий. Если срок не указан, действует общий, и он обычно неудобен покупателю."},{"type":"text","text":"Скрытые недостатки отдельно: срок обнаружения, порядок претензии, обязанность поставщика заменить товар за свой счёт."},{"type":"text","text":"Суд смотрит на документы приёмки. Акт, составленный с нарушением договорной процедуры, доказательства не даёт."}]'::jsonb,
     true, 476, 17, ARRAY['право','поставка']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 3 LIMIT 1),
     'Неустойка и убытки: что реально взыскивается',
     'Разница между штрафом и процентами, соразмерность и доказывание упущенной выгоды.',
     '[{"type":"text","text":"Неустойка считается по формуле из договора, убытки — по факту потерь. Взыскать и то и другое с одного нарушения чаще всего не выходит."},{"type":"text","text":"Суд вправе снизить неустойку, если она явно несоразмерна. Полезно заранее заложить в договор расчёт, объясняющий размер."},{"type":"text","text":"Упущенная выгода доказывается расчётом и альтернативными обязательствами: без этого взыскивается только прямой ущерб."}]'::jsonb,
     false, 219, 18, ARRAY['право','претензии']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 3 LIMIT 1),
     'Публичная оферта на сайте: условия, без которых договора нет',
     'Состав оферты, акцепт, возвраты и согласие на обработку данных как отдельный блок.',
     '[{"type":"text","text":"Оферта должна содержать существенные условия: предмет, цену, порядок оплаты и сроки. Отсутствие существенного условия делает договор незаключённым."},{"type":"text","text":"Опишите акцепт действием: оплата, оформление заказа, проставление отметки. И сохраняйте момент акцепта в логах."},{"type":"text","text":"Политика конфиденциальности и согласие на обработку данных размещаются отдельно, отметка согласия должна быть активной, а не предустановленной."}]'::jsonb,
     true, 398, 15, ARRAY['право','оферта'])
  ) AS v(section_id, title, excerpt, body, is_premium, views, read_minutes, tags)
 WHERE NOT EXISTS (SELECT 1 FROM public.kb_articles x
                    WHERE x.is_seed AND x.title = v.title);

INSERT INTO public.kb_articles (section_id, title, excerpt, body, is_premium, views,
                                read_minutes, tags, is_seed)
SELECT v.section_id, v.title, v.excerpt, v.body, v.is_premium, v.views,
       v.read_minutes, v.tags::varchar(30)[] AS tags, true
  FROM (VALUES
    -- секция 4: Инвестиции (3 статьи, premium 2)
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 4 LIMIT 1),
     'Финансовая модель для инвестора: что смотрят в первую очередь',
     'Проверка допущений, чувствительность к цене и объёму, признаки красиво нарисованного роста.',
     '[{"type":"text","text":"Инвестор начинает с допущений, а не с итоговых строк: откуда берётся цена, сколько стоит привлечение клиента, какая доля возвращается."},{"type":"text","text":"Обязательный блок — чувствительность: что происходит с прибылью при снижении конверсии на десять процентов и росте себестоимости на пятнадцать."},{"type":"text","text":"Признак нарисованной модели: темп роста выше рынка при неизменной юнит-экономике на всём горизонте."}]'::jsonb,
     false, 264, 19, ARRAY['инвестиции','модель']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 4 LIMIT 1),
     'Оценка бизнеса методом сравнимых сделок',
     'Как подобрать аналогов, привести мультипликаторы и обосновать дисконт за размер.',
     '[{"type":"text","text":"Аналоги подбираются по трём признакам: отрасль, масштаб выручки, модель продаж. Отличие по модели продаж важнее отличия по продукту."},{"type":"text","text":"Мультипликатор применяйте к прибыли, а не к выручке, если рентабельность компании заметно отличается от среднеотраслевой."},{"type":"text","text":"Дисконт за низкую ликвидность и размер — нормальная часть расчёта, его нужно назвать и объяснить, а не прятать в выборе аналогов."}]'::jsonb,
     true, 355, 21, ARRAY['инвестиции','оценка']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 4 LIMIT 1),
     'Cap-table: как привлечь раунд и не потерять контроль',
     'Пулы опционов, защитные положения, размытие по раундам и типовые ошибки основателей.',
     '[{"type":"text","text":"Считайте размытие на полном разводе: со всеми опционами и конвертируемыми инструментами, иначе реальная доля окажется меньше ожидаемой."},{"type":"text","text":"Пул опционов лучше сформировать до раунда: инвестор заплатит в компанию, а не в карман основателей."},{"type":"text","text":"Защитные положения ограничивают решения, а не голосование по текущей деятельности. Перечень должен быть коротким и конкретным."}]'::jsonb,
     true, 431, 22, ARRAY['инвестиции','cap-table'])
  ) AS v(section_id, title, excerpt, body, is_premium, views, read_minutes, tags)
 WHERE NOT EXISTS (SELECT 1 FROM public.kb_articles x
                    WHERE x.is_seed AND x.title = v.title);

INSERT INTO public.kb_articles (section_id, title, excerpt, body, is_premium, views,
                                read_minutes, tags, is_seed)
SELECT v.section_id, v.title, v.excerpt, v.body, v.is_premium, v.views,
       v.read_minutes, v.tags::varchar(30)[] AS tags, true
  FROM (VALUES
    -- секция 5: Запуски и масштабирование (3 статьи, premium 1)
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 5 LIMIT 1),
     'MVP за тридцать дней: что вырезать первым',
     'Критерий отсечения функций, ручной режим как фича и границы честного MVP.',
     '[{"type":"text","text":"Отсекайте по критерию: без этой функции клиент не получит обещанный результат. Всё, что делает результат удобнее, идёт во вторую очередь."},{"type":"text","text":"Ручные операции на первом этапе — это не долг, а инструмент: они показывают процесс, который потом автоматизируете."},{"type":"text","text":"Честный MVP закрывает одну задачу одной аудитории. Если аудиторий две, запускайте две отдельные проверки."}]'::jsonb,
     false, 176, 9, ARRAY['запуск','mvp']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 5 LIMIT 1),
     'Чек-лист выхода в новый город',
     'Двенадцать пунктов проверки перед открытием: от локального спроса до управляемости площадки.',
     '[{"type":"text","text":"Первые четыре пункта проверяются дистанционно: плотность спроса, конкуренция, стоимость привлечения, наличие подрядчиков."},{"type":"text","text":"Дальше управление: кто отвечает за площадку, как контролируете удалённую смену, какой горизонт выхода в операционный ноль."},{"type":"text","text":"Последний пункт — план отступления: при каких показателях через шесть месяцев площадка закрывается без потерь для основного бизнеса."}]'::jsonb,
     true, 302, 14, ARRAY['масштабирование','чек-лист']),
    ((SELECT id FROM public.knowledge_sections WHERE is_seed ORDER BY created_at, id OFFSET 5 LIMIT 1),
     'Пять причин слитых инвестиций при масштабировании',
     'Рост раньше unit-экономики, управленческий потолок, ставка на один канал и другие сценарии.',
     '[{"type":"text","text":"Первая причина — масштабирование канала, который ещё не окупился: инвестиции просто ускоряют расход денег."},{"type":"text","text":"Вторая — управленческий потолок: основатель продолжает лично решать операции, и качество падает с каждой новой точкой."},{"type":"text","text":"Дальше — ставка на один канал привлечения, найм «под штат» до появления нагрузки и отсутствие планового горизонта в двенадцать месяцев."}]'::jsonb,
     false, 121, 13, ARRAY['масштабирование','риск'])
  ) AS v(section_id, title, excerpt, body, is_premium, views, read_minutes, tags)
 WHERE NOT EXISTS (SELECT 1 FROM public.kb_articles x
                    WHERE x.is_seed AND x.title = v.title);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) kb_files — 6 вложений. Родитель: kb_articles(is_seed) OFFSET 0..11.
--    size_bytes > 0, pages 1..500 либо NULL — в границах CHECK 0017.
--    Естественный ключ идемпотентности: storage_path (путь уникален на файл).
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO public.kb_files (article_id, file_name, storage_path, size_bytes, pages, is_seed)
SELECT v.article_id, v.file_name, v.storage_path, v.size_bytes, v.pages, true
  FROM (VALUES
    ((SELECT id FROM public.kb_articles WHERE is_seed ORDER BY created_at, id OFFSET 0 LIMIT 1),
     'platezhnyy-kalendar-shablon.pdf', 'kb/2026/payments-calendar-template.pdf',
     284712, 4),
    ((SELECT id FROM public.kb_articles WHERE is_seed ORDER BY created_at, id OFFSET 1 LIMIT 1),
     'chek-list-kassovyy-razryv.pdf', 'kb/2026/cash-gap-checklist.pdf',
     163044, 2),
    ((SELECT id FROM public.kb_articles WHERE is_seed ORDER BY created_at, id OFFSET 4 LIMIT 1),
     'skript-pervichnogo-zvonka.docx', 'kb/2026/first-call-script.docx',
     88120, NULL),
    ((SELECT id FROM public.kb_articles WHERE is_seed ORDER BY created_at, id OFFSET 6 LIMIT 1),
     'model-cac-ltv.xlsx', 'kb/2026/cac-ltv-model.xlsx',
     412776, 6),
    ((SELECT id FROM public.kb_articles WHERE is_seed ORDER BY created_at, id OFFSET 9 LIMIT 1),
     'obrazec-protokola-prёмki.pdf', 'kb/2026/acceptance-protocol-sample.pdf',
     231908, 3),
    ((SELECT id FROM public.kb_articles WHERE is_seed ORDER BY created_at, id OFFSET 12 LIMIT 1),
     'chek-list-vyhod-v-novyy-gorod.pdf', 'kb/2026/new-city-checklist.pdf',
     197335, 5)
  ) AS v(article_id, file_name, storage_path, size_bytes, pages)
 WHERE NOT EXISTS (SELECT 1 FROM public.kb_files x
                    WHERE x.is_seed AND x.storage_path = v.storage_path);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6) saved_posts — 30 пар пользователь × пост. Родители: users(is_seed) и
--    blog_posts(is_seed) теми же подзапросами с OFFSET.
--    Естественный ключ идемпотентности: UNIQUE (user_id, post_id).
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO public.saved_posts (user_id, post_id, is_seed)
SELECT v.user_id, v.post_id, true
  FROM (VALUES
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 0  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 2  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 0  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 5  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 0  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 11 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 1  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 1  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 1  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 7  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 1  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 13 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 2  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 3  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 2  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 8  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 2  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 23 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 3  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 2  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 3  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 17 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 3  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 29 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 4  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 5  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 4  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 12 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 4  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 31 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 5  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 4  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 5  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 9  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 5  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 26 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 6  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 6  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 6  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 14 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 6  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 33 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 7  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 1  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 7  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 18 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 7  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 21 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 8  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 10 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 8  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 15 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 8  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 27 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 9  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 2  LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 9  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 20 LIMIT 1)),
    ((SELECT id FROM public.users WHERE is_seed ORDER BY created_at, id OFFSET 9  LIMIT 1),
     (SELECT id FROM public.blog_posts WHERE is_seed ORDER BY created_at, id OFFSET 35 LIMIT 1))
  ) AS v(user_id, post_id)
 WHERE NOT EXISTS (SELECT 1 FROM public.saved_posts x
                    WHERE x.user_id = v.user_id AND x.post_id = v.post_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Итоговые счётчики (в той же транзакции: если что-то не так — откат вместе с данными).
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE n_listings bigint; n_offers bigint; n_accepted bigint; n_loans bigint;
        n_drafts bigint; n_articles bigint; n_premium bigint; n_files bigint;
        n_saved bigint; n_users bigint; n_posts bigint;
BEGIN
  SELECT count(*) INTO n_listings FROM public.listings WHERE is_seed;
  SELECT count(*), count(*) FILTER (WHERE status = 'accepted')
    INTO n_offers, n_accepted FROM public.listing_offers WHERE is_seed;
  SELECT count(*), count(*) FILTER (WHERE status = 'draft')
    INTO n_loans, n_drafts FROM public.loan_applications WHERE is_seed;
  SELECT count(*), count(*) FILTER (WHERE is_premium)
    INTO n_articles, n_premium FROM public.kb_articles WHERE is_seed;
  SELECT count(*) INTO n_files FROM public.kb_files WHERE is_seed;
  SELECT count(*), count(DISTINCT user_id), count(DISTINCT post_id)
    INTO n_saved, n_users, n_posts FROM public.saved_posts WHERE is_seed;

  RAISE NOTICE 'EXT SEED OK | listings=% | listing_offers=% (accepted=%) | loan_applications=% (draft=%) | kb_articles=% (premium=%) | kb_files=% | saved_posts=% (users=%, posts=%)',
    n_listings, n_offers, n_accepted, n_loans, n_drafts,
    n_articles, n_premium, n_files, n_saved, n_users, n_posts;
END $$;

COMMIT;
