# -*- coding: utf-8 -*-
"""Справочники, пользователи, профили, настройки (порядок загрузки ТЗ-SEED-03)."""
from pdata import POOL, make_names, phone_for, avatar, uid
from pcore import FEATURES, DEMO_ACCOUNTS, NUM, D, H


def gen_dicts(ctx):
    sql, rng = ctx['sql'], ctx['rng']
    af = ctx['as_of']
    sql.insert('app_features',
               ['key', 'title', 'benefit_text', 'lock_variant', 'target_screen', 'alt_target_screen',
                'kyc_required', 'membership_only', 'screen_hint', 'active'],
               [{'key': k, 'title': t, 'benefit_text': 'Только для подписчиков', 'lock_variant': lv,
                 'target_screen': tg, 'alt_target_screen': 'E02' if kyc else 'E72', 'kyc_required': kyc,
                 'membership_only': mem, 'screen_hint': sc, 'active': True, '_c': af - 90 * D}
                for (k, t, kyc, mem, lv, tg, sc) in FEATURES],
               lambda r, i: 'feature:' + r['key'])
    feat_keys = [f[0] for f in FEATURES]
    plan_fk = {'start': feat_keys[:3], 'growth': feat_keys[:6], 'syndicate': feat_keys[:]}
    sql.insert('subscription_plans',
               ['code', 'name', 'price_month', 'price_year', 'features', 'feature_keys', 'highlight', 'sort_order', 'active'],
               [{'code': c, 'name': n, 'price_month': p, 'price_year': p * 10,
                 'features': sql.j(['Все точки ленты', 'Витрина проектов', 'Десятки и рейтинг', 'База знаний',
                                    'Чаты и календарь'] + (['Аналитика рейтинга'] if c != 'start' else [])),
                 'feature_keys': plan_fk[c], 'highlight': c == 'growth', 'sort_order': 10 * (i + 1), 'active': True,
                 '_c': af - 90 * D} for i, (c, n, p) in enumerate(NUM['plans'])],
               lambda r, i: 'plan:' + r['code'])
    opt_fk = {'invest_radar': 'rating_analytics', 'boosted_profile': 'profile_finance_blocks',
              'second_business': 'business_finance', 'early_challenges': 'premium_content'}
    opt_av = {'invest_radar': ['growth', 'syndicate'], 'boosted_profile': ['start', 'growth', 'syndicate'],
              'second_business': ['syndicate'], 'early_challenges': ['growth', 'syndicate']}
    sql.insert('plan_options',
               ['code', 'name', 'price_month', 'feature_key', 'available_in', 'active', 'sort_order'],
               [{'code': c, 'name': n, 'price_month': p, 'feature_key': opt_fk[c], 'available_in': opt_av[c],
                 'active': True, 'sort_order': 10 * (i + 1), '_c': af - 90 * D}
                for i, (c, n, p) in enumerate(NUM['options'])],
               lambda r, i: 'plan_option:' + r['code'])
    sql.insert('community_profile',
               ['single_row_guard', 'name', 'tagline', 'logo_url', 'theme_overrides', 'support_chat_id',
                'legal_disclaimer_invest'],
               [{'single_row_guard': True, 'name': 'АномалиЯ', 'tagline': 'Закрытое сообщество предпринимателей',
                 'logo_url': None, 'theme_overrides': sql.j({}), 'support_chat_id': None,
                 'legal_disclaimer_invest': POOL.get('disclaimer', 'Платформа не является инвестиционной платформой и не гарантирует доходность. Расчёты участники производят напрямую между собой'),
                 '_c': af - 90 * D}],
               lambda r, i: 'community:single')
    sql.insert('app_settings',
               ['single_row_guard', 'demo_premium_mode', 'show_demo_panel', 'auto_moderate_listings',
                'bot_replies_enabled', 'season_starts_at', 'updated_by'],
               [{'single_row_guard': True, 'demo_premium_mode': False, 'show_demo_panel': False,
                 'auto_moderate_listings': True, 'bot_replies_enabled': True,
                 'season_starts_at': ctx['iso'](af - 120 * D), 'updated_by': None, '_c': af - 90 * D}],
               lambda r, i: 'settings:single')


def gen_users(ctx):
    sql, rng, cfg = ctx['sql'], ctx['rng'], ctx['cfg']
    af = ctx['as_of']
    used, users, demo = set(), [], {}
    n = cfg['rows']
    for i in range(n):
        if i < len(DEMO_ACCOUNTS):
            slug, g, first, last, role = DEMO_ACCOUNTS[i]
            name, slug2 = f'{last} {first}', slug
        else:
            name, tr_slug, g, first, last = make_names(rng, used)
            slug = f'u{tr_slug}{i}'
            role = 'R3'
        u = {'idx': i, 'slug': slug, 'name': name, 'gender': g,
             'city': rng.pick(POOL['cities']), 'phone': phone_for(i + 1),
             'id': uid(f'user:{slug}'), 'dir': rng.pick(POOL['directions'])}
        users.append(u)
        if i < len(DEMO_ACCOUNTS):
            demo[slug] = u
    sql.insert('users',
               ['phone', 'display_name', 'avatar_url', 'role_set', 'status', 'blocked_reason', 'last_seen_at', 'deleted_at'],
               [{'phone': u['phone'], 'display_name': u['name'], 'avatar_url': avatar(rng, u['idx']),
                 'role_set': ['R4'] if u['slug'] == 'demo_admin' else ['R3'], 'status': 'active',
                 'blocked_reason': None, 'last_seen_at': ctx['iso'](af - rng.i(1, 40) * H), 'deleted_at': None,
                 '_c': af - rng.i(30, 200) * D} for u in users],
               lambda r, i: 'user:' + users[i]['slug'])
    sql.insert('profiles',
               ['user_id', 'bio', 'city', 'gender', 'direction', 'interests', 'links', 'onboarding_completed',
                'onboarding_step', 'kyc_status', 'kyc_steps', 'kyc_provider_ref', 'verified_at',
                'feed_filter_presets', 'notification_prefs', 'privacy'],
               [{'user_id': u['id'], 'bio': f"{u['dir']}. {u['city']}. Ищу партнёров и здоровые сделки.",
                 'city': u['city'], 'gender': u['gender'], 'direction': u['dir'],
                 'interests': rng.sample(POOL['interests'], rng.i(3, 8)), 'links': sql.j([{'type': 'telegram', 'url': f'https://t.me/{u["slug"]}'}]),
                 'onboarding_completed': True, 'onboarding_step': 3,
                 'kyc_status': 'verified' if u['slug'] in ('demo_investor', 'demo_author') else rng.pick(['none', 'in_progress', 'verified', 'verified']),
                 'kyc_steps': sql.j({'passport': 'done', 'photo': 'done', 'selfie': 'done', 'system': 'done'}),
                 'kyc_provider_ref': None, 'verified_at': ctx['iso'](af - 60 * D),
                 'feed_filter_presets': sql.j({}), 'notification_prefs': sql.j({'likes_comments': True, 'chats': True, 'challenges': True, 'broadcast': True}),
                 'privacy': sql.j({'profile_visibility': 'all', 'calendar_visibility': 'all'}),
                 '_c': af - rng.i(30, 200) * D} for u in users],
               lambda r, i: 'profile:' + users[i]['slug'])
    ctx['users'], ctx['demo'] = users, demo
