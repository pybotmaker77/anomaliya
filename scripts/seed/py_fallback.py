#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CLI генератора синтетики «АномалиЯ» — python-порт ядра src/ (для песочниц без tsc).
Использование:
  python3 py_fallback.py --rows 60 [--seed 20261213] [--as-of 2026-12-14T10:00:00+03:00] \
      [--out seed_demo.sql] [--dry-run] [--report report.json]
Даты считаются от --as-of (default now): среда остаётся свежей на показе (ТЗ-SYN-04, ТЗ-A07-L05).
Порядок загрузки соблюдает FK честным порядком вставки (ТЗ-SEED-03, hotfix-2 F6: без
session_replication_role); идемпотентность — uuidv5 + ON CONFLICT DO NOTHING (G8)."""
import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pylib'))
from pcore import Rng, D, NORM  # noqa: E402
from pdata import SqlDump  # noqa: E402
import pgen_all as G  # noqa: E402


def parse_as_of(v):
    if not v:
        return int(time.time() * 1000)
    v = v.replace('Z', '+00:00')
    try:
        dt = datetime.fromisoformat(v)
    except ValueError:
        dt = datetime.strptime(v, '%Y-%m-%d').replace(tzinfo=timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000)


def build(cfg, af):
    """Полный прогон генерации. ПОРЯДОК ВЫЗОВОВ = FK-порядок дампа, не переставлять."""
    sql = SqlDump(af)
    ctx = {'cfg': cfg, 'rng': Rng(cfg['seed']), 'sql': sql, 'as_of': af,
           'projects': [], 'contracts': [], 'chats': [], 'tens': [], 'users': [],
           'posts': [], 'articles': {}, 'story_live': 0}
    G._ctx_defaults(ctx)
    G.gen_dicts(ctx)          # справочники (без FK)
    G.gen_users(ctx)          # users, profiles
    G.gen_businesses(ctx)     # businesses → users
    G.gen_projects(ctx)       # projects/participants/metrics/documents → users
    G.gen_feed(ctx)           # posts/comments/likes/stories/follows → users, projects
    G.gen_contracts(ctx)      # contracts/offers/events → users
    G.gen_tens(ctx)           # ten_events первыми среди агрегатов (R-1) → users
    G.gen_ratings(ctx)        # ratings/challenges/progress/awards/invites → tens, users
    G.gen_knowledge(ctx)      # KB/qualifications (F3)/certificates → users
    G.gen_chats(ctx)          # chats/chat_members/messages — один id чата на три таблицы (F1)
    G.gen_rest(ctx)           # entitlements/payments/calendar/notifications/moderation → всё выше
    return ctx, sql


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--rows', type=int, default=60, help='масштаб пользователей (норматив 50–100)')
    ap.add_argument('--seed', type=int, default=20261213)
    ap.add_argument('--as-of', default=None, help='ISO дата показа; даты = as-of − offset')
    ap.add_argument('--out', default='seed_demo.sql')
    ap.add_argument('--dry-run', action='store_true', help='сгенерировать SQL в буфер, не писать файл')
    ap.add_argument('--report', default=None, help='JSON-отчёт факт/норматив (ТЗ-SEED-06)')
    a = ap.parse_args()
    af = parse_as_of(a.as_of)
    cfg = {'rows': max(10, min(100, a.rows)), 'seed': a.seed}
    ctx, sql = build(cfg, af)
    text = sql.dump()
    if not a.dry_run:
        os.makedirs(os.path.dirname(os.path.abspath(a.out)) or '.', exist_ok=True)
        with open(a.out, 'w', encoding='utf-8') as f:
            f.write(text)
    rep = {'as_of': SqlDump.iso(af), 'rows': cfg['rows'], 'bytes': len(text.encode()),
           'tables': sql.stats,
           'norm_check': {
               'users>=50': sql.stats.get('users', 0) >= (NORM['users_min_full'] if cfg['rows'] >= 50 else 10),
               'posts>=200': sql.stats.get('blog_posts', 0) >= 200 or cfg['rows'] < 50,
               'likes>=1200': sql.stats.get('likes', 0) >= 1200 or cfg['rows'] < 50,
               'stories_live>=8': ctx.get('story_live', 0) >= NORM['stories_live_min'],
               'ratings=3xtens': sql.stats.get('ratings', 0) == 3 * sql.stats.get('tens', 0),
               'roles_cover_R1_R6': _roles_ok(ctx),
           }}
    print(json.dumps(rep, ensure_ascii=False, indent=1))
    if a.report:
        os.makedirs(os.path.dirname(os.path.abspath(a.report)) or '.', exist_ok=True)
        with open(a.report, 'w', encoding='utf-8') as f:
            json.dump(rep, f, ensure_ascii=False, indent=1)
    bad = [k for k, v in rep['norm_check'].items() if not v]
    if bad:
        print('NORM FAIL:', bad, file=sys.stderr)
        sys.exit(2)


def _roles_ok(ctx):
    covered = {r for u in ctx['users'] for r in u['roles']}
    return all(('R%d' % i) in covered for i in range(1, 7))


if __name__ == '__main__':
    main()
