# -*- coding: utf-8 -*-
"""Валидатор seed.sql без Postgres: парсит INSERT-пачки в памяти и выполняет проверки
из asserts.sql (A01…A22) на распарсенных данных. Используется CI (seed dry-run) и D3 локально."""
import json
import re
import sys
from datetime import datetime, timezone


def parse(sql_text):
    tables = {}
    body = '\n'.join(l for l in sql_text.split('\n') if not l.strip().startswith('--'))
    stmts = re.findall(r'INSERT INTO (\w+) \(([^)]+)\) VALUES\s*(.*?)ON CONFLICT DO NOTHING;', body, re.S)
    for table, cols, vals_blob in stmts:
        cols = [c.strip() for c in cols.split(',')]
        rows = []
        depth = 0
        instr = False
        cur = ''
        i = 0
        while i < len(vals_blob):
            ch = vals_blob[i]
            if instr:
                if ch == "'":
                    if i + 1 < len(vals_blob) and vals_blob[i + 1] == "'":
                        cur += "''"
                        i += 2
                        continue
                    instr = False
                cur += ch
                i += 1
                continue
            if ch == "'":
                instr = True
                cur += ch
                i += 1
                continue
            if ch == '(':
                depth += 1
                if depth == 1:
                    cur = ''
                    i += 1
                    continue
            if ch == ')':
                depth -= 1
                if depth == 0:
                    rows.append(cur)
                    cur = ''
                    i += 1
                    continue
            if depth >= 1:
                cur += ch
            i += 1
        t = tables.setdefault(table, [])
        for r in rows:
            cells = split_cells(r)
            if len(cells) != len(cols):
                raise ValueError(f'{table}: cell count {len(cells)} != cols {len(cols)}')
            norm = {}
            for k, v in zip(cols, cells):
                if v == 'NULL':
                    norm[k] = None
                elif v.endswith('::jsonb'):
                    norm[k] = json.loads(v[:-len('::jsonb')])
                elif v.endswith('::timestamptz'):
                    norm[k] = v[:-len('::timestamptz')]
                elif v.endswith('::varchar[]'):
                    inner = v[len('ARRAY['):-len(']::varchar[]')] if v.startswith('ARRAY[') else ''
                    norm[k] = re.findall(r"'((?:[^']|'')*)'", inner)
                else:
                    norm[k] = v
            t.append(norm)
    return tables


def split_cells(row):
    cells = []
    cur = ''
    instr = False
    depth = 0
    i = 0
    while i < len(row):
        ch = row[i]
        if instr:
            if ch == "'":
                if i + 1 < len(row) and row[i + 1] == "'":
                    cur += "'"
                    i += 2
                    continue
                instr = False
                i += 1
                continue
            cur += ch
            i += 1
            continue
        if ch == "'":
            instr = True
            i += 1
            continue
        if ch in '[(':
            depth += 1
        elif ch in '])':
            depth -= 1
        if ch == ',' and depth == 0:
            cells.append(cur.strip())
            cur = ''
            i += 1
            continue
        cur += ch
        i += 1
    cells.append(cur.strip())
    return cells


def val(v):
    if v == 'NULL':
        return None
    if v in ('true', 'false'):
        return v == 'true'
    m = re.match(r"^'(.*)'::jsonb$", v, re.S)
    if m:
        return json.loads(m.group(1))
    m = re.match(r"^'(.*)'::timestamptz$", v, re.S)
    if m:
        return m.group(1)
    m = re.match(r"^ARRAY\[(.*)\]::varchar\[\]$", v, re.S)
    if m:
        return re.findall(r"'((?:[^']|'')*)'", m.group(1))
    if v == "'{}'::varchar[]":
        return []
    try:
        return int(v)
    except ValueError:
        pass
    try:
        return float(v)
    except ValueError:
        pass
    return v.strip("'")


def ts(s):
    if s is None:
        return None
    return datetime.fromisoformat(s.replace('+00:00', '+00:00')).timestamp() * 1000


