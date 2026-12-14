# -*- coding: utf-8 -*-
"""Ratings (3 периода × десятки), challenges, challenge_progress, awards, ten_invites."""
from pdata import POOL
from pcore import uid, D, H


def gen_ratings(ctx):
    sql, rng, af = ctx['sql'], ctx['rng'], ctx['as_of']
    tens, agg = ctx['tens'], ctx['ten_agg']
    # сезонные баллы по корзинам (breakdown ?& 4 ключа; Σ breakdown = total; R-4: season total = tens.season_points)
    rows = []
    for ti, t in enumerate(tens):
        a = agg[ti]
        bd = {'deals': a['by_kind'].get('deal', 0), 'learning': a['by_kind'].get('learning', 0),
              'activity': a['by_kind'].get('challenge', 0), 'revenue': 0}
        rows.append(('season', t['id'], sum(bd.values()), bd))
        rows.append(('month', t['id'], a['mpts'], dict(a['mbd'])))
        rows.append(('week', t['id'], a['wpts'], dict(a['wbd'])))
    out = []
    for period in ('week', 'month', 'season'):
        sub = [r for r in rows if r[0] == period]
        # TIE-BREAK (D3-N11): total DESC → revenue DESC → subject_id ASC (uuid стабилен)
        sub.sort(key=lambda r: (-r[2], -r[3]['revenue'], r[1]))
        dense_pos, prev_key, prev_pos = 1, None, 0
        for pos_i, r in enumerate(sub, 1):
            key = (r[2], r[3]['revenue'])
            if prev_key is not None and key != prev_key:
                dense_pos = pos_i
            prev_key = key
            out.append({'period': period, 'subject_type': 'ten', 'subject_id': r[1], 'total_points': max(r[2], 0),
                        'breakdown': sql.j({k: int(v) for k, v in r[3].items()}), 'position': dense_pos,
                        'computed_at': ctx['iso'](af - 10 * 60000), '_c': af - 10 * 60000})
            prev_pos = dense_pos
    sql.insert('ratings', ['period', 'subject_type', 'subject_id', 'total_points', 'breakdown', 'position', 'computed_at'],
               out, lambda r, i: f"rating:{r['period']}:{r['subject_id']}")


def gen_challenges(ctx):
    sql, rng, af = ctx['sql'], ctx['rng'], ctx['as_of']
    tens, members, agg = ctx['tens'], ctx['ten_members'], ctx['ten_agg']
    specs = [
        ('Спринт сделок: неделя на максимум', 'active', 7, -3, 600),
        ('Февральский марафон знаний', 'upcoming', 21, 4, 1200),
        ('Осенний кубок выручки', 'finished', 30, -60, 1000),
        ('Челлендж нетворкинга', 'finished', 14, -35, 400),
    ]
    ch_ids, chrows = [], []
    for i, (title, st, dur, off_days, target) in enumerate(specs):
        starts = af + off_days * D
        ends = starts + dur * D
        cid = uid(f'challenge:{i}')
        ch_ids.append((cid, st, target, starts, ends))
        chrows.append({'title': title, 'description': f'{title}. Побеждает десятка, набравшая первой цель по результативным событиям.',
                       'rules': sql.j({'target_points': target}), 'starts_at': ctx['iso'](starts), 'ends_at': ctx['iso'](ends),
                       'scoring': sql.j({'deal': 80, 'course': 40, 'post': 5, 'meeting': 20}),
                       'prize': f'Призовой фонд витрины {rng.i(10, 30) * 10} 000 ₽ (имитация, не выплата)',
                       'status': st, 'scope': 'ten', '_c': starts})
    sql.insert('challenges', ['title', 'description', 'rules', 'starts_at', 'ends_at', 'scoring', 'prize', 'status', 'scope'],
               chrows, lambda r, i: f'challenge:{i}')
    # прогресс: агрегат десятки (user NULL) = Σ challenge-событий в окне челленджа
    prow = []
    for cid, st, target, s0, e0 in ch_ids:
        for ti, t in enumerate(tens):
            pts = agg[ti]['by_kind'].get('challenge', 0) if st == 'active' else rng.i(int(target * .3), target)
            prow.append({'challenge_id': cid, 'ten_id': t['id'], 'user_id': None, 'points': pts, '_c': s0 + D})
    # личный прогресс инвестора в активном челлендже ≈70% цели (D3-N14 «вау»-кадр)
    inv = ctx['demo'].get('demo_investor')
    if inv:
        act = ch_ids[0]
        prow.append({'challenge_id': act[0], 'ten_id': tens[0]['id'], 'user_id': inv['id'],
                     'points': int(act[2] * 0.7), '_c': af - 2 * D})
    sql.insert('challenge_progress', ['challenge_id', 'ten_id', 'user_id', 'points'], prow,
               lambda r, i: f"cp:{r['challenge_id']}:{r['ten_id']}:{r['user_id'] or 'team'}")
    # награды завершённых сезонов: подиум по season-рейтингу
    aw = []
    for place in (1, 2, 3):
        lead = sorted([(agg[ti]['total'], t) for ti, t in enumerate(tens)], key=lambda x: (-x[0], x[1]['id']))[place - 1]
        aw.append({'season': 'S01', 'place': place, 'subject_type': 'ten', 'subject_id': lead[1]['id'],
                   'prize_title': f'Золото сезона S01 — место {place}', '_c': af - 45 * D})
    sql.insert('awards', ['season', 'place', 'subject_type', 'subject_id', 'prize_title'], aw,
               lambda r, i: f"award:{r['season']}:{r['place']}")
    # приглашения: 2 pending к demo_blogger (не состоит в этих десятках) + пара принятых
    iv, blogger = [], ctx['demo'].get('demo_blogger')
    free_tens = [t for t in tens if blogger and all(m['id'] != blogger['id'] for m in ctx['ten_members'][t['idx']])]
    for i, t in enumerate(free_tens[:2]):
        cap = ctx['ten_members'][t['idx']][0]
        iv.append({'ten_id': t['id'], 'from_user_id': cap['id'], 'to_user_id': blogger['id'], 'status': 'pending',
                   'expires_at': ctx['iso'](af + 5 * D), 'responded_at': None, '_c': af - 2 * D})
    sql.insert('ten_invites', ['ten_id', 'from_user_id', 'to_user_id', 'status', 'expires_at', 'responded_at'], iv,
               lambda r, i: f"tinv:{r['ten_id']}:{r['to_user_id']}:{i}")
