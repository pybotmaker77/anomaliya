#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Генератор синтетики «АномалиЯ» — hotfix-2 (все подтверждённые дефекты D3).

Исправления (номер дефекта → что сделано):
  F1  chat_members.chat_id / messages.chat_id больше не производятся отдельным ключом:
      id чата создаётся ОДИН раз в ctx['chats'] и переиспользуется во всех трёх таблицах.
  F2  blog_posts.id_client пишется обязательным стабильным uuid (uid('blog_post_client', …)),
      уникальным на пост (колонка NOT NULL UNIQUE по миграции D2/0016).
  F3  qualifications.id уникальны по code; qualification_requirements.qualification_id
      ссылается ровно на эти id; ref_id ссылается на существующие материалы/тесты.
  F4  contracts.guarantor_id — uuid из users либо NULL (раньше туда попадал сериализованный JSON).
  F5  projects.raised_amount == Σ сумм учтённых участников; учтённых участников ≤ slots_total;
      позиция рейтинга уникальна в периоде; contract_events точно воспроизводят машину
      состояний до текущего status; entitlements: часть истекших (гейтинг-демо), остальные
      активны ≥30 дней.
  F6  session_replication_role=replica убран (см. pdata.SqlDump) — FK-порядок соблюдается
      структурой файла: каждый gen_* читает только коллекции, созданные ранее.
  F7  покрываются все 48 таблиц схемы, восстановленной из эталонного дампа (см. docs/qa).
  F8  role_set покрывает Р-1…Р-6; демо-аккаунты описаны в docs/qa/seeded_accounts.md.

