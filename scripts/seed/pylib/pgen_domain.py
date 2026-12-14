# -*- coding: utf-8 -*-
"""Проекты (+участники, метрики, документы) и контракты-займы (+отклики, события).
Все суммы/ставки — в CHECK-диапазонах канона; цели осмысленны (ТЗ-SYN-07)."""
from pdata import POOL
from pcore import NUM, D, H, uid


def gen_projects(ctx):
    sql, rng, cfg = ctx['sql'], ctx['rng'], ctx['cfg']
    af, users = ctx['as_of'], ctx['users']
    n = max(12, min(15, int(cfg['rows'] / 4)))
    statuses = ['collecting'] * 9 + ['funded', 'running', 'completed', 'moderating', 'rejected']
    author_demo = ctx['demo'].get('demo_author', users[1])
    titles = list(POOL['project_titles'])
    rng.shuffle(titles)
    biz_pool = getattr(ctx, 'biz_ids', None) or []
    projects = []
    for i in range(n):
        st = statuses[i % len(statuses)]
        author = author_demo if i == 0 else rng.pick(users)
        raise_amt = rng.i(NUM['raise_min'] // 50000, NUM['raise_max'] // 50000) * 50000
        ticket = rng.i(NUM['ticket_min'] // 10000, min(NUM['ticket_max'], raise_amt // 5) // 10000) * 10000
        listed = af - rng.i(1, 25) * D
        raised = 0 if st in ('draft', 'moderating', 'rejected') else (
            raise_amt if st in ('funded', 'running', 'completed') else rng.i(int(raise_amt * .2), int(raise_amt * .85)))
        projects.append({'idx': i, 'status': st, 'author': author, 'raise': raise_amt, 'raised': raised,
                         'ticket': ticket,
                         'title': titles[i % len(titles)],
                         'listed': listed,
                         'term': rng.i(*NUM['term_months']),
                         'ret': round(rng.f(*NUM['ret_pct']), 2)})
    sql.insert('projects',
               ['author_id', 'business_id', 'title', 'cover_url', 'description', 'sector', 'raise_amount',
                'raised_amount', 'min_ticket', 'term_months', 'expected_return_pct', 'risks', 'collateral',
                'slots_total', 'status', 'reject_reason', 'listed_at'],
               [{'author_id': p['author']['id'], 'business_id': None, 'title': p['title'],
                 'cover_url': f"{POOL['storage_base']}/covers/p{p['idx']:02d}.jpg",
                 'description': f"{p['title']}. Привлекаем {p['raise']:,} ₽ на {p['term']} мес. Ожидаемая доходность {p['ret']}% годовых — расчётный показатель автора, не гарантия. Целевое использование: {rng.pick(POOL['purposes']).lower()}.".replace(',', ' '),
                 'sector': rng.pick(POOL['industries']), 'raise_amount': p['raise'], 'raised_amount': p['raised'],
                 'min_ticket': p['ticket'], 'term_months': p['term'], 'expected_return_pct': p['ret'],
                 'risks': sql.j(rng.sample(POOL['risks'], 2)), 'collateral': rng.pick([None, 'Оборудование в залоге', 'Поручительство участников']),
                 'slots_total': rng.i(5, 10), 'status': p['status'],
                 'reject_reason': 'Недостаточно данных о юнит-экономике' if p['status'] == 'rejected' else None,
                 'listed_at': ctx['iso'](p['listed']) if p['status'] not in ('moderating',) else None,
                 '_c': p['listed']} for p in projects],
               lambda r, i: f'project:{i}')
    ctx['projects'] = projects
    from pcore import uid as _uid
    ctx['project_ids_pool'] = [_uid(f"project:{p['idx']}") for p in projects]
    # участники: автор (role=author, signed) + инвесторы; 2–3 requested для показа подтверждения
    prows, req_left = [], 2 + rng.i(0, 1)
    for p in projects:
        pid = uid_key(p['idx'])
        prows.append({'project_id': pid, 'user_id': p['author']['id'], 'role': 'author', 'amount': 0,
                      'share_pct': None, 'status': 'signed', 'decision_note': None, 'decided_by': None,
                      'decided_at': ctx['iso'](p['listed']), 'signed_at': ctx['iso'](p['listed']), '_c': p['listed']})
        if p['status'] in ('moderating', 'rejected'):
            continue
        inv = rng.sample([u for u in users if u['id'] != p['author']['id']], rng.i(2, 5))
        share_used = 0.0
        for k, u in enumerate(inv):
            requested = req_left > 0 and p['status'] == 'collecting' and k == len(inv) - 1
            if requested:
                req_left -= 1
            st = 'requested' if requested else rng.pick(['approved', 'signed', 'signed', 'topped_up'])
            lo_t = max(1, p['ticket'] // 10000)
            hi_t = max(lo_t, p['raise'] // 200000)
            amt = rng.i(lo_t, hi_t) * 10000
            share = round(min(rng.f(2, 12), 100 - share_used), 2)
            share_used += share
            prows.append({'project_id': pid, 'user_id': u['id'], 'role': 'investor', 'amount': amt,
                          'share_pct': share, 'status': st, 'decision_note': None,
                          'decided_by': p['author']['id'] if st != 'requested' else None,
                          'decided_at': ctx['iso'](p['listed'] + rng.i(1, 72) * H) if st != 'requested' else None,
                          'signed_at': ctx['iso'](p['listed'] + rng.i(24, 120) * H) if st in ('signed', 'topped_up') else None,
                          '_c': p['listed'] + rng.i(1, 72) * H})
    sql.insert('project_participants',
               ['project_id', 'user_id', 'role', 'amount', 'share_pct', 'status', 'decision_note', 'decided_by', 'decided_at', 'signed_at'],
               prows, lambda r, i: f"pp:{r['project_id']}:{r['user_id']}")
    # метрики и документы витринных проектов
    mrows, drows = [], []
    for p in projects[:10]:
        pid = uid_key(p['idx'])
        for s, nm in enumerate(['Выручка', 'Клиенты', 'Команда']):
            mrows.append({'project_id': pid, 'name': nm, 'plan': f'{rng.i(2, 60)} млн ₽', 'fact': f'{rng.i(1, 55)} млн ₽', 'sort_order': s, '_c': p['listed']})
        for s, (dt, ttl) in enumerate([('offer', 'Оферта участия'), ('agreement', 'Договор инвестиций'), ('report', 'Отчёт за квартал')]):
            if dt == 'report' and p['status'] not in ('running', 'completed'):
                continue
            drows.append({'project_id': pid, 'doc_type': dt, 'title': f'{ttl} — {p["title"][:40]}',
                          'file_url': f"{POOL['storage_base']}/docs/{p['idx']}-{dt}.pdf",
                          'size_bytes': rng.i(80_000, 4_000_000), 'is_premium': s > 0, 'for_user_id': None, '_c': p['listed']})
    sql.insert('project_metrics', ['project_id', 'name', 'plan', 'fact', 'sort_order'], mrows,
               lambda r, i: f"pm:{r['project_id']}:{r['name']}")
    sql.insert('project_documents', ['project_id', 'doc_type', 'title', 'file_url', 'size_bytes', 'is_premium', 'for_user_id'],
               drows, lambda r, i: f"pd:{r['project_id']}:{r['title']}")


def uid_key(i):
    from pcore import uid
    return uid(f'project:{i}')


def gen_contracts(ctx):
    sql, rng, cfg = ctx['sql'], ctx['rng'], ctx['cfg']
    af, users = ctx['as_of'], ctx['users']
    n = max(12, min(15, int(cfg['rows'] / 4)))
    sts = ['draft', 'proposed', 'proposed', 'signed', 'signed', 'active', 'active', 'active', 'completed', 'completed', 'overdue', 'proposed']
    demo_author = ctx['demo'].get('demo_author', users[1])
    rows, offers, evs, pub_ts = [], [], [], {}
    for i in range(n):
        st = sts[i % len(sts)]
        borrower = demo_author if (st == 'draft' or i == 0) else rng.pick(users)
        lender = None if st in ('draft', 'proposed') else rng.pick([u for u in users if u['id'] != borrower['id']])
        amt = rng.i(NUM['loan_min'] // 10000, NUM['loan_max'] // 10000) * 10000
        days = rng.i(max(15, NUM['loan_days'][0]), min(180, NUM['loan_days'][1]))
        rate = round(rng.f(*NUM['rate']), 2)
        overpay = round(amt * rate / 100 * days / 365)
        coll = rng.choice(['none', 'none', 'surety', 'pledge', 'personal'])
        guar = None if coll != 'surety' else rng.pick([u for u in users if u['id'] not in (borrower['id'], lender and lender['id'])])
        pub = af - rng.i(2, 40) * D
        sb = ctx['iso'](pub + rng.i(24, 96) * H) if st not in ('draft', 'proposed') else None
        sl = ctx['iso'](pub + rng.i(97, 140) * H) if st not in ('draft', 'proposed') else None
        due_ts = pub + (days + (120 if st == 'overdue' else 0)) * D
        pub_ts[i] = pub
        rows.append({'code': f'AN-2026-{i+1:03d}', 'borrower_id': borrower['id'],
                     'lender_id': lender['id'] if lender else None, 'guarantor_id': guar,
                     'amount': amt, 'term_days': days, 'rate_pct': rate, 'overpay': overpay,
                     'total_due': amt + overpay, 'schedule': rng.pick(['end_of_term', 'end_of_term', 'monthly']),
                     'purpose': rng.pick(POOL['purposes']), 'conditions': None,
                     'collateral_type': coll, 'collateral_detail': 'Оборудование цеха по акту' if coll == 'pledge' else None,
                     'due_date': ctx['ddate'](due_ts), 'status': st, 'is_public': st == 'proposed',
                     'signed_at_borrower': sb, 'signed_at_lender': sl,
                     'borrower_rating': round(rng.f(3.2, 5.0), 2), 'published_at': ctx['iso'](pub), '_c': pub})
        seq = [('draft', 'proposed')] + ([('proposed', 'signed')] if st not in ('draft', 'proposed') else []) \
              + ([('signed', 'active')] if st in ('active', 'completed', 'overdue') else []) \
              + ([('active', st)] if st in ('completed', 'overdue') else [])
        ts = pub
        for a, b in seq:
            ts += rng.i(24, 240) * H
            evs.append({'contract_id': uid(f'contract:{i}'), 'from_status': a, 'to_status': b,
                        'actor_id': borrower['id'], 'note': 'Переход по регламенту сделки', 'event_date': ctx['iso'](ts), '_c': ts})
    sql.insert('contracts',
               ['code', 'borrower_id', 'lender_id', 'guarantor_id', 'amount', 'term_days', 'rate_pct', 'overpay',
                'total_due', 'schedule', 'purpose', 'conditions', 'collateral_type', 'collateral_detail',
                'due_date', 'status', 'is_public', 'signed_at_borrower', 'signed_at_lender', 'borrower_rating', 'published_at'],
               rows, lambda r, i: f'contract:{i}')
    ctx['contract_ids_pool'] = [f"contract:{i}" for i in range(n)]
    oi = 0
    for i in range(n):
        st = sts[i % len(sts)]
        if st not in ('proposed', 'signed', 'active', 'completed', 'overdue'):
            continue
        cid = uid(f'contract:{i}')
        cand = rng.sample([u for u in users], rng.i(1, 2))
        for j, u in enumerate(cand):
            accepted = st != 'proposed' and j == 0
            offers.append({'contract_id': cid, 'lender_id': u['id'], 'amount_offered': rows[i]['amount'],
                           'message': 'Готов профинансировать по вашим условиям', 'status': 'accepted' if accepted else 'pending',
                           'decided_at': None if not accepted else rows[i]['published_at'], '_c': pub_ts[i]})
            oi += 1
    sql.insert('contract_offers', ['contract_id', 'lender_id', 'amount_offered', 'message', 'status', 'decided_at'],
               offers, lambda r, i: f"co:{r['contract_id']}:{r['lender_id']}")
    sql.insert('contract_events', ['contract_id', 'from_status', 'to_status', 'actor_id', 'note', 'event_date'],
               evs, lambda r, i: f"ce:{r['contract_id']}:{r['to_status']}:{i}")