def main(path):
    text = open(path, encoding='utf-8').read()
    T = parse(text)
    now_ms = max([ts(r.get('published_at')) or 0 for r in T.get('blog_posts', [])] + [0])
    res = []

    def chk(name, ok, detail=''):
        res.append((name, bool(ok), detail))

    P = {r['id']: r for r in T.get('blog_posts', [])}
    likes_by_post = {}
    for l in T.get('likes', []):
        likes_by_post[l['post_id']] = likes_by_post.get(l['post_id'], 0) + 1
    chk('A01_likes_count_eq_actual', all(int(p['likes_count']) == likes_by_post.get(pid, 0) for pid, p in P.items()))
    com_by_post = {}
    for c in T.get('comments', []):
        if c['status'] == 'active':
            com_by_post[c['post_id']] = com_by_post.get(c['post_id'], 0) + 1
    chk('A02_comments_count_eq_actual', all(int(p['comments_count']) == com_by_post.get(pid, 0) for pid, p in P.items()))
    n_users = max(len(T.get('users', [])), 1)
    like_norm = min(1200, n_users * 20)   # полный пресет: 1200; минимальный (--rows<60): пропорционально
    chk('A03_likes_norm', len(T.get('likes', [])) >= like_norm, f"likes={len(T.get('likes', []))} norm={like_norm}")
    ev_sum, ev_user_sum = {}, {}
    for e in T.get('ten_events', []):
        if e['points_delta'] is not None:
            ev_sum[e['ten_id']] = ev_sum.get(e['ten_id'], 0) + int(e['points_delta'])
            if e['user_id']:
                k = (e['ten_id'], e['user_id'])
                ev_user_sum[k] = ev_user_sum.get(k, 0) + int(e['points_delta'])
    RT = {(r['period'], r['subject_id']): r for r in T.get('ratings', [])}
    chk('A04_ratings_season_eq_events', all(int(RT[('season', t['id'])]['total_points']) == ev_sum.get(t['id'], 0) for t in T.get('tens', []) if ('season', t['id']) in RT))
    chk('A05_tens_season_eq_events', all(int(t['season_points']) == ev_sum.get(t['id'], 0) for t in T.get('tens', [])))
    chk('A06_R4_cross', all(int(RT[('season', t['id'])]['total_points']) == int(t['season_points']) for t in T.get('tens', []) if ('season', t['id']) in RT))
    chk('A07_personal_points_eq_events', all(int(m['personal_points']) == ev_user_sum.get((m['ten_id'], m['user_id']), 0) for m in T.get('ten_members', [])))
    act = {}
    for m in T.get('ten_members', []):
        if m['left_at'] is None:
            act[m['ten_id']] = act.get(m['ten_id'], 0) + 1
    chk('A08_active_le_10', all(v <= 10 for v in act.values()))
    cnts = sorted(act.values())
    # полный пресет: ровно 10/10 и 7/10; минимальный (--rows мал): «полная» = максимум пула, плюс состав со свободными слотами
    if n_users >= 60:
        ok09 = 10 in cnts and 7 in cnts
    else:
        mx = max(cnts)
        ok09 = mx <= 10 and any(c < mx for c in cnts)
    chk('A09_showcase_full_and_free', ok09, str(cnts))
    pp_author = {(r['project_id']) for r in T.get('project_participants', []) if r['role'] == 'author'}
    pp_pairs = {(r['project_id'], r['user_id']) for r in T.get('project_participants', []) if r['role'] == 'author'}
    chk('A10_author_in_participants', all((p['id'], p['author_id']) in pp_pairs for p in T.get('projects', [])))
    fresh = sum(1 for p in T.get('blog_posts', []) if p['status'] == 'published' and ts(p['published_at']) > now_ms - 14 * 86400000)
    total_pub = sum(1 for p in T.get('blog_posts', []) if p['status'] == 'published')
    chk('A11_freshness_80pct_14d', total_pub and fresh / max(total_pub, 1) >= 0.8, f'{fresh}/{total_pub}')
    asof = max(ts(p['published_at']) for p in T.get('blog_posts', []) if p['published_at'])
    live = sum(1 for s in T.get('stories', []) if ts(s['expires_at']) > asof)
    chk('A12_live_stories_ge_8', live >= 8, f'live={live}')
    chk('A13_loan_ranges', all(50000 <= int(c['amount']) <= 500000 and 15 <= float(c['rate_pct']) <= 25 for c in T.get('contracts', [])))
    chk('A14_overpay_formula', all(abs(int(c['overpay']) - round(int(c['amount']) * float(c['rate_pct']) / 100 * int(c['term_days']) / 365)) <= 1 for c in T.get('contracts', [])))
    okpos = True
    for period in ('week', 'month', 'season'):
        sub = [r for r in T.get('ratings', []) if r['period'] == period]
        sub.sort(key=lambda r: (-int(r['total_points']), r['subject_id']))
        # ожидаемая плотная ранжировка по этому же порядку (D3-N11 tie-break subject_id)
        exp = []
        dense = 0
        prev = None
        for idx, r in enumerate(sub, 1):
            key = int(r['total_points'])
            if key != prev:
                dense = idx
                prev = key
            exp.append(dense)
        got = [int(r['position']) for r in sub]
        okpos &= got == exp
    chk('A15_dense_positions', okpos)
    seen = set()
    dup = any((l['post_id'], l['user_id']) in seen or seen.add((l['post_id'], l['user_id'])) for l in T.get('likes', []))
    chk('A16_no_dup_likes', not dup)
    chk('A17_comments_after_post', all(ts(c['created_at']) >= ts(P[c['post_id']]['published_at']) for c in T.get('comments', []) if c['post_id'] in P))
    recent_chats = sum(1 for ch in T.get('chats', []) if ch['last_message_at'] and ts(ch['last_message_at']) > asof - 6 * 3600000)
    chk('A18_chats_recent_6h', recent_chats >= 20, f'recent={recent_chats}')
    up = sum(1 for e in T.get('events_calendar', []) if asof <= ts(e['starts_at']) <= asof + 14 * 86400000)
    chk('A19_upcoming_ge_5', up >= 5, f'upcoming={up}')
    inv = next((u for u in T.get('users', []) if u['phone'] == '+790000000001'), None)
    cp = [p for p in T.get('challenge_progress', []) if inv and p['user_id'] == inv['id']]
    ch_map = {c['id']: c for c in T.get('challenges', [])}
    ok20 = False
    for p in cp:
        ch = ch_map.get(p['challenge_id'])
        if ch and ch['status'] == 'active':
            tgt = (ch['rules'] or {}).get('target_points', 1)
            ok20 |= 0.6 <= int(p['points']) / max(tgt, 1) <= 0.8
    chk('A20_demo_investor_70pct', ok20)
    auth = next((u for u in T.get('users', []) if u['phone'] == '+790000000002'), None)
    chk('A21_author_draft_loan', any(c['status'] == 'draft' and auth and c['borrower_id'] == auth['id'] for c in T.get('contracts', [])))
    certs = T.get('certificates', [])
    demo_phones = {f'+7900{i:08d}' for i in range(1, 5)}
    users_by_id = {u['id']: u for u in T.get('users', [])}
    demo_certs = sum(1 for ct in certs if ct['user_id'] in users_by_id and users_by_id[ct['user_id']]['phone'] in demo_phones)
    chk('A22_cert_format_demo', all(re.match(r'^AN-CERT-\d{6}$', ct['number']) for ct in certs) and demo_certs >= 2, f'demo_certs={demo_certs}')
    bad = [r for r in res if not r[1]]
    for n, okk, d in res:
        print(('ok   ' if okk else 'FAIL ') + n + (' | ' + d if d else ''))
    print(f'\n{len(res) - len(bad)}/{len(res)} passed')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'seed_demo.sql')