ПОРЯДОК ВЫЗОВАОВ gen_* == порядок таблиц в дампе == FK-порядок (F6). Не переставлять.
"""
from pcore import (Rng, uid, ns, D, H, NORM, DEMO_PEOPLE, ROLE_UNIVERSE, CITIES, DIRECTIONS,
                   INDUSTRIES, STAGES, INTERESTS, SCREENS, PLAN_CODES, q, arr, js, ts, day, iso)

# статусы участия, которые формируют collected-сумму (единственный источник raised_amount)
RAISED_STATUSES = ('signed', 'approved', 'topped_up')


def _ctx_defaults(ctx):
    ctx.setdefault('project_ids', [])
    ctx.setdefault('post_ids', [])
    ctx.setdefault('like_pairs', set())


# ═══════════════════════════════════ справочники + пользователи ══════════════════════
FEATURES = [
    ('premium_content', 'Премиум-контент ленты', 'lock-blur-feed', 'E71', 'E72', False, False, 'E10'),
    ('project_financials', 'Финансы проекта', 'lock-card', 'E71', 'E72', False, False, 'E43'),
    ('project_private_chat', 'Приватный чат проекта', 'lock-inline', 'E71', 'E72', False, True, 'E20'),
    ('project_documents_premium', 'Документы проекта', 'lock-inline', 'E71', 'E72', False, False, 'E43'),
    ('contract_full_terms', 'Полные условия договора', 'lock-card', 'E71', 'E72', False, False, 'E47'),
    ('project_participate', 'Участие в проекте', 'lock-banner', 'E71', 'E02', True, False, 'E44'),
    ('contract_create', 'Создание займа', 'lock-banner', 'E71', 'E02', True, False, 'E48'),
    ('ten_private_stats', 'Статистика десятки', 'lock-inline', 'E71', 'E72', False, True, 'E49'),
    ('rating_analytics', 'Аналитика рейтинга', 'lock-inline', 'E71', 'E72', False, False, 'E50'),
    ('certificate_paid_download', 'Платный сертификат', 'lock-card', 'E71', 'E72', False, False, 'E55'),
    ('business_finance', 'Финансы бизнеса', 'lock-card', 'E71', 'E72', False, False, 'E42'),
    ('profile_finance_blocks', 'Финансовые блоки профиля', 'lock-inline', 'E71', 'E72', False, False, 'E30'),
    ('search_advanced_filters', 'Расширенные фильтры поиска', 'lock-banner', 'E71', 'E02', False, False, 'E04'),
    ('knowledge_premium_article', 'Премиум-материалы базы знаний', 'lock-card', 'E71', 'E72', False, False, 'E53'),
]
PLANS = [
    ('start', 'Старт', 3900, 39000, ['Все точки ленты', 'Витрина проектов', 'Десятки и рейтинг',
                                     'База знаний', 'Чаты и календарь'],
     ['premium_content', 'project_financials', 'project_private_chat'], False, 10),
    ('growth', 'Рост', 7900, 79000, ['Всё из «Старта»', 'Финансы проектов', 'Аналитика рейтинга',
                                     'Инвестиционный радар'],
     ['premium_content', 'project_financials', 'project_private_chat', 'project_documents_premium',
      'contract_full_terms', 'project_participate', 'rating_analytics', 'business_finance'], True, 20),
    ('syndicate', 'Синдикат', 19900, 199000, ['Всё из «Роста»', 'Создание займов', 'Приватная статистика десятка',
                                              'Платные сертификаты', 'Второй бизнес'],
     ['premium_content', 'project_financials', 'project_private_chat', 'project_documents_premium',
      'contract_full_terms', 'project_participate', 'contract_create', 'ten_private_stats',
      'rating_analytics', 'certificate_paid_download', 'business_finance', 'profile_finance_blocks'],
     False, 30),
]
PLAN_OPTIONS = [
    ('invest_radar', 'Инвестиционный радар', 1900, 'rating_analytics', ['growth', 'syndicate'], 10),
    ('boosted_profile', 'Буст профиля', 900, 'profile_finance_blocks', PLAN_CODES, 20),
    ('second_business', 'Второй бизнес', 2900, 'business_finance', ['syndicate'], 30),
    ('early_challenges', 'Ранние челленджи', 1200, 'project_participate', ['growth', 'syndicate'], 40),
]


def gen_dicts(ctx):
    """app_features, subscription_plans, plan_options, community_profile, app_settings."""
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    born = t - 90 * D
    C = ['id', 'key', 'title', 'benefit_text', 'lock_variant', 'target_screen', 'alt_target_screen',
         'kyc_required', 'membership_only', 'screen_hint', 'active', 'created_at', 'updated_at', 'is_seed']
    sql.table('app_features', C)
    for key, title, lockv, tgt, alt, kyc, memb, hint in FEATURES:
        sql.row('app_features', [q(uid('feature', key)), q(key), q(title), q('Только для подписчиков'),
                                 q(lockv), q(tgt), q(alt), q(kyc), q(memb), q(hint), 'true',
                                 ts(born), ts(born), 'true'])

    C = ['id', 'code', 'name', 'price_month', 'price_year', 'features', 'feature_keys', 'highlight',
         'sort_order', 'active', 'created_at', 'updated_at', 'is_seed']
    sql.table('subscription_plans', C)
    for code, name, pm, py, feats, fkeys, hl, so in PLANS:
        sql.row('subscription_plans', [q(uid('plan', code)), q(code), q(name), q(pm), q(py),
                                       js(feats), arr(fkeys), q(hl), q(so), 'true', ts(born), ts(born), 'true'])

    C = ['id', 'code', 'name', 'price_month', 'feature_key', 'available_in', 'active', 'sort_order',
         'created_at', 'updated_at', 'is_seed']
    sql.table('plan_options', C)
    for code, name, pm, fkey, avail, so in PLAN_OPTIONS:
        sql.row('plan_options', [q(uid('plan_option', code)), q(code), q(name), q(pm), q(fkey),
                                 arr(avail), 'true', q(so), ts(born), ts(born), 'true'])

    # support_chat_id остаётся NULL: чаты вставляются позже (F6 — честный FK-порядок),
    # ссылка на чат задаётся админским апдейтом, а не сидом.
    C = ['id', 'single_row_guard', 'name', 'tagline', 'logo_url', 'theme_overrides', 'support_chat_id',
         'legal_disclaimer_invest', 'created_at', 'updated_at', 'is_seed']
    sql.table('community_profile', C)
    sql.row('community_profile', [q(uid('community', 'main')), 'true', q('АномалиЯ'),
                                  q('Закрытое сообщество предпринимателей'), 'NULL', js({}), 'NULL',
                                  q('Платформа не является инвестиционной платформой и не гарантирует доходность.'),
                                  ts(born), ts(born), 'true'])

    C = ['id', 'single_row_guard', 'demo_premium_mode', 'show_demo_panel', 'auto_moderate_listings',
         'bot_replies_enabled', 'season_starts_at', 'updated_by', 'created_at', 'updated_at', 'is_seed']
    sql.table('app_settings', C)
    sql.row('app_settings', [q(uid('settings', 'main')), 'true', 'false', 'false', 'true', 'true',
                             ts(t - 120 * D), 'NULL', ts(born), ts(born), 'true'])


def gen_users(ctx):
    """users + profiles. role_set покрывает Р-1…Р-6 (F8)."""
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    n = max(10, ctx['cfg']['rows'])
    people = []
    for i in range(n):
        if i < len(DEMO_PEOPLE):
            phone, name, slug, roles, direction, city, gender, kyc = DEMO_PEOPLE[i]
        else:
            phone = '+7900000%05d' % (i + 1)
            first = r.choice(['Иван', 'Пётр', 'Мария', 'Ольга', 'Сергей', 'Тимур', 'Алина', 'Глеб'])
            last = r.choice(['Смирнов', 'Иванова', 'Кузнецов', 'Петрова', 'Волков', 'Зайцева'])
            name = '%s %s' % (last, first)
            slug = 'user%03d' % (i + 1)
            # фоновые роли равномерно покрывают вселенную ролей
            roles = [ROLE_UNIVERSE[i % len(ROLE_UNIVERSE)]]
            direction, city = r.choice(DIRECTIONS), r.choice(CITIES)
            gender = r.choice(['m', 'f', 'na'])
            kyc = r.choice(['none', 'in_progress', 'verified'])
        people.append({'idx': i, 'id': uid('user', phone), 'phone': phone, 'name': name, 'slug': slug,
                       'roles': roles, 'direction': direction, 'city': city, 'gender': gender,
                       'kyc': kyc, 'created': t - r.range(30, 300) * D})
    # гарантируем представителя каждой роли даже при малом n
    covered = {x for p in people for x in p['roles']}
    for role in ROLE_UNIVERSE:
        if role not in covered:
            people[r.below(len(people))]['roles'].append(role)
            covered.add(role)
    ctx['users'] = people
    inv = {p['id']: p for p in people}
    ctx['users_by_id'] = inv

    C = ['id', 'phone', 'display_name', 'avatar_url', 'role_set', 'status', 'blocked_reason',
         'last_seen_at', 'deleted_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('users', C)
    for p in people:
        status = 'active'
        if p['idx'] == len(people) - 1 and len(people) > 12:
            status = 'blocked'   # один заблокированный для проверки RLS/фильтров
        sql.row('users', [q(p['id']), q(p['phone']), q(p['name']),
                          q('https://cdn.anomaliya.demo/avatars/%s.png' % p['slug']),
                          arr(p['roles']), q(status),
                          q('спам-рассылка') if status == 'blocked' else 'NULL',
                          ts(t - r.range(0, 72) * H), 'NULL',
                          ts(p['created']), ts(p['created']), 'true'])

    C = ['id', 'user_id', 'bio', 'city', 'gender', 'direction', 'interests', 'links',
         'onboarding_completed', 'onboarding_step', 'kyc_status', 'kyc_steps', 'kyc_provider_ref',
         'verified_at', 'feed_filter_presets', 'notification_prefs', 'privacy', 'created_at',
         'updated_at', 'is_seed']
    sql.table('profiles', C)
    for p in people:
        steps = ({'passport': 'done', 'photo': 'done', 'selfie': 'done', 'system': 'done'}
                 if p['kyc'] == 'verified' else
                 ({'passport': 'done', 'photo': 'in_progress'} if p['kyc'] == 'in_progress' else {}))
        sql.row('profiles', [q(uid('profile', p['phone'])), q(p['id']),
                             q('%s. %s. Ищу партнёров и здоровые сделки.' % (p['direction'], p['city'])),
                             q(p['city']), q(p['gender']), q(p['direction']),
                             arr(r.pick(INTERESTS, r.range(2, 5))),
                             js([{'type': 'telegram', 'url': 'https://t.me/' + p['slug']}]),
                             q(p['kyc'] != 'none'), q(3 if p['kyc'] == 'verified' else 1),
                             q(p['kyc']), js(steps), 'NULL',
                             ts(t - 60 * D) if p['kyc'] == 'verified' else 'NULL',
                             js({}), js({'likes_comments': True, 'chats': True, 'challenges': True,
                                         'broadcast': True}),
                             js({'profile_visibility': 'all', 'calendar_visibility': 'all'}),
                             ts(p['created']), ts(p['created']), 'true'])


# ═══════════════════════════════════════ бизнесы ══════════════════════════════════════
BIZ_WORDS = ['Опора', 'Северный', 'Сибирский', 'Донской', 'Луговой', 'Волжский', 'Кристалл', 'Верста']
BIZ_NOUNS = ['Сфера', 'Логистик', 'Полюс', 'Торг', 'Кофе', 'Мастерская', 'Цех', 'Студия']


def gen_businesses(ctx):
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    users = ctx['users']
    C = ['id', 'owner_id', 'name', 'industry', 'city', 'stage', 'description', 'finance', 'logo_url',
         'site_url', 'tg_url', 'project_id', 'created_at', 'updated_at', 'is_seed']
    sql.table('businesses', C)
    biz = []
    for i in range(len(users) * 6):
        o = users[i % len(users)]
        ind = r.choice(INDUSTRIES)
        name = '%s %s #%d' % (r.choice(BIZ_WORDS), r.choice(BIZ_NOUNS), i + 1)
        fin = ({'revenue_by_month': [r.range(400000, 3000000) for _ in range(6)],
                'expenses': r.range(500000, 2600000), 'margin': round(r.range(180, 460) / 10, 1),
                'forecast': 'расчётный показатель'} if i % 3 == 0 else {})
        b = {'id': uid('business', '%s|%03d' % (o['phone'], i)), 'owner': o['id'], 'name': name,
             'industry': ind, 'city': o['city'], 'created': t - r.range(20, 200) * D}
        biz.append(b)
        sql.row('businesses', [q(b['id']), q(o['id']), q(name), q(ind), q(o['city']), q(r.choice(STAGES)),
                               q('%s: %s в городе %s.' % (name, ind, o['city'])), js(fin), 'NULL', 'NULL',
                               q('https://t.me/' + o['slug']), 'NULL',
                               ts(b['created']), ts(b['created']), 'true'])
    ctx['businesses'] = biz


# ═══════════════════════════════════ проекты и участники (F5) ═════════════════════════
PROJECT_TITLES = [
    ('Цех крафтового сыра: вторая линия розлива', 'ho.reca'),
    ('Модульные бани под ключ: расширение цеха', 'construction'),
    ('B2B-платформа закупок для HoReCa', 'it'),
    ('Логистический хаб последней мили в Казани', 'logistics'),
    ('Студия продакшена коротких видео для брендов', 'other'),
    ('Столярная мастерская: выход в маркетплейсы', 'production'),
    ('Сервис аутсорс-бухгалтерии для микробизнеса', 'services'),
    ('Сеть кофеен у метро: запуск третьей точки', 'ho.reca'),
    ('Сервис проверки контрагентов для тендеров', 'it'),
    ('Агро-кооператив: теплицы и доставка', 'ho.reca'),
    ('Ателье спецодежды для строек', 'production'),
    ('Онлайн-школа сборки мебели на заказ', 'education'),
]
METRIC_NAMES = ['Выручка', 'Клиенты', 'Команда']
DOC_TYPES = [('offer', 'Оферта участия'), ('agreement', 'Договор соинвестирования')]


def gen_projects(ctx):
    """projects + project_participants + metrics + documents.

    F5: raised_amount считается ПОСЛЕ участников и равен ровно Σ сумм участников со
    статусами RAISED_STATUSES; таких участников не больше slots_total.
    """
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    users = ctx['users']
    authors = [u for u in users if 'R3' in u['roles']] or users
    n_proj = NORM['projects']
    statuses = ['collecting'] * 9 + ['funded', 'running', 'completed']
    plans = []
    for i in range(n_proj):
        title, sector = PROJECT_TITLES[i % len(PROJECT_TITLES)]
        author = authors[i % len(authors)]
        min_ticket = r.range(8, 27) * 10000
        slots = r.range(5, 10)
        # цель сбора заведомо больше ёмкости слотов: частичное заполнение не «переливается»
        raise_amount = min_ticket * max(r.range(6, 40), slots + 1)
        st = statuses[i]
        # инвесторы: автор + N участников; N ≤ slots (учтённых), плюс до 1 pending-requested
        investors = [u for u in r.pick([x for x in users if x['id'] != author['id']], min(slots, len(users) - 1))]
        n_counted = len(investors)
        if st in ('funded', 'running', 'completed'):
            # полностью собранный проект: Σ = raise_amount, последний участник добирает остаток
            amounts = [min_ticket] * n_counted
            rest = raise_amount - sum(amounts[:-1])
            if rest < min_ticket:                      # не хватает ёмкости — расширяем сбор
                raise_amount = sum(amounts[:-1]) + min_ticket
                rest = min_ticket
            amounts[-1] = rest
            pstatuses = ['topped_up'] * (n_counted - 1) + ['signed']
        else:
            share = r.range(30, 85)
            n_counted = max(1, int(round(n_counted * share / 100.0)))
            amounts = [min_ticket] * n_counted
            raise_amount_keep = raise_amount           # цель сбора остаётся недостигнутой
            pstatuses = [r.choice(['signed', 'approved', 'topped_up']) for _ in range(n_counted)]
            del raise_amount_keep
        plans.append({'i': i, 'title': title, 'sector': sector, 'author': author, 'min_ticket': min_ticket,
                      'raise_amount': raise_amount, 'slots': slots, 'status': st, 'investors': investors[:n_counted],
                      'amounts': amounts, 'pstatuses': pstatuses, 'requested': investors[n_counted:],
                      'listed': t - r.range(5, 40) * D,
                      'term_months': r.range(6, 30), 'ret': round(r.range(180, 430) / 10, 1)})

    C = ['id', 'author_id', 'business_id', 'title', 'cover_url', 'description', 'sector', 'raise_amount',
         'raised_amount', 'min_ticket', 'term_months', 'expected_return_pct', 'risks', 'collateral',
         'slots_total', 'status', 'reject_reason', 'listed_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('projects', C)
    # участники считаем заранее, чтобы raised_amount был итогом, а не догадкой (F5)
    pp_rows, metric_rows, doc_rows = [], [], []
    for p in plans:
        pid = uid('project', 'proj|%03d' % p['i'])
        p['id'] = pid
        raised = sum(a for a, s in zip(p['amounts'], p['pstatuses']) if s in RAISED_STATUSES)
        p['raised'] = raised
        assert sum(1 for s in p['pstatuses'] if s in RAISED_STATUSES) <= p['slots'], 'F5 slots'
        key = p['author']['phone']
        sql.row('projects', [q(pid), q(p['author']['id']), 'NULL', q(p['title']),
                             q('https://cdn.anomaliya.demo/covers/p%02d.jpg' % p['i']),
                             q('%s. Привлекаем %s ₽ на %d мес. Ожидаемая доходность %.1f%% годовых.'
                               % (p['title'], format(p['raise_amount'], ',').replace(',', ' '),
                                  p['term_months'], p['ret'])),
                             q(p['sector']), q(p['raise_amount']), q(raised), q(p['min_ticket']),
                             q(p['term_months']), q(p['ret']),
                             js(['Волатильность цен сырья', 'Зависимость от одного клиента']),
                             q('Поручительство участников'), q(p['slots']), q(p['status']), 'NULL',
                             ts(p['listed']), ts(p['listed']), ts(p['listed']), 'true'])

        # автор обязан состоять в participants с role=author (A10)
        pp_rows.append(dict(pid=pid, uid=p['author']['id'], role='author', amount=0, share=None,
                            status='signed', decided_by=None, at=p['listed']))
        for u, amt, stt in zip(p['investors'], p['amounts'], p['pstatuses']):
            pp_rows.append(dict(pid=pid, uid=u['id'], role='investor', amount=amt,
                                share=round(100.0 * amt / p['raise_amount'], 2), status=stt,
                                decided_by=p['author']['id'], at=p['listed'] + r.range(1, 10) * D))
        for u in p['requested'][:1]:                    # заявка на участие — не считается в raised
            pp_rows.append(dict(pid=pid, uid=u['id'], role='investor', amount=p['min_ticket'],
                                share=None, status='requested', decided_by=None, at=t - r.range(1, 6) * D))
        for j, mn in enumerate(METRIC_NAMES):
            metric_rows.append(dict(pid=pid, name=mn, plan='%d млн ₽' % r.range(10, 60),
                                    fact='%d млн ₽' % r.range(1, 40), so=j, at=p['listed']))
        for dt, label in DOC_TYPES:
            doc_rows.append(dict(pid=pid, dt=dt, title='%s — %s' % (label, p['title']),
                                 url='https://cdn.anomaliya.demo/docs/%d-%s.pdf' % (p['i'], dt),
                                 size=r.range(300000, 4000000), premium=(dt == 'agreement'),
                                 at=p['listed']))

    C = ['id', 'project_id', 'user_id', 'role', 'amount', 'share_pct', 'status', 'decision_note',
         'decided_by', 'decided_at', 'signed_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('project_participants', C)
    for k, x in enumerate(pp_rows):
        note = 'Подтверждаю долю' if x['status'] in RAISED_STATUSES else 'На рассмотрении'
        sql.row('project_participants', [q(uid('participant', '%s|%s' % (x['pid'], x['uid']))),
                                         q(x['pid']), q(x['uid']), q(x['role']), q(x['amount']),
                                         q(x['share']) if x['share'] is not None else 'NULL',
                                         q(x['status']), q(note), q(x['decided_by']) if x['decided_by'] else 'NULL',
                                         ts(x['at']), ts(x['at']), ts(x['at']), ts(x['at']), 'true'])

    C = ['id', 'project_id', 'name', 'plan', 'fact', 'sort_order', 'created_at', 'updated_at', 'is_seed']
    sql.table('project_metrics', C)
    for x in metric_rows:
        sql.row('project_metrics', [q(uid('metric', '%s|%s' % (x['pid'], x['name']))), q(x['pid']), q(x['name']),
                                    q(x['plan']), q(x['fact']), q(x['so']), ts(x['at']), ts(x['at']), 'true'])

    C = ['id', 'project_id', 'doc_type', 'title', 'file_url', 'size_bytes', 'is_premium', 'for_user_id',
         'created_at', 'updated_at', 'is_seed']
    sql.table('project_documents', C)
    for x in doc_rows:
        sql.row('project_documents', [q(uid('doc', '%s|%s' % (x['pid'], x['dt']))), q(x['pid']), q(x['dt']),
                                      q(x['title']), q(x['url']), q(x['size']), q(x['premium']), 'NULL',
                                      ts(x['at']), ts(x['at']), 'true'])
    ctx['projects'] = [{'id': p['id'], 'author': p['author']['id'], 'status': p['status']} for p in plans]
    ctx['participants'] = pp_rows


# ═══════════════════════════════════ лента: посты/комменты/лайки/stories/follows ═══════
POST_BODIES = [
    'Поймали кассовый разрыв на 35 дней из-за задержки оплаты от сетевого клиента. Вытащили факторингом на неделю. Вывод: платёжный календарь вести обязательно.',
    'Наняли РОПа из офлайна. Первые две недели тишина, на третьей — первые три сделки. Оказалось, дело в скрипте, а не в человеке.',
    'Считали юнит-экономику новой точки: маржа 38%, но окупаемость 21 месяц. Решили не масштабировать до смены локации.',
    'Прошли проверку контрагента перед тендером за 12 минут. До этого теряли неделю на ручной сбор выписок.',
    'Договор поставки: добавили пункт о поэтапной оплате и штрафной сетке. Спор закрыли без юристов.',
]
COMMENT_BODIES = ['Как думаете, стоит ли брать подрядчика на этот этап?', 'Полезно, забрал в закладки.',
                  'Респект за честный разбор ошибок.', 'Интересный кейс, обсудим на ближайшей встрече?',
                  'А можно шаблон платёжного календаря?']
STORY_MSGS = ['Кофе на встрече за мной.', 'Да, давай завтра в 11:00 созвон.',
              'Нужен образец договора, подскажите, где скачать?', 'Когда планируете закрытие сбора?',
              'Привет! Увидел твой пост про закупки, есть пара вопросов.', 'Отправил финмодель в личку.']


def gen_feed(ctx):
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    users = ctx['users']
    projects = ctx['projects']
    npost = NORM['posts_per_user'] * len(users)
    fresh_n = npost * NORM['fresh_posts_share_pct'] // 100 + 1
    posts = []
    C = ['id', 'id_client', 'author_id', 'business_id', 'project_id', 'kind', 'title', 'body', 'media',
         'is_premium', 'status', 'deleted_at', 'moderation_status', 'ai_verdict', 'moderation_reason',
         'likes_count', 'comments_count', 'edited_at', 'published_at', 'created_at', 'updated_at', 'is_seed']
    # счётчики лайков/комментариев должны совпадать с фактом (A01/A02) → сначала считаем, потом пишем
    comment_counts = {}
    for i in range(npost):
        comment_counts[i] = r.choice([0, 0, 1, 2, 3, 5])

    # лайки: для каждого поста берём НАБОР разных пользователей → пара (пост, юзер) уникальна
    # конструктивно (A16), а likes_count == len(набора) без отдельного пересчёта.
    like_pairs = set()
    likes = []
    for i in range(npost):
        k = min(r.range(4, 16), len(users))
        for u in r.pick(users, k):
            if (i, u['id']) in like_pairs:
                continue
            like_pairs.add((i, u['id']))
            likes.append((i, u['id'], t - r.range(0, 13) * D - r.range(0, 23) * H))
    ctx['like_pairs'] = like_pairs
    likes_by_post = {}
    for pi, _u, _w in likes:
        likes_by_post[pi] = likes_by_post.get(pi, 0) + 1

    sql.table('blog_posts', C)
    for i in range(npost):
        author = users[i % len(users)]
        kind = 'announcement' if i % 50 == 0 else 'post'
        # свежесть: ≥80% постов опубликованы за последние 14 суток (A11)
        age_d = r.range(0, 13) if i < fresh_n else r.range(15, 60)
        pub = t - age_d * D - r.range(0, 20) * H
        pid = uid('blog_post', 'post|%05d' % i)
        # F2: id_client обязателен (NOT NULL UNIQUE) — стабильный производный uuid, ≠ id поста
        client = uid('blog_post_client', 'post|%05d' % i)
        assert client != pid
        proj = projects[i % len(projects)]['id'] if (kind == 'announcement' and projects) else None
        posts.append({'id': pid, 'author': author['id'], 'pub': pub, 'likes': 0, 'comments': 0})
        sql.row('blog_posts', [q(pid), q(client), q(author['id']), 'NULL',
                               q(proj) if proj else 'NULL', q(kind),
                               q('Разбор недели: как мы чинили %s' % r.choice(['кассовый разрыв', 'найм',
                                                                               'юнит-экономику', 'логистику'])),
                               q(POST_BODIES[i % len(POST_BODIES)]), js([]),
                               q(i % 6 == 0), q('published'), 'NULL', q('approved_auto'), 'NULL', 'NULL',
                               q(likes_by_post.get(i, 0)), q(comment_counts[i]), 'NULL',
                               ts(pub), ts(pub), ts(pub), 'true'])

    C = ['id', 'post_id', 'author_id', 'parent_id', 'body', 'status', 'removed_reason', 'created_at',
         'updated_at', 'is_seed']
    sql.table('comments', C)
    ci = 0
    for i, cnt in sorted(comment_counts.items()):
        for j in range(cnt):
            pub = posts[i]['pub']
            created = pub + r.range(1, 48) * H          # комментарий строго позже поста (A17)
            sql.row('comments', [q(uid('comment', 'c|%05d|%d' % (i, j))), q(posts[i]['id']),
                                 q(r.choice(users)['id']), 'NULL', q(COMMENT_BODIES[ci % len(COMMENT_BODIES)]),
                                 q('active'), 'NULL', ts(created), ts(created), 'true'])
            ci += 1

    C = ['id', 'post_id', 'user_id', 'created_at', 'updated_at', 'is_seed']
    sql.table('likes', C)
    for pi, uidv, when in likes:
        sql.row('likes', [q(uid('like', '%s|%s' % (posts[pi]['id'], uidv))), q(posts[pi]['id']), q(uidv),
                          ts(when), ts(when), 'true'])

    C = ['id', 'author_id', 'media', 'expires_at', 'views_count', 'created_at', 'updated_at', 'is_seed']
    sql.table('stories', C)
    live = 0
    for i in range(max(NORM['stories_live_min'] + 4, len(users))):
        if i < NORM['stories_live_min']:
            created = t - r.range(0, 20) * H      # опубликованы сегодня → точно живые на показе
        else:
            created = t - r.range(0, 2) * D
        expires = created + 24 * H
        if expires > t:
            live += 1
        sql.row('stories', [q(uid('story', 's|%03d' % i)), q(r.choice(users)['id']),
                            js({'url': 'https://cdn.anomaliya.demo/stories/s%03d.jpg' % i, 'w': 720, 'h': 1280}),
                            ts(expires), q(r.range(5, 90)), ts(created), ts(created), 'true'])
    ctx['story_live'] = live

    C = ['id', 'follower_id', 'target_type', 'target_id', 'created_at', 'updated_at', 'is_seed']
    sql.table('follows', C)
    seen = set()
    for u in users:
        for v in r.pick([x for x in users if x['id'] != u['id']], min(6, len(users) - 1)):
            key = (u['id'], 'user', v['id'])
            if key in seen:
                continue
            seen.add(key)
            at = t - r.range(1, 60) * D
            sql.row('follows', [q(uid('follow', '|'.join(map(str, key)))), q(u['id']), q('user'), q(v['id']),
                                ts(at), ts(at), 'true'])
        for pr in r.pick(projects, min(4, len(projects))):
            key = (u['id'], 'project', pr['id'])
            if key in seen:
                continue
            seen.add(key)
            at = t - r.range(1, 40) * D
            sql.row('follows', [q(uid('follow', '|'.join(map(str, key)))), q(u['id']), q('project'), q(pr['id']),
                                ts(at), ts(at), 'true'])
    ctx['posts'] = posts


# ═══════════════════════════════ договоры: машина состояний + guarantor (F4/F5) ════════
CONTRACT_CHAIN = ['draft', 'proposed', 'signed', 'active', 'completed']
PURPOSES = ['Оборотные средства под сезонных работников', 'Закупка сырья под контракт',
            'Оборудование для второй линии', 'Маркетинг перед сезоном', 'Ремонт помещения под аренду']


def gen_contracts(ctx):
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    users = ctx['users']
    statuses = ['draft', 'proposed', 'proposed', 'signed', 'signed', 'active', 'active', 'active',
                'completed', 'completed', 'overdue', 'proposed']
    C = ['id', 'code', 'borrower_id', 'lender_id', 'guarantor_id', 'amount', 'term_days', 'rate_pct',
         'overpay', 'total_due', 'schedule', 'purpose', 'conditions', 'collateral_type',
         'collateral_detail', 'due_date', 'status', 'is_public', 'signed_at_borrower', 'signed_at_lender',
         'borrower_rating', 'published_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('contracts', C)
    CO = ['id', 'contract_id', 'lender_id', 'amount_offered', 'message', 'status', 'decided_at',
          'created_at', 'updated_at', 'is_seed']
    sql.table('contract_offers', CO)
    CE = ['id', 'contract_id', 'from_status', 'to_status', 'actor_id', 'note', 'event_date',
          'created_at', 'updated_at', 'is_seed']
    sql.table('contract_events', CE)
    contracts = []
    for i, st in enumerate(statuses):
        # A21: витринный автор (+790000000002) обязан иметь draft-заявку займа
        borrower = users[1] if st == 'draft' and len(users) > 1 else users[i % len(users)]
        others = [u for u in users if u['id'] != borrower['id']]
        lender = r.choice(others) if st in ('signed', 'active', 'completed', 'overdue') else None
        # F4: поручитель — uuid существующего пользователя либо NULL (не JSON!)
        guar_pool = [u for u in others if not lender or u['id'] != lender['id']]
        guarantor = r.choice(guar_pool)['id'] if i < 2 and guar_pool else None
        amount = r.range(50000, 500000)               # витринный CHECK-диапазон 50–500 тыс (A13)
        term = r.range(30, 180)
        rate = round(r.range(1500, 2500) / 100, 2)    # ставка 15–25% (A13)
        overpay = round(amount * rate / 100 * term / 365)
        due = amount + overpay
        created = t - r.range(20, 120) * D
        code = 'AN-2026-%03d' % (i + 1)
        cid = uid('contract', code)
        signed_b = created + 2 * D if lender else None
        signed_l = created + 3 * D if lender else None
        sql.row('contracts', [q(cid), q(code), q(borrower['id']), q(lender['id']) if lender else 'NULL',
                              q(guarantor) if guarantor else 'NULL', q(amount), q(term), q(rate), q(overpay),
                              q(due), q(r.choice(['monthly', 'one_time'])), q(PURPOSES[i % len(PURPOSES)]),
                              'NULL', q(r.choice(['personal', 'equipment', 'goods'])), 'NULL',
                              q(day(created + term * D)), q(st), q(i % 4 == 0),
                              ts(signed_b) if signed_b else 'NULL', ts(signed_l) if signed_l else 'NULL',
                              q(round(r.range(25, 50) / 10, 1)), ts(created + D), ts(created), ts(created), 'true'])
        contracts.append({'id': cid, 'code': code, 'status': st, 'borrower': borrower['id'],
                          'lender': lender['id'] if lender else None, 'created': created, 'amount': amount})

        # F5: события = точный путь машины состояний до текущего статуса, без лишних переходов
        path = CONTRACT_CHAIN[:CONTRACT_CHAIN.index(st) + 1] if st != 'overdue' else CONTRACT_CHAIN[:4] + ['overdue']
        prev, when = None, created
        for to_st in path[1:]:
            when += r.range(1, 6) * D
            actor = lender['id'] if (to_st in ('signed', 'active') and lender) else borrower['id']
            sql.row('contract_events', [q(uid('cevent', '%s|%s->%s' % (code, prev, to_st))), q(cid),
                                        q(prev), q(to_st), q(actor), q('Переход по регламенту сделки'),
                                        ts(when), ts(when), ts(when), 'true'])
            prev = to_st

        # предложения инвесторов: accepted ровно у подписанных и далее
        n_off = 2 if st in ('proposed', 'active', 'completed') else 1
        for j in range(n_off):
            cand = [u for u in others if u['id'] != borrower['id'] and (not lender or u['id'] != lender['id'])]
            l2 = r.choice(cand)
            accepted = st in ('signed', 'active', 'completed', 'overdue') and j == 0
            dec = created + 4 * D if accepted else None
            sql.row('contract_offers', [q(uid('coffer', '%s|%d' % (code, j))), q(cid), q(l2['id']),
                                        q(min(amount, r.range(50000, 500000))),
                                        q('Готов профинансировать по вашим условиям'),
                                        q('accepted' if accepted else 'pending'),
                                        ts(dec) if dec else 'NULL', ts(created + D), ts(created + D), 'true'])
    ctx['contracts'] = contracts


# ═══════════════════════════════════ десятки (десятки = агрегаты) ══════════════════════
TEN_NAMES = ['Северный ветер', 'Дельта', 'Кредо', 'Маяк', 'Опорный край']
TEN_COLORS = ['#C9A227', '#3E7BFA', '#2FBF71', '#B14BE0', '#E05B4B']
EVENT_KINDS = [('deal', 80), ('learning', 20), ('member_join', 10), ('challenge', 40)]


def gen_tens(ctx):
    """tens + ten_members + ten_events. Балл живёт только в ten_events (R-1),
    season_points и personal_points — производные величины, считаются здесь же."""
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    users = ctx['users']
    C = ['id', 'name', 'emblem_url', 'color', 'clan_id', 'bio', 'season_points', 'metrics',
         'is_private_stats', 'captain_user_id', 'created_at', 'updated_at', 'is_seed']
    sql.table('tens', C)
    TM = ['id', 'ten_id', 'user_id', 'joined_at', 'left_at', 'personal_points', 'role', 'created_at',
          'updated_at', 'is_seed']
    sql.table('ten_members', TM)
    TE = ['id', 'ten_id', 'kind', 'title', 'points_delta', 'user_id', 'event_date', 'created_at',
          'updated_at', 'is_seed']
    sql.table('ten_events', TE)
    tens = []
    # витрина (A09): первая десятка — ровно 10 активных, вторая — ровно 7
    showcase = [min(10, len(users)), min(7, len(users))]
    for i in range(NORM['tens']):
        cap = users[i % len(users)]
        tid = uid('ten', 'ten|%02d' % i)
        n_mem = showcase[i] if i < len(showcase) else min(r.range(5, 9), len(users))
        member_pool = [cap] + [u for u in r.pick([x for x in users if x['id'] != cap['id']], n_mem - 1)]
        joined = t - r.range(60, 150) * D
        events = []
        for k in range(r.range(20, 34)):
            kind, pts = r.choice(EVENT_KINDS)
            who = r.choice(member_pool)
            events.append({'kind': kind, 'pts': pts, 'who': who['id'],
                           'date': t - r.range(1, 120) * D,
                           'title': {'deal': 'Сделка закрыта участником — ' + who['name'],
                                     'learning': 'Материал пройден — ' + who['name'],
                                     'member_join': 'Участник присоединился — ' + who['name'],
                                     'challenge': 'Баллы челленджа — ' + who['name']}[kind]})
        season = sum(e['pts'] for e in events)
        per_user = {}
        for e in events:
            per_user[e['who']] = per_user.get(e['who'], 0) + e['pts']
        sql.row('tens', [q(tid), q(TEN_NAMES[i % len(TEN_NAMES)]),
                         q('https://cdn.anomaliya.demo/emblems/t%d.png' % i), q(TEN_COLORS[i % 5]), 'NULL',
                         q('Десяток «%s»: вместе закрываем сделки и учимся.' % TEN_NAMES[i % len(TEN_NAMES)]),
                         q(season), js({'revenue': r.range(400000, 4000000), 'deals': r.range(4, 20),
                                        'learning': r.range(6, 30), 'activity': r.range(10, 60)}),
                         'true', q(cap['id']), ts(joined), ts(joined), 'true'])
        for u in member_pool:
            left = 'NULL'
            sql.row('ten_members', [q(uid('ten_member', '%s|%s' % (tid, u['id']))), q(tid), q(u['id']),
                                    ts(joined + r.range(0, 20) * D), left, q(per_user.get(u['id'], 0)),
                                    q('captain' if u['id'] == cap['id'] else 'member'),
                                    ts(joined), ts(joined), 'true'])
        for k, e in enumerate(events):
            sql.row('ten_events', [q(uid('ten_event', '%s|%03d' % (tid, k))), q(tid), q(e['kind']), q(e['title']),
                                   q(e['pts']), q(e['who']), ts(e['date']), ts(t), ts(t), 'true'])
        tens.append({'id': tid, 'name': TEN_NAMES[i % len(TEN_NAMES)], 'season': season, 'captain': cap['id'],
                     'members': [u['id'] for u in member_pool], 'events': events})
    ctx['tens'] = tens


def gen_ratings(ctx):
    """ratings + challenges + challenge_progress + awards + ten_invites.

    F5: позиция в периоде уникальна — при равном балле tie-break по subject_id,
    поэтому dense rank без коллизий (A15/A26).
    """
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    tens = ctx['tens']
    users = ctx['users']
    C = ['id', 'period', 'subject_type', 'subject_id', 'total_points', 'breakdown', 'position',
         'computed_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('ratings', C)
    computed = t - 10 * H
    week_w = {'deal': 0.4, 'learning': 0.4, 'member_join': 0.3, 'challenge': 0.5}
    month_w = {'deal': 0.7, 'learning': 0.7, 'member_join': 0.6, 'challenge': 0.8}
    for period, weight in (('week', week_w), ('month', month_w), ('season', None)):
        scored = []
        for tn in tens:
            tot = sum(int(e['pts'] * weight[e['kind']]) for e in tn['events']) if weight else tn['season']
            deals = sum(int(e['pts'] * (weight[e['kind']] if weight else 1)) for e in tn['events'] if e['kind'] == 'deal')
            scored.append((tot, tn, deals))
        scored.sort(key=lambda x: (-x[0], x[1]['id']))       # tie-break: subject_id (D3-N11)
        for pos, (tot, tn, deals) in enumerate(scored, start=1):
            sql.row('ratings', [q(uid('rating', '%s|%s' % (period, tn['id']))), q(period), q('ten'), q(tn['id']),
                                q(tot), js({'deals': deals, 'learning': max(0, tot - deals), 'activity': 0,
                                            'revenue': 0}), q(pos), ts(computed), ts(computed), ts(computed), 'true'])

    CH = ['id', 'title', 'description', 'rules', 'starts_at', 'ends_at', 'scoring', 'prize', 'status',
          'scope', 'created_at', 'updated_at', 'is_seed']
    sql.table('challenges', CH)
    scoring = {'deal': 80, 'course': 40, 'post': 5, 'meeting': 20}
    ch_defs = [('Спринт сделок: неделя на результат', 600, 'active', t - 3 * D, t + 4 * D),
               ('Февральский марафон знаний', 1200, 'upcoming', t + 4 * D, t + 25 * D),
               ('Осенний кубок выручки', 1000, 'finished', t - 60 * D, t - 30 * D),
               ('Челлендж нетворкинга', 400, 'finished', t - 35 * D, t - 21 * D)]
    ch_ids = {}
    for title, target, st, s_at, e_at in ch_defs:
        cid = uid('challenge', title)
        ch_ids[title] = (cid, target)
        sql.row('challenges', [q(cid), q(title), q('Договорной челлендж сообщества: баллы за действия.'),
                               js({'target_points': target}), ts(s_at), ts(e_at), js(scoring),
                               q('Призовой фонд витрины %s ₽ (имитация)' % format(target * 300, ',').replace(',', ' ')),
                               q(st), q('ten'), ts(s_at - 5 * D), ts(s_at - 5 * D), 'true'])

    CP = ['id', 'challenge_id', 'ten_id', 'user_id', 'points', 'created_at', 'updated_at', 'is_seed']
    sql.table('challenge_progress', CP)
    active_title, (active_cid, active_target) = list(ch_ids.items())[0]
    demo_investor = next((u for u in users if u['phone'] == '+790000000001'), users[0])
    for title, (cid, target) in ch_ids.items():
        for tn in tens:
            pts = r.range(int(target * 0.15), int(target * 0.85))
            sql.row('challenge_progress', [q(uid('cprog', '%s|%s' % (cid, tn['id']))), q(cid), q(tn['id']),
                                           'NULL', q(pts), ts(t - 2 * D), ts(t - 2 * D), 'true'])
    # F/A20: личный прогресс демо-инвестора ≈70% цели активного челленджа
    demo_pts = int(active_target * 0.7)
    sql.row('challenge_progress', [q(uid('cprog', '%s|user|%s' % (active_cid, demo_investor['id']))),
                                   q(active_cid), q(next(t_['id'] for t_ in tens if demo_investor['id'] in t_['members'])),
                                   q(demo_investor['id']), q(demo_pts), ts(t - 2 * D), ts(t - 2 * D), 'true'])

    AW = ['id', 'season', 'place', 'subject_type', 'subject_id', 'prize_title', 'created_at', 'updated_at', 'is_seed']
    sql.table('awards', AW)
    ranked = sorted(tens, key=lambda x: (-x['season'], x['id']))
    for place, tn in enumerate(ranked[:3], start=1):
        sql.row('awards', [q(uid('award', 'S01|%d' % place)), q('S01'), q(place), q('ten'), q(tn['id']),
                           q('Золото сезона S01 — место %d' % place), ts(t - 45 * D), ts(t - 45 * D), 'true'])

    IV = ['id', 'ten_id', 'from_user_id', 'to_user_id', 'status', 'expires_at', 'responded_at',
          'created_at', 'updated_at', 'is_seed']
    sql.table('ten_invites', IV)
    tn = tens[-1]
    outsider = next((u for u in users if u['id'] not in tn['members']), users[-1])
    sql.row('ten_invites', [q(uid('ten_invite', '%s|%s' % (tn['id'], outsider['id']))), q(tn['id']),
                            q(tn['captain']), q(outsider['id']), q('pending'), ts(t + 5 * D), 'NULL',
                            ts(t - 2 * D), ts(t - 2 * D), 'true'])
    ctx['challenges'] = ch_ids


# ═══════════════════════════════════ база знаний и квалификация (F3) ══════════════════
SECTIONS = ['Финансы и учёт', 'Продажи и маркетинг', 'Команда и найм', 'Право и договоры',
            'Инвестиции', 'Запуски и масштабирование']
ARTICLES = [
    ('Платёжный календарь за 40 минут: пошагово', 'article', 'Финансы и учёт'),
    ('Как считать маржинальность, а не валовую', 'article', 'Финансы и учёт'),
    ('Найм первого РОПа: где искать и как оценить', 'course', 'Команда и найм'),
    ('Договор поставки: восемь пунктов, которые защитят', 'article', 'Право и договоры'),
    ('Как читать финмодель проекта: чек-лист', 'article', 'Инвестиции'),
    ('Кассовый разрыв: профилактика и лечение', 'test', 'Финансы и учёт'),
    ('Декомпозиция цели квартала до задач недели', 'article', 'Запуски и масштабирование'),
    ('Юнит-экономика офлайна: пример кофейни', 'course', 'Продажи и маркетинг'),
    ('Переговоры о цене: тактика без демпинга', 'article', 'Продажи и маркетинг'),
    ('Управление запасами без заморозки денег', 'article', 'Финансы и учёт'),
    ('Налоги и режимы: как выбрать под модель', 'article', 'Право и договоры'),
    ('Психология партнёрства: роли и зоны ответственности', 'test', 'Команда и найм'),
]
QUALS = [
    ('investor_basic', 'Базовый инвестор', 'growth', ['project_participate'], None),
    ('investor_loans', 'Инвестор займов', 'syndicate', ['contract_create'], 'investor_basic'),
    ('project_author', 'Автор проектов', 'growth', ['project_financials'], None),
    ('community_moderator', 'Модератор сообщества', None, ['rating_analytics'], None),
]
CERT_TITLES = {'Финансы и учёт': 'Финансовая гигиена бизнеса', 'Инвестиции': 'Основы оценки проектов',
               'Право и договоры': 'Договорная безопасность'}


def gen_knowledge(ctx):
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    users = ctx['users']
    C = ['id', 'title', 'cover_url', 'description', 'sort_order', 'created_at', 'updated_at', 'is_seed']
    sql.table('knowledge_sections', C)
    for i, s in enumerate(SECTIONS):
        sql.row('knowledge_sections', [q(uid('kb_section', s)), q(s),
                                       q('https://cdn.anomaliya.demo/kb/sec%d.jpg' % i),
                                       q('Раздел «%s»: короткие практичные материалы.' % s), q(i * 10),
                                       ts(t - 80 * D), ts(t - 80 * D), 'true'])

    C = ['id', 'section_id', 'kind', 'title', 'cover_url', 'body', 'read_minutes', 'is_premium',
         'qualification_requirement_id', 'pass_threshold_pct', 'sort_order', 'created_at', 'updated_at', 'is_seed']
    sql.table('knowledge_articles', C)
    arts = {}
    for i, (title, kind, sec) in enumerate(ARTICLES):
        aid = uid('kb_article', title)
        arts[title] = aid
        sql.row('knowledge_articles', [q(aid), q(uid('kb_section', sec)), q(kind), q(title),
                                       q('https://cdn.anomaliya.demo/kb/a%02d.jpg' % i),
                                       js([{'type': 'h2', 'text': 'Суть'},
                                           {'type': 'p', 'text': 'Практическая инструкция: шаги, метрики, типовые ошибки.'}]),
                                       q(r.range(8, 40)), q(i % 5 == 0), 'NULL', q(70), q(i * 10),
                                       ts(t - 70 * D), ts(t - 70 * D), 'true'])

    C = ['id', 'article_id', 'question', 'options', 'correct_index', 'sort_order', 'created_at',
         'updated_at', 'is_seed']
    sql.table('test_questions', C)
    for title, kind, sec in ARTICLES:
        if kind != 'test':
            continue
        for qi in range(5):
            sql.row('test_questions', [q(uid('test_question', '%s|%d' % (title, qi))), q(arts[title]),
                                       q('%s: вопрос %d из 5' % (title, qi + 1)),
                                       js(['Верный ответ', 'Неверный вариант', 'Тоже неверный', 'И этот мимо']),
                                       q(0), q(qi), ts(t - 70 * D), ts(t - 70 * D), 'true'])

    # ── F3: уникальные PK квалификаций и висячие ссылки требований ────────────────────
    C = ['id', 'code', 'name', 'description', 'requires_qualification_id', 'alt_paid_plan',
         'feature_keys', 'sort_order', 'created_at', 'updated_at', 'is_seed']
    sql.table('qualifications', C)
    qual_ids = {}
    # порядок строк важен: зависимость (investor_loans → investor_basic) идёт после родителя
    for code, name, alt, fkeys, req in sorted(QUALS, key=lambda x: (1 if x[4] else 0)):
        qid = uid('qualification', code)          # uuid по УНИКАЛЬНОМУ code → PK не дублируется
        qual_ids[code] = qid
        sql.row('qualifications', [q(qid), q(code), q(name), q('Трек «%s»: материалы базы знаний.' % name),
                                   q(qual_ids[req]) if req else 'NULL', q(alt) if alt else 'NULL',
                                   arr(fkeys), q((len(qual_ids)) * 10), ts(t - 80 * D), ts(t - 80 * D), 'true'])

    C = ['id', 'qualification_id', 'type', 'ref_id', 'label', 'sort_order', 'created_at', 'updated_at', 'is_seed']
    sql.table('qualification_requirements', C)
    REQ_TPL = [('course', 'Найм первого РОПа: где искать и как оценить', 'Пройти материал «Найм первого РОПа»'),
               ('test', 'Кассовый разрыв: профилактика и лечение', 'Сдать тест с порога 70%'),
               ('document', None, 'Загрузить анкету инвестора')]
    for code, name, alt, fkeys, req in QUALS:
        for si, (typ, ref_title, label) in enumerate(REQ_TPL):
            sql.row('qualification_requirements',
                    [q(uid('qual_req', '%s|%s' % (code, typ))), q(qual_ids[code]), q(typ),
                     q(arts[ref_title]) if ref_title else 'NULL', q(label), q((si + 1) * 10),
                     ts(t - 80 * D), ts(t - 80 * D), 'true'])

    C = ['id', 'article_id', 'user_id', 'progress_pct', 'completed_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('article_progress', C)
    art_titles = list(arts)
    for u in users:
        for title in r.pick(art_titles, min(4, len(art_titles))):
            pct = r.choice([30, 60, 100])
            done = t - r.range(1, 30) * D if pct == 100 else None
            sql.row('article_progress', [q(uid('a_progress', '%s|%s' % (arts[title], u['id']))), q(arts[title]),
                                         q(u['id']), q(pct), ts(done) if done else 'NULL',
                                         ts(t - r.range(1, 40) * D), ts(t - r.range(1, 40) * D), 'true'])

    C = ['id', 'test_id', 'user_id', 'score_pct', 'passed', 'answers', 'attempted_at', 'created_at',
         'updated_at', 'is_seed']
    sql.table('test_attempts', C)
    test_titles = [x for x, k, s in ARTICLES if k == 'test']
    for u in users:
        for title in r.pick(test_titles, min(2, len(test_titles))):
            score = r.range(40, 100)
            sql.row('test_attempts', [q(uid('t_attempt', '%s|%s' % (arts[title], u['id']))), q(arts[title]),
                                      q(u['id']), q(score), q(score >= 70), js({}),
                                      ts(t - r.range(1, 25) * D), ts(t - r.range(1, 25) * D),
                                      ts(t - r.range(1, 25) * D), 'true'])

    C = ['id', 'user_id', 'article_id', 'number', 'title', 'issued_at', 'is_paid', 'price', 'pdf_url',
         'status', 'created_at', 'updated_at', 'is_seed']
    sql.table('certificates', C)
    n_cert = max(8, len(users))
    for i in range(n_cert):
        u = users[i % len(users)]
        title = art_titles[(i * 5) % len(art_titles)]
        sec = next(s for x, k, s in ARTICLES if x == title)
        sql.row('certificates', [q(uid('certificate', 'c|%04d' % i)), q(u['id']), q(arts[title]),
                                 q('AN-CERT-%06d' % (i + 1)), q(CERT_TITLES.get(sec, 'Практика роста')),
                                 ts(t - r.range(1, 20) * D), q(i % 2 == 0), q(2080 if i % 2 == 0 else 0),
                                 q('https://cdn.anomaliya.demo/certs/%d.pdf' % (i + 1)), q('issued'),
                                 ts(t - r.range(1, 25) * D), ts(t - r.range(1, 25) * D), 'true'])
    ctx['articles'] = arts


# ═══════════════════════════════════════ чаты (F1) ═════════════════════════════════════
def gen_chats(ctx):
    """chats + chat_members + messages.

    F1: идентификатор чата создаётся ОДИН раз в этом цикле (uid('chat', key)) и оттуда же
    берётся для chat_members.chat_id и messages.chat_id. Раньше каждая таблица считала
    свой uuidv5 по своему ключу — получались 31/31 висячих FK.
    """
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    users = ctx['users']
    projects = ctx['projects']
    contracts = ctx['contracts']
    specs = []
    for i in range(NORM['chats_direct']):
        a, b = r.pick(users, 2)
        specs.append(('direct', 'direct|%02d' % i, None, None, None, [a, b], 'open'))
    for i in range(NORM['chats_group']):
        specs.append(('group', 'group|%02d' % i, 'Десяток: %s' % TEN_NAMES[i % len(TEN_NAMES)], None, None,
                      r.pick(users, min(6, len(users))), 'open'))
    for i in range(NORM['chats_project']):
        pr = projects[i % len(projects)]
        specs.append(('project', 'project|%02d' % i, 'Проект: обсуждение', pr['id'], None,
                      r.pick(users, min(5, len(users))), 'closed'))
    for i in range(NORM['chats_contract']):
        ct = contracts[i % len(contracts)]
        specs.append(('contract', 'contract|%02d' % i, 'Договор: сделка', None, ct['id'],
                      r.pick(users, min(4, len(users))), 'closed'))
    specs.append(('support', 'support|main', 'Поддержка', None, None, r.pick(users, min(3, len(users))), 'open'))

    C = ['id', 'type', 'title', 'avatar_url', 'linked_project_id', 'linked_contract_id', 'visibility',
         'pinned_context', 'created_by', 'last_message_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('chats', C)
    CM = ['id', 'chat_id', 'user_id', 'role', 'joined_at', 'muted_until', 'created_at', 'updated_at', 'is_seed']
    sql.table('chat_members', CM)
    M = ['id', 'chat_id', 'sender_id', 'kind', 'body', 'media_url', 'system_payload', 'read_by',
         'delivered_at', 'client_ref', 'created_at', 'updated_at', 'is_seed']
    sql.table('messages', M)
    made = []
    for ctype, key, title, proj, contract, members, vis in specs:
        cid = uid('chat', key)                       # ← единственный источник id чата (F1)
        creator = members[0]
        created = t - r.range(10, 40) * D
        # живой диалог (A18): первые 24 чата — последний запрос к ленте ≤6 часов назад
        last = t - r.range(1, 6) * H if len(made) < 24 else t - r.range(7, 300) * H
        sql.row('chats', [q(cid), q(ctype), q(title) if title else 'NULL',
                          q('https://cdn.anomaliya.demo/chats/%s.png' % key.replace('|', '-')) if title else 'NULL',
                          q(proj) if proj else 'NULL', q(contract) if contract else 'NULL', q(vis), js({}),
                          q(creator['id']), ts(last), ts(created), ts(created), 'true'])
        member_ids = []
        for mi, m in enumerate(members):
            member_ids.append(m['id'])
            sql.row('chat_members', [q(uid('chat_member', '%s|%s' % (cid, m['id']))), q(cid), q(m['id']),
                                     q('admin' if mi == 0 else 'member'), ts(created), 'NULL',
                                     ts(created), ts(created), 'true'])
        # системное сообщение + переписка; read_by — только реальные участники чата
        seq = []
        if ctype in ('group', 'project', 'contract'):
            seq.append(('system', None, '%s создан' % ctype, {}))
        for k in range(r.range(6, 22)):
            who = r.choice(members)
            seq.append(('text', who['id'], STORY_MSGS[k % len(STORY_MSGS)], {}))
        span = max(H, last - created)                # сообщения внутри [created, last]
        step = span // (len(seq) + 1)
        times = sorted(min(last, created + step * (k + 1) + r.below(step)) for k in range(len(seq)))
        for k, (kind, sender, body, payload) in enumerate(seq):
            when = times[k]
            readers = [u for u in member_ids if u != sender]
            sql.row('messages', [q(uid('message', '%s|%03d' % (cid, k))), q(cid), q(sender) if sender else 'NULL',
                                 q(kind), q(body), 'NULL', js(payload or {'text': body}),
                                 ('ARRAY[]::uuid[]' if not readers else
                                  'ARRAY[' + ','.join(q(x) for x in readers) + ']::uuid[]'),
                                 ts(when), q('seed-m%s-%03d' % (key, k)), ts(when), ts(when), 'true'])
        made.append({'id': cid, 'members': member_ids})
    ctx['chats'] = made


# ═══════════════════════════════ entitlements, платежи, события, модерация ═════════════
def gen_rest(ctx):
    r, sql, t = ctx['rng'], ctx['sql'], ctx['as_of']
    users = ctx['users']
    projects = ctx['projects']
    posts = ctx['posts']

    # F5: entitlements — 2 истекших (гейтинг-демо «премиум закончился»), 1 отозванный,
    # остальные активны минимум на 30 дней вперёд.
    C = ['id', 'user_id', 'kind', 'ref_id', 'feature_keys', 'status', 'starts_at', 'expires_at',
         'granted_by', 'amount_snapshot', 'revoked_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('entitlements', C)
    plan_feat = {code: fkeys for code, name, pm, py, feats, fkeys, hl, so in PLANS}
    layout = [('expired', -20), ('expired', -5), ('revoked', 12)] + \
             [('active', d) for d in (31, 45, 60, 90, 120, 150, 180, 365)]
    for i, u in enumerate(users):
        status, delta = layout[i % len(layout)]
        plan = r.choice(PLAN_CODES)
        starts = t - (30 if status == 'expired' else 15) * D
        expires = t + delta * D
        price = {'start': 3900, 'growth': 7900, 'syndicate': 19900}[plan]
        sql.row('entitlements', [q(uid('entitlement', '%s|%s' % (u['id'], plan))), q(u['id']),
                                 q('subscription_plan'), q(uid('plan', plan)), arr(plan_feat[plan]),
                                 q(status), ts(starts), ts(expires), q('self_purchase'), q(price),
                                 ts(t - 2 * D) if status == 'revoked' else 'NULL', ts(starts), ts(starts), 'true'])

    C = ['id', 'user_id', 'plan_code', 'option_code', 'period', 'amount', 'status', 'simulated_at',
         'created_at', 'updated_at', 'is_seed']
    sql.table('payments_demo', C)
    for i, u in enumerate(users):
        plan = r.choice(PLAN_CODES)
        period = r.choice(['month', 'year'])
        amount = {'start': 3900, 'growth': 7900, 'syndicate': 19900}[plan] * (1 if period == 'month' else 10)
        sql.row('payments_demo', [q(uid('payment', '%s|%s' % (u['id'], plan))), q(u['id']), q(plan), 'NULL',
                                  q(period), q(amount), q('simulated'), ts(t - r.range(1, 40) * D),
                                  ts(t - r.range(1, 40) * D), ts(t - r.range(1, 40) * D), 'true'])

    C = ['id', 'user_id', 'screen', 'at', 'created_at', 'updated_at', 'is_seed']
    sql.table('view_events', C)
    for i in range(max(300, len(users) * 30)):
        when = t - r.range(1, 90) * D
        sql.row('view_events', [q(uid('view_event', 'v|%05d' % i)), q(r.choice(users)['id']), q(r.choice(SCREENS)),
                                ts(when), ts(when), ts(when), 'true'])

    C = ['id', 'owner_id', 'title', 'type', 'starts_at', 'ends_at', 'all_day', 'location', 'is_online',
         'description', 'project_id', 'business_id', 'visibility', 'cancelled_at', 'created_at',
         'updated_at', 'is_seed']
    sql.table('events_calendar', C)
    EV = ['id', 'event_id', 'user_id', 'response', 'responded_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('event_participants', EV)
    ev_titles = [('Созвон по сделке', 'call'), ('Дедлайн сбора', 'deadline'), ('Завтрак десятка', 'dinner'),
                 ('Питч-вечер', 'event'), ('Разбор финмодели', 'meeting')]
    events = []
    for i in range(max(32, len(users) * 3)):
        title, etype = ev_titles[i % len(ev_titles)]
        # ≥5 событий стартуют в ближайшие 14 дней (A19)
        offset = r.range(1, 13) if i < 8 else r.choice([-12, -6, -2, 1, 3, 6, 9, 11])
        start = t + offset * D + 9 * H
        owner = r.choice(users)
        eid = uid('event', 'ev|%03d' % i)
        cancelled = t - D if i == 20 else None
        sql.row('events_calendar', [q(eid), q(owner['id']), q(title), q(etype), ts(start), ts(start + 3 * H),
                                    'false', q(owner['city'] + ', Кремлёвская 1'), q(etype == 'call'),
                                    'NULL', q(projects[i % len(projects)]['id']) if etype == 'deadline' else 'NULL',
                                    'NULL', q('public'), ts(cancelled) if cancelled else 'NULL',
                                    ts(start - 3 * D), ts(start - 3 * D), 'true'])
        events.append(eid)
        for u in r.pick(users, min(5, len(users))):
            resp = r.choice(['going', 'going', 'invited', 'not_going'])
            sql.row('event_participants', [q(uid('event_part', '%s|%s' % (eid, u['id']))), q(eid), q(u['id']),
                                           q(resp), ts(start - D), ts(start - 2 * D), ts(start - 2 * D), 'true'])

    C = ['id', 'user_id', 'type', 'payload', 'read_at', 'actor_id', 'created_at', 'updated_at', 'is_seed']
    sql.table('notifications', C)
    nt = [('like', 'E13?post='), ('comment', 'E13?post='), ('challenge', 'E52'), ('application', 'E44'),
          ('broadcast', 'E01')]
    for i in range(max(20, len(users) * 2)):
        typ, link = nt[i % len(nt)]
        who = r.choice(users)
        actor = r.choice(users)
        created = t - r.range(1, 20) * D
        sql.row('notifications', [q(uid('notification', 'n|%04d' % i)), q(who['id']), q(typ),
                                  js({'deep_link': link, 'title': 'Событие', 'body': 'Откройте детали в приложении'}),
                                  ts(created + 6 * H) if i % 2 == 0 else 'NULL', q(actor['id']),
                                  ts(created), ts(created), 'true'])

    C = ['id', 'item_type', 'item_id', 'source', 'status', 'ai_verdict', 'reviewer_id', 'decision_note',
         'decided_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('moderation_queue', C)
    mods = [('post', posts[i % len(posts)]['id']) for i in range(6)] + \
           [('listing_project', projects[i % len(projects)]['id']) for i in range(2)]
    for i, (itype, item) in enumerate(mods):
        sql.row('moderation_queue', [q(uid('moderation', 'm|%03d' % i)), q(itype), q(item), q('manual'),
                                     q('pending'), 'NULL', 'NULL', 'NULL', 'NULL', ts(t - r.range(1, 10) * D),
                                     ts(t - r.range(1, 10) * D), 'true'])

    C = ['id', 'reporter_id', 'target_type', 'target_id', 'reason_code', 'comment', 'status',
         'resolved_by', 'resolved_at', 'created_at', 'updated_at', 'is_seed']
    sql.table('reports', C)
    for i, reason in enumerate(['rules_violation', 'spam', 'rules_violation']):
        sql.row('reports', [q(uid('report', 'r|%03d' % i)), q(r.choice(users)['id']), q('post'),
                            q(posts[(i * 7) % len(posts)]['id']), q(reason), 'NULL', q('open'), 'NULL', 'NULL',
                            ts(t - r.range(1, 8) * D), ts(t - r.range(1, 8) * D), 'true'])

    C = ['id', 'pattern_hint', 'reply_text', 'delay_ms', 'scope', 'active', 'created_at', 'updated_at', 'is_seed']
    sql.table('bot_replies', C)
    bots = [(None, 'Поддержка на связи. Опишите вопрос — поможем в течение дня.'),
            (None, 'Проверьте статус заявки во вкладке «Мои проекты».'),
            (None, 'Если платёж-имитация не прошла, повторите операцию.')]
    for i, (hint, text) in enumerate(bots):
        sql.row('bot_replies', [q(uid('bot_reply', 'b|%03d' % i)), q(hint) if hint else 'NULL', q(text),
                                q(r.range(1500, 5000)), q('support'), 'true', ts(t - 80 * D), ts(t - 80 * D), 'true'])
