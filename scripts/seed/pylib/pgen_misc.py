# -*- coding: utf-8 -*-
"""Чаты и сообщения (окно свежести ≤6ч ТЗ-A07-L05), календарь, уведомления, view_events,
payments_demo, entitlements демо-пользователей, модерация и жалобы."""
from pdata import POOL
from pcore import uid, D, H


def gen_chats(ctx):
    sql, rng, af = ctx['sql'], ctx['rng'], ctx['as_of']
    users = ctx['users']
    specs = [('direct', 15), ('group', 5), ('project', 5), ('contract', 5), ('support', 1)]
    chats, msgs, all_members = [], [], []
    mi = 0
    for typ, cnt in specs:
        for c in range(cnt):
            if typ == 'direct':
                a, b = rng.sample(users, 2)
                members = [a, b]
                title = None
                linked_p = linked_c = None
            elif typ == 'support':
                members = [ctx['demo'].get('demo_blogger', users[2])] + rng.sample(users, 2)
                title, linked_p, linked_c = 'Поддержка АномалиЯ', None, None
            else:
                base = ctx['projects'][c % len(ctx['projects'])] if typ == 'project' else None
                members = ([base['author']] if base else []) + rng.sample([u for u in users], rng.i(3, 6))
                seen = set()
                members = [m for m in members if not (m['id'] in seen or seen.add(m['id']))]
                title = f'Проект: {base["title"][:40]}' if base else f'Группа {c+1}'
                linked_p = uid(f"project:{base['idx']}") if base else None
                linked_c = uid(f'contract:{c}') if typ == 'contract' and c < 12 else None
            all_members.append(members)
            cid = uid(f'chat:{typ}:{c}')
            n_msg = rng.i(6, 22)
            last_ts = af - rng.i(20, 6 * 60 - 20) * 60000      # последний диалог ≤6 ч назад
            step = max(1, int((last_ts - (af - 9 * D)) / max(n_msg, 1) / 60000)) * 60000
            ts = last_ts - n_msg * step
            chats.append({'type': typ, 'title': title, 'avatar_url': None, 'linked_project_id': linked_p,
                          'linked_contract_id': linked_c, 'visibility': 'closed' if typ in ('project', 'contract') else 'open',
                          'pinned_context': sql.j({'kind': 'project', 'title': title or '', 'amount': 0, 'status': 'collecting'}) if typ == 'project' else sql.j({}),
                          'created_by': members[0]['id'], 'last_message_at': ctx['iso'](last_ts), '_c': af - 20 * D, '_cid': cid})
            for k in range(n_msg):
                t = min(ts + k * step + rng.i(0, 40) * 60000, last_ts)
                sender = rng.choice(members)
                kind = 'system' if k == 0 else 'text'
                msgs.append({'chat_id': cid, 'sender_id': sender['id'] if kind == 'text' else None, 'kind': kind,
                             'body': 'Группа создана' if kind == 'system' else rng.choice(POOL['messages']),
                             'media_url': None, 'system_payload': sql.j({'text': 'Группа создана'}) if kind == 'system' else sql.j({}),
                             'read_by': [m['id'] for m in members if rng.chance(0.6)], 'delivered_at': ctx['iso'](t + 2000),
                             'client_ref': f'seed-m{mi}', '_c': t})
                mi += 1
    sql.insert('chats', ['type', 'title', 'avatar_url', 'linked_project_id', 'linked_contract_id', 'visibility',
                         'pinned_context', 'created_by', 'last_message_at'], chats, lambda r, i: r['_cid'])
    mem_rows = []
    for c, members in zip(chats, all_members):
        for j, m in enumerate(members):
            mem_rows.append({'chat_id': c['_cid'], 'user_id': m['id'], 'role': 'admin' if j == 0 else 'member',
                             'joined_at': c['_c'], 'muted_until': None, '_c': c['_c']})
    sql.insert('chat_members', ['chat_id', 'user_id', 'role', 'joined_at', 'muted_until'], mem_rows,
               lambda r, i: f"cm:{r['chat_id']}:{r['user_id']}")
    sql.insert('messages', ['chat_id', 'sender_id', 'kind', 'body', 'media_url', 'system_payload', 'read_by',
                            'delivered_at', 'client_ref'], msgs, lambda r, i: f'msg:{i}')
    ctx['msg_total'] = len(msgs)
    return chats


