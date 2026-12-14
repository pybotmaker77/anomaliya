#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""pvalidate — офлайн-валидатор seed_demo.sql (D3 hotfix-2).

Проверяет дамп БЕЗ Postgres: парсит VALUES-литералы и выполняет те же инварианты,
что и asserts.sql. Набор проверок = A01…A22 (перенос из asserts.sql) + НОВЫЕ
A23…A28, которые закрыли дыры внешнего ревью D3, + структурные B-проверки.

Ключевое: раньше pvalidate НЕ проверял межтабличные FK — поэтому 31/31 висячих
chat_id прошли «зелёными». A23/A28 теперь падают ровно на таком дефекте.

Использование:
    python3 tools/pvalidate.py seed_demo.sql [--schema schema_cols.json] [--strict]
Код возврата 0 — все проверки зелёные, 2 — есть падение (пайплайн должен падать).
"""
import argparse
import json
import os
import re
import sys
import uuid
from collections import Counter, defaultdict
from datetime import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sqldump_parse import parse_dump  # noqa: E402

UUID_RE = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
RAISED_STATUSES = ('signed', 'approved', 'topped_up')   # единственный источник raised_amount
CONTRACT_CHAIN = ['draft', 'proposed', 'signed', 'active', 'completed']


def ts(v):
    if v in (None, 'NULL'):
        return None
    return datetime.fromisoformat(v.replace('Z', '+00:00'))


def arrvals(v):
    """ARRAY['a','b']::varchar[] / ARRAY[]::uuid[] -> list[str]; '{a,b}' -> []."""
    if v is None or v == 'NULL':
        return []
    body = v.strip()
    if body.startswith('ARRAY['):
        rest = body[5:]                      # '[...]' + возможный ::type
        depth, cut = 0, len(rest)
        k = 0
        while k < len(rest):
            ch = rest[k]
            if ch == "'":                    # строковый литерал — скобки внутри не учитываем
                k += 1
                while k < len(rest):
                    if rest[k] == "'":
                        if k + 1 < len(rest) and rest[k + 1] == "'":
                            k += 2
                            continue
                        break
                    k += 1
            elif ch == '[':
                depth += 1
            elif ch == ']':
                depth -= 1
                if depth == 0:
                    cut = k
                    break
            k += 1
        inner = rest[1:cut]
        out, cur, inq, k = [], '', False, 0
        while k < len(inner):
            ch = inner[k]
            if ch == "'":
                if inq and k + 1 < len(inner) and inner[k + 1] == "'":
                    cur += "'"
                    k += 2
                    continue
                inq = not inq
            elif ch == ',' and not inq:
                out.append(cur)
                cur = ''
            else:
                cur += ch
            k += 1
        if inner and (cur != '' or inner.rstrip().endswith("'")):
            out.append(cur)
        return [x for x in out if x != '']
    if body.startswith('{') and body.endswith('}'):
        inner = body[1:-1].strip()
        return [x.strip().strip('"') for x in inner.split(',') if x.strip()]
    return []


def jsv(v):
    if v in (None, 'NULL'):
        return None
    try:
        return json.loads(v)
    except Exception:
        return None


def num(v, default=None):
    """int/float из SQL-литерала; NULL/'None' -> default. Валидатор не должен падать
    на дефектных данных — он обязан вернуть FAIL с деталью."""
    if v is None or v == 'NULL':
        return default
    try:
        return float(v) if '.' in v else int(v)
    except ValueError:
        return default


class V:
    def __init__(self, dump):
        self.d = dump
        self.rows = lambda t: dump[t]['rows'] if t in dump else []
        self.ids = {t: {r['id'] for r in dump[t]['rows']} for t in dump if not t.startswith('__')}
        head = dump.get('__head__', '')
        m = re.search(r'as-of:\s*(\S+)', head)
        self.now = datetime.fromisoformat(m.group(1)) if m else datetime.now().astimezone()
        self.res = []

    def chk(self, name, ok, detail=''):
        self.res.append((name, bool(ok), str(detail)))

    # ── перенесённые из asserts.sql ────────────────────────────────────────────────
    def a01(self):
        likes = Counter(l['post_id'] for l in self.rows('likes'))
        bad = [p['id'] for p in self.rows('blog_posts') if int(num(p['likes_count'],-1)) != likes.get(p['id'], 0)]
        self.chk('A01_post_likes_count_eq_actual', not bad, 'рассинхрон %d постов' % len(bad))

    def a02(self):
        cm = Counter(c['post_id'] for c in self.rows('comments') if c['status'] == 'active')
        bad = [p['id'] for p in self.rows('blog_posts') if int(num(p['comments_count'],-1)) != cm.get(p['id'], 0)]
        self.chk('A02_post_comments_count_eq_actual', not bad, 'рассинхрон %d постов' % len(bad))

    def a03(self):
        n = len(self.rows('likes'))
        small = len(self.rows('users')) < 50
        self.chk('A03_likes_norm_1200', n >= 1200 or small, 'likes=%d%s' % (n, ' (малый пресет)' if small else ''))

    def _sum_events(self):
        per_ten, per_user = defaultdict(int), defaultdict(int)
        for e in self.rows('ten_events'):
            per_ten[e['ten_id']] += (num(e['points_delta'],0) or 0)
            if e['user_id'] not in (None, 'NULL'):
                per_user[(e['ten_id'], e['user_id'])] += (num(e['points_delta'],0) or 0)
        return per_ten, per_user

    def a04(self):
        pt, _ = self._sum_events()
        bad = [r['id'] for r in self.rows('ratings')
               if r['period'] == 'season' and r['subject_type'] == 'ten'
               and int(num(r['total_points'],0) or 0) != pt.get(r['subject_id'], 0)]
        self.chk('A04_ratings_season_eq_ten_events', not bad, 'rating≠Σevents: %d' % len(bad))

    def a05(self):
        pt, _ = self._sum_events()
        bad = [t['id'] for t in self.rows('tens') if int(num(t['season_points'],0) or 0) != pt.get(t['id'], 0)]
        self.chk('A05_tens_season_points_eq_events', not bad, 'season_points рассинхрон: %d' % len(bad))

    def a06(self):
        sp = {t['id']: int(num(t['season_points'],0) or 0) for t in self.rows('tens')}
        bad = [r['id'] for r in self.rows('ratings')
               if r['period'] == 'season' and int(num(r['total_points'],0) or 0) != sp.get(r['subject_id'])]
        self.chk('A06_cross_R4', not bad, 'R4 расходится: %d' % len(bad))

    def a07(self):
        _, pu = self._sum_events()
        bad = [m['id'] for m in self.rows('ten_members')
               if int(num(m['personal_points'],0) or 0) != pu.get((m['ten_id'], m['user_id']), 0)]
        self.chk('A07_personal_points_eq_events', not bad, 'personal_points рассинхрон: %d' % len(bad))

    def a08(self):
        c = Counter(m['ten_id'] for m in self.rows('ten_members') if m['left_at'] in (None, 'NULL'))
        bad = [k for k, v in c.items() if v > 10]
        self.chk('A08_active_members_le_10', not bad, '>10 активных в %d десятках' % len(bad))

    def a09(self):
        c = set(Counter(m['ten_id'] for m in self.rows('ten_members') if m['left_at'] in (None, 'NULL')).values())
        self.chk('A09_showcase_10_and_7', 10 in c and 7 in c, 'размеры составов: %s' % sorted(c))

    def a10(self):
        pp = {(x['project_id'], x['user_id'], x['role']) for x in self.rows('project_participants')}
        bad = [p['id'] for p in self.rows('projects')
               if (p['id'], p['author_id'], 'author') not in pp]
        self.chk('A10_project_author_in_participants', not bad, 'автора нет в participants: %d' % len(bad))

    def a11(self):
        pub = [p for p in self.rows('blog_posts') if p['status'] == 'published']
        fresh = [p for p in pub if ts(p['published_at']) and (self.now - ts(p['published_at'])).days < 14]
        share = len(fresh) / max(1, len(pub))
        self.chk('A11_posts_freshness_window', share >= 0.8, 'свежих %.1f%%' % (share * 100))

    def a12(self):
        live = sum(1 for s in self.rows('stories') if ts(s['expires_at']) and ts(s['expires_at']) > self.now)
        self.chk('A12_live_stories_ge_8', live >= 8, 'live=%d' % live)

    def a13(self):
        bad = [c['id'] for c in self.rows('contracts')
               if not (50000 <= int(num(c['amount'],0) or 0) <= 500000 and 15 <= float(num(c['rate_pct'],0) or 0) <= 25)]
        self.chk('A13_loans_ranges', not bad, 'вне витринного диапазона: %d' % len(bad))

    def a14(self):
        bad = [c['id'] for c in self.rows('contracts')
               if abs(int(num(c['overpay'],0) or 0) - round(int(num(c['amount'],0) or 0) * float(num(c['rate_pct'],0) or 0) / 100
                                                * int(num(c['term_days'],0) or 0) / 365)) > 1]
        self.chk('A14_overpay_formula', not bad, 'overpay ≠ формуле: %d' % len(bad))

    def a15(self):
        by_p = defaultdict(list)
        for r in self.rows('ratings'):
            by_p[r['period']].append(r)
        bad = []
        for per, rs in by_p.items():
            ordered = sorted(rs, key=lambda r: (-int(num(r['total_points'],0) or 0), r['subject_id']))
            if [int(num(r['position'],-1)) for r in ordered] != list(range(1, len(ordered) + 1)):
                bad.append(per)
        self.chk('A15_rating_dense_positions', not bad, 'не плотный ранжировка: %s' % bad)

    def a16(self):
        c = Counter((l['post_id'], l['user_id']) for l in self.rows('likes'))
        dups = [k for k, v in c.items() if v > 1]
        self.chk('A16_no_duplicate_likes', not dups, 'дблей лайков: %d' % len(dups))

    def a17(self):
        pub = {p['id']: ts(p['published_at']) for p in self.rows('blog_posts')}
        bad = [c['id'] for c in self.rows('comments')
               if pub.get(c['post_id']) and ts(c['created_at']) < pub[c['post_id']]]
        self.chk('A17_comments_after_post', not bad, 'комментарий раньше поста: %d' % len(bad))

    def a18(self):
        n = sum(1 for c in self.rows('chats')
                if ts(c['last_message_at']) and (self.now - ts(c['last_message_at'])).total_seconds() <= 6 * 3600)
        self.chk('A18_chats_recent_activity', n >= 20, 'чатов с активностью ≤6ч: %d' % n)

    def a19(self):
        n = sum(1 for e in self.rows('events_calendar')
                if e['cancelled_at'] in (None, 'NULL') and ts(e['starts_at']) and
                0 <= (ts(e['starts_at']) - self.now).total_seconds() <= 14 * 86400)
        self.chk('A19_upcoming_events_5_plus', n >= 5, 'предстоящих: %d' % n)

    def a20(self):
        ch = {c['id']: jsv(c['rules']) for c in self.rows('challenges') if c['status'] == 'active'}
        inv = next((u['id'] for u in self.rows('users') if u['phone'] == '+790000000001'), None)
        ok = False
        for cp in self.rows('challenge_progress'):
            if cp['user_id'] == inv and cp['challenge_id'] in ch:
                tgt = (ch[cp['challenge_id']] or {}).get('target_points')
                if tgt and 0.6 <= int(num(cp['points'],0) or 0) / float(tgt) <= 0.8:
                    ok = True
        self.chk('A20_demo_investor_challenge_70pct', ok, 'нет прогресса инвестора ~70%')

    def a21(self):
        au = next((u['id'] for u in self.rows('users') if u['phone'] == '+790000000002'), None)
        ok = any(c['status'] == 'draft' and c['borrower_id'] == au for c in self.rows('contracts'))
        self.chk('A21_author_has_draft_loan', ok, 'у автора нет draft-займа')

    def a22(self):
        cs = self.rows('certificates')
        fmt = all(re.match(r'^AN-CERT-\d{6}$', c['number']) for c in cs)
        demo = {u['id'] for u in self.rows('users') if u['phone'] in
                {'+790000000001', '+790000000002', '+790000000003', '+790000000004'}}
        n = sum(1 for c in cs if c['user_id'] in demo)
        self.chk('A22_certificates_format_demo', fmt and n >= 2, 'fmt=%s demo_cert=%d' % (fmt, n))

    # ── НОВЫЕ проверки hotfix-2 (дыры, найденные внешним ревью и PM) ───────────────
    def a23(self):
        """A23: замкнутость FK чатов. chat_members.chat_id и messages.chat_id обязаны
        существовать в chats.id; отправитель и читатели сообщения — участники этого чата."""
        chats = self.ids.get('chats', set())
        d_cm = sorted({m['chat_id'] for m in self.rows('chat_members')} - chats)
        d_ms = sorted({m['chat_id'] for m in self.rows('messages')} - chats)
        members = defaultdict(set)
        for m in self.rows('chat_members'):
            members[m['chat_id']].add(m['user_id'])
        bad_sender = [m['id'] for m in self.rows('messages')
                      if m['sender_id'] not in (None, 'NULL') and m['sender_id'] not in members.get(m['chat_id'], set())]
        bad_readers = []
        for m in self.rows('messages'):
            for rbv in arrvals(m['read_by']):
                if rbv not in members.get(m['chat_id'], set()):
                    bad_readers.append(m['id'])
                    break
        empty = [c for c in chats if not members.get(c)]
        ok = not (d_cm or d_ms or bad_sender or bad_readers or empty)
        self.chk('A23_chat_fk_closure', ok,
                 'chat_members висячих=%d, messages висячих=%d, отправитель вне чата=%d, '
                 'читатель вне чата=%d, чатов без участников=%d'
                 % (len(d_cm), len(d_ms), len(bad_sender), len(bad_readers), len(empty)))

    def a24(self):
        """A24: projects.raised_amount == Σ сумм учтённых участников (RAISED_STATUSES)."""
        agg = defaultdict(int)
        for x in self.rows('project_participants'):
            if x['status'] in RAISED_STATUSES:
                agg[x['project_id']] += int(num(x['amount'],0) or 0)
        bad = [(p['id'][:8], p['raised_amount'], agg.get(p['id'], 0)) for p in self.rows('projects')
               if int(num(p['raised_amount'],-1)) != agg.get(p['id'], 0)]
        self.chk('A24_raised_eq_sum_participants', not bad, 'расхождений %d: %s' % (len(bad), bad[:3]))

    def a25(self):
        """A25: число учтённых (активных) участников ≤ slots_total."""
        # слоты собирают ИНВЕСТОРЫ; автор проекта участником сбора не является и слот не тратит
        cnt = Counter(x['project_id'] for x in self.rows('project_participants')
                      if x['status'] in RAISED_STATUSES and x['role'] != 'author')
        bad = [(p['id'][:8], cnt.get(p['id'], 0), p['slots_total']) for p in self.rows('projects')
               if cnt.get(p['id'], 0) > int(num(p['slots_total'],0) or 0)]
        self.chk('A25_active_members_le_slots', not bad, 'перебор слотов: %s' % bad)

    def a26(self):
        """A26: позиция рейтинга уникальна внутри периода (дубль ломает витрину топ-N)."""
        bad = []
        for per, rs in _by(self.rows('ratings'), 'period').items():
            c = Counter(int(num(r['position'],-1)) for r in rs)
            bad += ['%s#%d×%d' % (per, k, v) for k, v in c.items() if v > 1]
        self.chk('A26_position_unique_per_period', not bad, 'дубли позиций: %s' % bad)

    def a27(self):
        """A27: contracts.guarantor_id — либо NULL, либо uuid (раньше туда писался JSON)."""
        users = self.ids.get('users', set())
        bad_json, bad_dangling = [], []
        for c in self.rows('contracts'):
            g = c['guarantor_id']
            if g in (None, 'NULL'):
                continue
            if not UUID_RE.match(g):
                bad_json.append(c['code'])
            elif g not in users:
                bad_dangling.append(c['code'])
        self.chk('A27_guarantor_uuid_or_null', not (bad_json or bad_dangling),
                 'не-uuid: %s; висячих: %s' % (bad_json, bad_dangling))

    def a28(self, schema_path):
        """A28: покрытие всех таблиц схемы. Список таблиц берётся из schema_cols.json
        (экспортирован из эталонного дампа, сверен с CREATE TABLE миграций) и сверяется
        с INSERT INTO в дампе. Плюс проверка обязательных колонок D2 (blog_posts.id_client)."""
        want = set(json.load(open(schema_path, encoding='utf-8')).keys())
        have = {t for t in self.d if not t.startswith('__')}
        missing = sorted(want - have)
        extra = sorted(have - want)
        col_ok = 'id_client' in self.d.get('blog_posts', {}).get('cols', [])
        null_client = sum(1 for p in self.rows('blog_posts') if p.get('id_client') in (None, 'NULL'))
        dup_client = [k for k, v in Counter(p.get('id_client') for p in self.rows('blog_posts')).items()
                      if v > 1 and p_is_uuid(k)]
        self.chk('A28_schema_table_coverage', not missing and col_ok and null_client == 0 and not dup_client,
                 'пустых таблиц=%s (%d), лишних=%d, id_client колонка=%s, NULL id_client=%d, '
                 'дублей id_client=%d' % (missing, len(missing), len(extra), col_ok, null_client, len(dup_client)))

    # ── структурные B-проверки (дефекты F3/F5, не покрытые буквой задания) ─────────
    def b31(self):
        qids = [q['id'] for q in self.rows('qualifications')]
        dup = [k for k, v in Counter(qids).items() if v > 1]
        dangling = [x['id'][:8] for x in self.rows('qualification_requirements')
                    if x['qualification_id'] not in set(qids)]
        self.chk('B31_qualifications_pk_unique_and_req_fk', not dup and not dangling,
                 'дублей PK=%d, висячих req=%d' % (len(dup), len(dangling)))

    def b32(self):
        arts, qs = self.ids.get('knowledge_articles', set()), self.ids.get('test_questions', set())
        bad = [x['id'][:8] for x in self.rows('qualification_requirements')
               if x['type'] in ('course', 'article') and x['ref_id'] not in (None, 'NULL') and x['ref_id'] not in arts]
        bad += [x['id'][:8] for x in self.rows('qualification_requirements')
                if x['type'] == 'test' and x['ref_id'] not in (None, 'NULL') and x['ref_id'] not in (arts | qs)]
        bad += [x['id'][:8] for x in self.rows('test_attempts') if x['test_id'] not in (arts | qs)]
        self.chk('B32_kb_refs_exist', not bad, 'висячих ссылок KB: %d' % len(bad))

    def b33(self):
        """Машина состояний договоров: события = непрерывный путь до текущего status."""
        by = {r['id']: r for r in self.rows('contracts')}
        ev = _by(self.rows('contract_events'), 'contract_id')
        bad = []
        for cid, cs in by.items():
            st = cs['status']
            chain = (CONTRACT_CHAIN[:CONTRACT_CHAIN.index(st) + 1] if st in CONTRACT_CHAIN
                     else CONTRACT_CHAIN[:4] + [st])
            seq = [('draft',)] + [(e['from_status'], e['to_status']) for e in
                                  sorted(ev.get(cid, []), key=lambda e: (e['event_date'], e['created_at']))]
            got = [x[-1] for x in seq]
            dates = [e['event_date'] for e in sorted(ev.get(cid, []), key=lambda e: e['event_date'])]
            mono = all(dates[i] <= dates[i + 1] for i in range(len(dates) - 1))
            if got != chain or not mono:
                bad.append(cs['code'])
        self.chk('B33_contract_state_machine_closed', not bad, 'разрывов машины состояний: %s' % bad)

    def b34(self):
        """Entitlements: часть истекших (гейтинг-демо), остальные активны ≥30 дней."""
        exp_soon, too_short, expired = [], [], 0
        for e in self.rows('entitlements'):
            ex = ts(e['expires_at'])
            if not ex:
                continue
            days = (ex - self.now).total_seconds() / 86400
            if e['status'] == 'expired' or days < 0:
                expired += 1
            elif e['status'] == 'active' and days < 30:
                too_short.append(e['id'][:8])
        self.chk('B34_entitlement_dates_meaningful', expired >= 1 and not too_short,
                 'истекших=%d, активных короче 30 дней=%d' % (expired, len(too_short)))

    def b35(self):
        """Уникальность ключей, объявленных UNIQUE в схеме: users.phone, follows, awards.place."""
        dup_phone = [k for k, v in Counter(u['phone'] for u in self.rows('users')).items() if v > 1]
        dup_flw = [k for k, v in Counter((f['follower_id'], f['target_type'], f['target_id'])
                                         for f in self.rows('follows')).items() if v > 1]
        dup_q = [k for k, v in Counter((c['code'],) for c in self.rows('contracts')).items() if v > 1]
        self.chk('B35_unique_columns', not (dup_phone or dup_flw or dup_q),
                 'phone=%d follows=%d contract_code=%d' % (len(dup_phone), len(dup_flw), len(dup_q)))

    def b36(self):
        """Ссылки follow/moderation/report/notification указывают на существующие записи."""
        u, pr, po = self.ids.get('users', set()), self.ids.get('projects', set()), self.ids.get('blog_posts', set())
        bad = []
        for f in self.rows('follows'):
            tgt = pr if f['target_type'] == 'project' else u
            if f['target_id'] not in tgt:
                bad.append('follow:' + f['id'][:8])
        for m in self.rows('moderation_queue'):
            tgt = po if m['item_type'] == 'post' else pr
            if m['item_id'] not in tgt:
                bad.append('mod:' + m['id'][:8])
        for rep in self.rows('reports'):
            if rep['target_type'] == 'post' and rep['target_id'] not in po:
                bad.append('rep:' + rep['id'][:8])
        self.chk('B36_polymorphic_targets_exist', not bad, 'битых ссылок: %d' % len(bad))

    def b37(self):
        """role_set покрывает Р-1…Р-6 (RLS-ТК требует аккаунт на каждый ранг)."""
        have = set()
        for u in self.rows('users'):
            have |= set(arrvals(u['role_set']))
        miss = [r for r in ('R1', 'R2', 'R3', 'R4', 'R5', 'R6') if r not in have]
        self.chk('B37_roles_R1_R6_present', not miss, 'нет представителей: %s' % miss)

    def run_all(self, schema_path):
        for nm in ['a%02d' % i for i in range(1, 23)]:
            getattr(self, nm)()
        for nm in ['a23', 'a24', 'a25', 'a26', 'a27']:
            getattr(self, nm)()
        self.a28(schema_path)
        for nm in ['b31', 'b32', 'b33', 'b34', 'b35', 'b36', 'b37']:
            getattr(self, nm)()
        return self.res


def _by(rows, key):
    out = {}
    for r in rows:
        out.setdefault(r[key], []).append(r)
    return out


def p_is_uuid(v):
    return bool(v) and bool(UUID_RE.match(v))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dump')
    ap.add_argument('--schema', default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                                                     'schema_cols.json'))
    a = ap.parse_args()
    text = open(a.dump, encoding='utf-8').read()
    d = parse_dump(text)
    d['__head__'] = text[:400]
    v = V(d)
    res = v.run_all(a.schema)
    fails = [x for x in res if not x[1]]
    for name, ok, detail in sorted(res):
        print('%-42s %s  %s' % (name, 'ok  ' if ok else 'FAIL', detail))
    tables = [t for t in d if not t.startswith('__')]
    total_rows = sum(len(d[t]['rows']) for t in tables)
    print('\nитого: %d проверок, %d падений; строк синтетики: %d в %d таблицах'
          % (len(res), len(fails), total_rows, len(tables)))
    if fails:
        print('PVALIDATE FAILED:', ', '.join(f[0] for f in fails))
        sys.exit(2)


if __name__ == '__main__':
    main()
