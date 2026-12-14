# -*- coding: utf-8 -*-
"""Десятки → составы → ten_events → агрегаты → ratings.
R-1/D3-N04: сезонные и личные баллы ПЕРЕСЧИТЫВАЮТСЯ из ten_events до вставки tens/ten_members.
D3-N06: у витринных десяток ≥8 результативных событий за 7 суток и ≥20 за 30.
D3-N11: сортировка рейтинга total DESC → revenue DESC → subject_id (третий ключ — uuid)."""
from pdata import POOL
from pcore import uid, D, H

KIND_PTS = {'deal': 80, 'learning': 40, 'challenge': 40, 'member_join': None}
KIND_TITLE = {'deal': 'Сделка закрыта участником', 'learning': 'Курс пройден до конца',
              'challenge': 'Выполнение челленджа', 'member_join': 'Участник присоединился'}


def gen_tens(ctx):
    sql, rng, cfg = ctx['sql'], ctx['rng'], ctx['cfg']
    af, users = ctx['as_of'], ctx['users']
    n_ten = max(5, min(7, int(cfg['rows'] / 10) + 4))
    names = list(POOL['ten_names'])[:n_ten]
    colors = ['#C9A227', '#3E7BFA', '#2FBF71', '#B14BE0', '#E05B4B', '#2AA8C4', '#D97BC4']
    tens = [{'idx': i, 'name': nm, 'id': uid(f'ten:{i}'), 'color': colors[i % len(colors)]} for i, nm in enumerate(names)]
    pool = [u for u in users if u['slug'] != 'demo_admin']
    # витрина: полная 10/10 и 7/10; при малом --rows квоты урезаются размером пула (защита от выгорания)
    cap = max(4, len(pool))
    quotas = [min(10, cap), min(7, max(4, cap - 2))] + [rng.i(min(4, cap), min(9, cap)) for _ in range(max(0, n_ten - 2))]
    demo_slots = {'demo_investor': 0, 'demo_author': 1, 'demo_blogger': 2}   # N14: инвестор и автор в разных десятках
    # множественное членство в Э1 не запрещено (unique только (ten_id,user_id)); ротация по кругу даёт
    # разные составы без выгорания пула на малых --rows
    members, cursor = {}, 0
    for ti, q in enumerate(quotas):
        ms = []
        for slug, tix in demo_slots.items():
            if tix == ti and slug in ctx['demo']:
                ms.append(ctx['demo'][slug])
        guard = 0
        while len(ms) < min(q, len(pool)) and guard < len(pool) * 3:
            guard += 1
            u = pool[cursor % len(pool)]
            cursor += 1
            if any(m['id'] == u['id'] for m in ms):
                continue
            ms.append(u)
        members[ti] = ms
    # ── ten_events: единственный источник баллов (R-1) ─────────────────────
    ev_rows, agg = [], {ti: {'total': 0, 'by_kind': {}, 'per_user': {}, 'week': 0, 'month': 0,
                             'wpts': 0, 'mpts': 0, 'wbd': {'deals': 0, 'learning': 0, 'activity': 0, 'revenue': 0},
                             'mbd': {'deals': 0, 'learning': 0, 'activity': 0, 'revenue': 0}} for ti in range(n_ten)}
    seq = 0
    for ti in range(n_ten):
        showcase = ti < 2
        n_ev = rng.i(34, 44) if showcase else rng.i(12, 26)
        forced_week, forced_month = (8, 22) if showcase else (2, 6)
        for e in range(n_ev):
            kind = rng.choice(['deal', 'deal', 'learning', 'learning', 'challenge', 'member_join'])
            pts = KIND_PTS[kind]
            if e < forced_week:
                ts = af - rng.i(1, 7 * 24 - 1) * H
            elif e < forced_month:
                ts = af - rng.i(7 * 24 + 1, 30 * 24) * H
            else:
                ts = af - rng.i(31, 120) * D
            who = rng.choice(members[ti])
            ev_rows.append({'ten_id': tens[ti]['id'], 'kind': kind, 'title': f'{KIND_TITLE[kind]} — {who["name"]}',
                            'points_delta': pts, 'user_id': who['id'], 'event_date': ctx['iso'](ts), '_c': ts,
                            '_k': kind, '_p': pts, '_ti': ti, '_ts': ts})
            seq += 1
    for r in ev_rows:
        a = agg[r['_ti']]
        if r['_p']:
            a['total'] += r['_p']
            a['by_kind'][r['_k']] = a['by_kind'].get(r['_k'], 0) + r['_p']
            a['per_user'][r['user_id']] = a['per_user'].get(r['user_id'], 0) + r['_p']
        bucket = {'deal': 'deals', 'learning': 'learning', 'challenge': 'activity'}.get(r['_k'])
        if r['_ts'] > af - 7 * D:
            a['week'] += 1
            if r['_p']:
                a['wpts'] += r['_p']
                a['wbd'][bucket] += r['_p']
        if r['_ts'] > af - 30 * D:
            a['month'] += 1
            if r['_p']:
                a['mpts'] += r['_p']
                a['mbd'][bucket] += r['_p']
    sql.insert('tens', ['name', 'emblem_url', 'color', 'clan_id', 'bio', 'season_points', 'metrics',
                        'is_private_stats', 'captain_user_id'],
               [{'name': t['name'], 'emblem_url': f"{POOL['storage_base']}/emblems/t{t['idx']}.png",
                 'color': t['color'], 'clan_id': None,
                 'bio': f'Десяток «{t["name"]}»: вместе закрываем сделки и растим выручку.',
                 'season_points': agg[t['idx']]['total'],
                 'metrics': sql.j({'revenue': rng.i(4, 42) * 100_000, 'deals': rng.i(3, 18),
                                   'learning': rng.i(4, 25), 'followers_growth': rng.i(2, 14)}),
                 'is_private_stats': True, 'captain_user_id': members[t['idx']][0]['id'],
                 '_c': af - rng.i(60, 180) * D} for t in tens],
               lambda r, i: f'ten:{i}')
    mrows = []
    for ti, ms in members.items():
        for k, u in enumerate(ms):
            jt = af - rng.i(30, 150) * D
            mrows.append({'ten_id': tens[ti]['id'], 'user_id': u['id'], 'joined_at': ctx['iso'](jt),
                          'left_at': None, 'personal_points': agg[ti]['per_user'].get(u['id'], 0),
                          'role': 'captain' if k == 0 else 'member', '_c': jt})
    sql.insert('ten_members', ['ten_id', 'user_id', 'joined_at', 'left_at', 'personal_points', 'role'], mrows,
               lambda r, i: f"tm:{r['ten_id']}:{r['user_id']}")
    sql.insert('ten_events', ['ten_id', 'kind', 'title', 'points_delta', 'user_id', 'event_date'],
               [{k: v for k, v in r.items() if not k.startswith('_')} for r in ev_rows], lambda r, i: f'tev:{i}')
    ctx['tens'], ctx['ten_members'], ctx['ten_agg'] = tens, members, agg
    return tens, members
