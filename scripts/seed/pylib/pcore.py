#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Ядро детерминированной синтетики «АномалиЯ» (D3 hotfix-2).

Что здесь и почему:
  * Rng — собственный splitmix64/xorshift PRNG. random.* CPython меняться не должен,
    но гарантию детерминизма между версиями интерпретатора даёт только свой генератор
    (требование «cmp двух прогонов идентичен»).
  * uid() — uuid5 в фиксированных пространствах имён: один и тот же ключ даёт один и тот
    же uuid всегда (идемпотентность G8) И ОДИН И ТОТ ЖЕ объект получает ОДИН uuid во всех
    таблицах (дефект D3-FIX-1: чаты имели два разных производных ключа в chats/chat_messages).
  * D/H — временные константы; NORM — нормативы объёма.
"""
import hashlib
import uuid

# ── пространства имён uuid5 (фиксированы, не менять: иначе все FK разъедутся) ──────────
NS_ROOT = uuid.UUID('7b0dd1e2-2c4f-5a1b-9e3d-0a6f1c2b3d4e')


def ns(name):
    """Стабильное подпространство имён по имени домена."""
    return uuid.uuid5(NS_ROOT, 'anomaliya/ns/' + name)


def uid(domain, key):
    """Детерминированный uuid5. Ключ должен быть каноническим именем СУЩНОСТИ,
    а не порядковым номером таблицы — тогда один объект даёт один id везде."""
    return str(uuid.uuid5(ns(domain), str(key)))


# ── время ──────────────────────────────────────────────────────────────────────────────
H = 3600 * 1000
D = 24 * H


def iso(ms):
    """UTC ISO-8601 с явным смещением (такой формат принимался и раньше)."""
    s = int(ms)
    neg = s < 0
    s = abs(s) // 1000
    days, rem = divmod(s, 86400)
    hh, rem = divmod(rem, 3600)
    mi, ss = divmod(rem, 60)
    z = _from_civil(days)
    sign = '-' if neg else '+'
    if neg:  # обратный отсчёт от эпохи
        y, m, d = _from_civil(0)
        # для наших данных отрицательных дат нет; защита от молчаливой ошибки
        raise ValueError('negative timestamps unsupported')
    return '%04d-%02d-%02dT%02d:%02d:%02d+00:00' % (z[0], z[1], z[2], hh, mi, ss)


def _from_civil(days):
    """День от 1970-01-01 → (y, m, d). Алгоритм Howard Hinnant civil_from_days."""
    z = days + 719468
    era = (z if z >= 0 else z - 146096) // 146097
    doe = z - era * 146097
    yoe = (doe - doe // 1460 + doe // 36524 - doe // 146096) // 365
    y = yoe + era * 400
    doy = doe - (365 * yoe + yoe // 4 - yoe // 100)
    mp = (5 * doy + 2) // 153
    d = doy - (153 * mp + 2) // 5 + 1
    m = mp + (3 if mp < 10 else -9)
    return (y + (1 if m <= 2 else 0), m, d)


# ── PRNG ───────────────────────────────────────────────────────────────────────────────
class Rng:
    """splitmix64 поверх целого сида. Только целочисленные выборки — без float-дрейфа."""

    M = (1 << 64) - 1

    def __init__(self, seed):
        self.s = int(seed) & self.M

    def next(self):
        self.s = (self.s + 0x9E3779B97F4A7C15) & self.M
        z = self.s
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & self.M
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & self.M
        return z ^ (z >> 31)

    def below(self, n):
        return self.next() % n

    def range(self, lo, hi):
        """[lo, hi] включительно."""
        if hi < lo:
            raise ValueError('range(%r,%r)' % (lo, hi))
        return lo + self.below(hi - lo + 1)

    def choice(self, seq):
        return seq[self.below(len(seq))]

    def pick(self, seq, k):
        """k различных элементов без повторов (детерминированный partial Fisher–Yates)."""
        a = list(seq)
        k = min(k, len(a))
        for i in range(k):
            j = i + self.below(len(a) - i)
            a[i], a[j] = a[j], a[i]
        return a[:k]

    def chance(self, num, den=100):
        return self.below(den) < num


# ── нормативы (§3.5.1 ТЗ-SYN) ──────────────────────────────────────────────────────────
NORM = {
    'users_min_full': 50,
    'posts_per_user': 20,
    'likes_per_user': 200,
    'stories_live_min': 8,
    'projects': 12,
    'contracts': 12,
    'tens': 5,
    'chats_direct': 15,
    'chats_group': 5,
    'chats_project': 5,
    'chats_contract': 5,
    'upcoming_events_min': 5,
    'fresh_posts_share_pct': 80,
    'fresh_posts_window_d': 14,
    'active_entitlement_days_min': 30,
}

# Демо-персоны: индекс 0..3 — витринные роли из ТК, дальше фоновые участники.
# role_set обязан покрывать Р-1…Р-6 суммарно (RLS-ТК проверяет каждый ранг).
DEMO_PEOPLE = [
    # phone, display_name, slug, role_set, direction, city, gender, kyc
    ('+790000000001', 'Ковалёв Артём', 'demo_investor', ['R4', 'R3'], 'Финтех', 'Новосибирск', 'm', 'verified'),
    ('+790000000002', 'Соколов Дмитрий', 'demo_author', ['R3'], 'Недвижимость', 'Москва', 'm', 'verified'),
    ('+790000000003', 'Морозова Анна', 'demo_blogger', ['R3', 'R5'], 'Промышленность', 'Екатеринбург', 'f', 'in_progress'),
    ('+790000000004', 'Лебедева Елена', 'demo_admin', ['R6'], 'Ритейл', 'Казань', 'f', 'verified'),
    ('+790000000005', 'Соколов Константин', 'ukonstantinsokolov4', ['R3'], 'Ритейл', 'Новосибирск', 'm', 'verified'),
    ('+790000000006', 'Лебедева Галина', 'ugalinalebedeva5', ['R2'], 'Финтех', 'Самара', 'f', 'in_progress'),
    ('+790000000007', 'Ковалёв Олег', 'uolegkovalev6', ['R3'], 'Промышленность', 'Ярославль', 'na', 'none'),
    ('+790000000008', 'Богданова Анна', 'uannabogdanova7', ['R2', 'R5'], 'Недвижимость', 'Уфа', 'f', 'verified'),
    ('+790000000009', 'Родионова Кристина', 'ukristinarodionova8', ['R3'], 'Финтех', 'Казань', 'f', 'in_progress'),
    ('+790000000010', 'Орлов Денис', 'udenisorlov9', ['R1'], 'Ритейл', 'Нижний Новгород', 'm', 'none'),
]
ROLE_UNIVERSE = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6']

CITIES = ['Москва', 'Санкт-Петербург', 'Новосибирск', 'Екатеринбург', 'Казань',
          'Самара', 'Уфа', 'Ярославль', 'Нижний Новгород', 'Краснодар']
DIRECTIONS = ['Финтех', 'Ритейл', 'Недвижимость', 'Промышленность', 'Логистика', 'EdTech']
INDUSTRIES = ['it', 'retail', 'ho.reca', 'production', 'logistics', 'construction',
              'services', 'education', 'finance', 'other']
STAGES = ['idea', 'u1m', '1_10m', 'over_10m']
INTERESTS = ['финмодель', 'кассовые разрывы', 'закупки', 'тендеры', 'найм', 'управление',
             'маркетинг', 'переговоры', 'масштабирование', 'франшизы', 'автоматизация', 'инвестиции']
SECTORS = INDUSTRIES
SCREENS = ['E71', 'E72', 'E49', 'E42', 'E43', 'E20', 'E47']
PLAN_CODES = ['start', 'growth', 'syndicate']


def q(s):
    """SQL-литерал строки."""
    return "'" + str(s).replace("'", "''") + "'"


def arr(items):
    if not items:
        return "ARRAY[]::varchar[]"
    return 'ARRAY[' + ','.join(q(x) for x in items) + ']::varchar[]'


def js(obj):
    import json
    return q(json.dumps(obj, ensure_ascii=False, separators=(', ', ': '))) + '::jsonb'


def ts(ms):
    return q(iso(ms)) + '::timestamptz'


def day(ts_ms):
    return iso(ts_ms)[:10]