def gen_rest(ctx):
    sql, rng, af = ctx['sql'], ctx['rng'], ctx['as_of']
    users, demo = ctx['users'], ctx['demo']
    # entitlements: у части пользователей активные подписки (демо-кнопка premium_toggle опирается на app_settings)
    er = []
    for u in rng.sample(users, max(10, len(users) // 3)):
        plan = rng.choice(['start', 'growth', 'syndicate'])
        keys = {'start': ['premium_content', 'project_financials', 'project_private_chat'],
                'growth': ['premium_content', 'project_financials', 'project_private_chat', 'project_documents_premium', 'contract_full_terms', 'ten_private_stats'],
                'syndicate': [f[0] for f in __import__('pcore').FEATURES]}[plan]
        st = af - rng.i(5, 28) * D
        er.append({'user_id': u['id'], 'kind': 'subscription_plan', 'ref_id': uid('plan:' + plan), 'feature_keys': keys,
                   'status': 'active', 'starts_at': ctx['iso'](st), 'expires_at': ctx['iso'](st + 30 * D),
                   'granted_by': 'self_purchase', 'amount_snapshot': {'start': 3900, 'growth': 7900, 'syndicate': 14900}[plan],
                   'revoked_at': None, '_c': st})
    sql.insert('entitlements', ['user_id', 'kind', 'ref_id', 'feature_keys', 'status', 'starts_at', 'expires_at',
                                'granted_by', 'amount_snapshot', 'revoked_at'], er, lambda r, i: f'ent:{i}')
    # payments_demo под каждую выдачу (журнал после успеха, воронка A05 не врёт)
    pay = [{'user_id': e['user_id'], 'plan_code': None, 'option_code': None, 'period': 'month',
            'amount': e['amount_snapshot'], 'status': 'simulated', 'simulated_at': e['starts_at'], '_c': e['_c']} for e in er]
    sql.insert('payments_demo', ['user_id', 'plan_code', 'option_code', 'period', 'amount', 'status', 'simulated_at'],
               pay, lambda r, i: f'pay:{i}')
    # view_events: воронка E71→E72 с хвостом конверсии по 90 дням (D3-N05)
    ve = []
    screens = ['E71'] * 10 + ['E72'] * 4 + ['E49'] * 3 + ['E43'] * 2 + ['E42'] * 2
    for i in range(max(300, len(users) * 6)):
        u = rng.choice(users)
        ve.append({'user_id': u['id'], 'screen': rng.choice(screens), 'at': ctx['iso'](af - rng.i(1, 90) * D), '_c': af - rng.i(1, 90) * D})
    sql.insert('view_events', ['user_id', 'screen', 'at'], ve, lambda r, i: f've:{i}')
    # календарь: 5–8 будущих в окне 14 дней, остальные прошедшие
    evr, epr = [], []
    n_ev = max(32, int(len(users) * 0.6))
    for i in range(n_ev):
        owner = rng.choice(users)
        future = i < 7
        st_ts = af + rng.i(2, 14 * 24) * H if future else af - rng.i(1, 60) * D
        evr.append({'owner_id': owner['id'], 'title': rng.choice(['Разбор финмодели', 'Завтрак десятка', 'Питч-вечер', 'Созвон по сделке', 'Дедлайн сбора']),
                    'type': rng.choice(['meeting', 'call', 'dinner', 'event', 'deadline']), 'starts_at': ctx['iso'](st_ts),
                    'ends_at': ctx['iso'](st_ts + rng.i(1, 3) * H), 'all_day': False,
                    'location': rng.choice(['Москва, Пресня 12', 'Онлайн', 'Казань, Кремлёвская 1']), 'is_online': rng.chance(0.4),
                    'description': None, 'project_id': None, 'business_id': None, 'visibility': 'public', 'cancelled_at': None, '_c': st_ts})
        for u in rng.sample(users, rng.i(2, 6)):
            resp = rng.choice(['going', 'going', 'invited', 'not_going'])
            epr.append({'event_id': uid(f'cal:{i}'), 'user_id': u['id'], 'response': resp,
                        'responded_at': ctx['iso'](st_ts - rng.i(1, 72) * H) if resp != 'invited' else None, '_c': st_ts - D})
    sql.insert('events_calendar', ['owner_id', 'title', 'type', 'starts_at', 'ends_at', 'all_day', 'location',
                                   'is_online', 'description', 'project_id', 'business_id', 'visibility', 'cancelled_at'],
               evr, lambda r, i: f'cal:{i}')
    sql.insert('event_participants', ['event_id', 'user_id', 'response', 'responded_at'], epr,
               lambda r, i: f"ep:{r['event_id']}:{r['user_id']}")
    # уведомления ролевых аккаунтов
    nr = []
    types = [('like', 'E13?post='), ('comment', 'E13?post='), ('challenge', 'E51'), ('application', 'E44'), ('broadcast', 'E10')]
    for slug, u in demo.items():
        for j, (tp, link) in enumerate(types):
            nr.append({'user_id': u['id'], 'type': tp, 'payload': sql.j({'deep_link': link, 'title': 'Событие', 'body': 'Откройте детали в приложении'}),
                       'read_at': None if j % 2 else ctx['iso'](af - rng.i(1, 48) * H), 'actor_id': rng.choice(users)['id'], '_c': af - rng.i(1, 72) * H})
    sql.insert('notifications', ['user_id', 'type', 'payload', 'read_at', 'actor_id'], nr, lambda r, i: f'notif:{i}')
    # модерация: очередь pending под посты/листинги + жалобы
    mq = []
    posts_ids = [uid(f'post:{i}') for i in range(0, 8)]
    for i, pid in enumerate(posts_ids[:6]):
        mq.append({'item_type': 'post', 'item_id': pid, 'source': 'manual', 'status': 'pending', 'ai_verdict': None,
                   'reviewer_id': None, 'decision_note': None, 'decided_at': None, '_c': af - rng.i(1, 5) * D})
    for i in range(2):
        mq.append({'item_type': 'listing_project', 'item_id': uid(f'project:{i}'), 'source': 'manual', 'status': 'pending',
                   'ai_verdict': None, 'reviewer_id': None, 'decision_note': None, 'decided_at': None, '_c': af - rng.i(1, 5) * D})
    sql.insert('moderation_queue', ['item_type', 'item_id', 'source', 'status', 'ai_verdict', 'reviewer_id', 'decision_note', 'decided_at'],
               mq, lambda r, i: f"mq:{r['item_type']}:{r['item_id']}")
    rep = []
    admin = demo.get('demo_admin', users[3])
    for i in range(3):
        rep.append({'reporter_id': rng.choice(users)['id'], 'target_type': 'post', 'target_id': uid(f'post:{i}'),
                    'reason_code': rng.choice(['spam', 'misleading', 'rules_violation']), 'comment': None,
                    'status': 'open', 'resolved_by': None, 'resolved_at': None, '_c': af - rng.i(1, 4) * D})
    sql.insert('reports', ['reporter_id', 'target_type', 'target_id', 'reason_code', 'comment', 'status', 'resolved_by', 'resolved_at'],
               rep, lambda r, i: f'rep:{i}')
    # bot_replies — заготовки автответов поддержки
    sql.insert('bot_replies', ['pattern_hint', 'reply_text', 'delay_ms', 'scope', 'active'],
               [{'pattern_hint': None, 'reply_text': t, 'delay_ms': rng.i(2000, 5000), 'scope': 'support', 'active': True, '_c': af - 90 * D}
                for t in POOL['bot_replies']], lambda r, i: f'bot:{i}')
