/** STATUS mock-only до смены на DataPort. */
/**
 * data-access/ext/tens.ts — мок домена ДЕСЯТКИ / РЕЙТИНГИ / ЧЕЛЛЕНДЖИ (волна E4x/E8x).
 *
 * Источник истины для разработки экранов E41/E80 до подключения PostgREST.
 * Строго по Row-типам канона ТЗ-АН1v2-DDL (schema.types.ts, владелец D2):
 *   tens · ten_members · ten_events · ratings · challenges · challenge_progress.
 *
 * Идемпотентность и детерминизм: никаких Math.random — все даты считаются от
 * фиксированного AS_OF, баллы участников раскладываются на события так же, как
 * генератор сида scripts/seed/src/entities/tens.ts (R-1: баллы ТОЛЬКО из
 * ten_events, D3-N04). Tie-break рейтинга: total DESC → user_id ASC (D3-N11).
 *
 * Правила челленджа лежат в challenges.rules (JsonValue[]): контрактный элемент
 * вида { target_points: number, ... } читается типобезопасным readTargetPoints().
 */

import type {
  ChallengeProgressRow,
  ChallengesRow,
  JsonValue,
  RatingsRow,
  TenEventsRow,
  TenMembersRow,
  TensRow,
} from '@anomaliya/types';

/* ─────────────────────────── базовые алиасы ─────────────────────────── */

export type RatingPeriod = RatingsRow['period']; // 'week' | 'month' | 'season'
export type TenEventKind = TenEventsRow['kind'];
export type RankBadge = 'legend' | 'master' | 'pro' | 'rising';
export type RankTone = 'gold' | 'silver' | 'bronze' | 'none';

/** Демо-пользователь витрины (в составе десятка «Восход», ~19-е место сезона). */
export const MY_USER_ID = 'usr-demo-01';

const AS_OF_MS = Date.UTC(2026, 11, 19, 10, 0, 0);
const DAY_MS = 86_400_000;

/** ISO-строка на N суток раньше AS_OF (детерминированно, как isoT(asOf - n*D) в сиде). */
function isoDaysAgo(days: number, hours = 0): string {
  return new Date(AS_OF_MS - days * DAY_MS - hours * 3_600_000).toISOString();
}

function baseRow(id: string, daysAgo: number): {
  id: string;
  created_at: string;
  updated_at: string;
  is_seed: true;
} {
  const at = isoDaysAgo(daysAgo);
  return { id, created_at: at, updated_at: at, is_seed: true };
}

/* ─────────────────────────── каталог людей ─────────────────────────── */

interface Person {
  readonly id: string;
  readonly name: string;
  /** avatar_url = null → AnAvatar рендерит инициалы (G-3 без сети). */
  readonly avatarUrl: string | null;
}

function person(n: number, name: string): Person {
  return { id: `usr-${String(n).padStart(2, '0')}`, name, avatarUrl: null };
}

const PEOPLE: readonly Person[] = [
  person(1, 'Марина Ковалёва'), person(2, 'Игорь Дёмин'), person(3, 'Тимур Сафин'),
  person(4, 'Ольга Ветрова'), person(5, 'Павел Гущин'), person(6, 'Дина Абрамова'),
  person(7, 'Сергей Ланской'), person(8, 'Кира Мельник'), person(9, 'Роман Туктаров'),
  person(10, 'Алина Ждан'), person(11, 'Рома Кашин'),
  { id: MY_USER_ID, name: 'Аня Соколова', avatarUrl: null },
  person(12, 'Виктор Пельть'), person(13, 'Женя Гладкова'), person(14, 'Артём Носов'),
  person(15, 'Ляйсан Каримова'), person(16, 'Глеб Ушаков'), person(17, 'Настя Рогова'),
  person(18, 'Борис Кац'), person(19, 'Юля Беляева'), person(20, 'Максим Дорн'),
  person(21, 'Саша Гриб'), person(22, 'Кирилл Ясень'), person(23, 'Вера Тихая'),
  person(24, 'Захар Орлов'), person(25, 'Илья Веретенников'), person(26, 'Полина Сад'),
  person(27, 'Денис Круглов'), person(28, 'Эмма Гагарина'), person(29, 'Тимур Зарипов'),
  person(30, 'Лена Просто'), person(31, 'Григорий Столетов'), person(32, 'Марта Ким'),
];

function personById(id: string): Person {
  const p = PEOPLE.find((x) => x.id === id);
  if (p) return p;
  // Устойчивость демо-режима: неизвестный id НЕ роняет приложение (моки грузятся
  // при импорте модуля — throw убивал весь APK на старте). Имя детерминировано из id.
  const n = parseInt(id.replace(/\D+/g, ''), 10);
  return { id, name: Number.isFinite(n) ? `Участник ${n}` : 'Участник', avatarUrl: null };
}

/* ─────────────────────────── десятки и составы ─────────────────────────── */

interface TenSeed {
  readonly key: string;
  readonly name: string;
  readonly color: string;
  readonly bio: string;
  /** user_id состава; первый — капитан (как в сиде: role = k===0 ? 'captain'). */
  readonly roster: ReadonlyArray<{ userId: string; points: number }>;
}

/** 7 десятков, размеры 10/7/4/3/3/3/2; очки кратны 40 (декомпозиция на deal=80 / learning=40). */
const TEN_SEEDS: readonly TenSeed[] = [
  {
    key: 'ten-01', name: 'Восход', color: '#C9A227',
    bio: 'Десяток «Восход»: вместе закрываем сделки и растим выручку.',
    roster: [
      { userId: 'usr-01', points: 2160 }, { userId: 'usr-02', points: 1840 },
      { userId: MY_USER_ID, points: 1120 }, { userId: 'usr-04', points: 1000 },
      { userId: 'usr-05', points: 920 }, { userId: 'usr-06', points: 840 },
      { userId: 'usr-07', points: 760 }, { userId: 'usr-08', points: 680 },
      { userId: 'usr-09', points: 560 }, { userId: 'usr-10', points: 520 },
    ],
  },
  {
    key: 'ten-02', name: 'Титаны', color: '#3E7BFA',
    bio: 'Десяток «Титаны»: крупные сделки и жёсткая дисциплина обязательств.',
    roster: [
      { userId: 'usr-12', points: 2000 }, { userId: 'usr-13', points: 1720 },
      { userId: 'usr-14', points: 1440 }, { userId: 'usr-15', points: 1280 },
      { userId: 'usr-16', points: 1080 }, { userId: 'usr-17', points: 960 },
      { userId: 'usr-11', points: 880 },
    ],
  },
  {
    key: 'ten-03', name: 'Квант', color: '#2FBF71',
    bio: 'Десяток «Квант»: маленькие команды с большой амплитудой роста.',
    roster: [
      { userId: 'usr-18', points: 2240 }, { userId: 'usr-19', points: 1560 },
      { userId: 'usr-20', points: 1200 }, { userId: 'usr-21', points: 960 },
    ],
  },
  {
    key: 'ten-04', name: 'Вертикаль', color: '#B14BE0',
    bio: 'Десяток «Вертикаль»: строим системный бизнес по этажам.',
    roster: [
      { userId: 'usr-22', points: 1880 }, { userId: 'usr-23', points: 1400 },
      { userId: 'usr-24', points: 1040 },
    ],
  },
  {
    key: 'ten-05', name: 'Пульс', color: '#E05B4B',
    bio: 'Десяток «Пульс»: скорость решений и живые договорённости.',
    roster: [
      { userId: 'usr-25', points: 1640 }, { userId: 'usr-26', points: 1320 },
      { userId: 'usr-27', points: 1160 },
    ],
  },
  {
    key: 'ten-06', name: 'Аксиома', color: '#2AA8C4',
    bio: 'Десяток «Аксиома»: проверяем гипотезы цифрами.',
    roster: [
      { userId: 'usr-28', points: 1520 }, { userId: 'usr-29', points: 1240 },
      { userId: 'usr-30', points: 1080 },
    ],
  },
  {
    key: 'ten-07', name: 'Резонанс', color: '#D97BC4',
    bio: 'Десяток «Резонанс»: дуэт капитанов, минимум слов — максимум дел.',
    roster: [
      { userId: 'usr-31', points: 1760 }, { userId: 'usr-32', points: 1360 },
    ],
  },
];

/** Как KIND_PTS/KIND_TITLE в сиде (scripts/seed/src/entities/tens.ts). */
const KIND_TITLE: Record<'deal' | 'learning' | 'challenge', string> = {
  deal: 'Сделка закрыта участником',
  learning: 'Курс пройден до конца',
  challenge: 'Выполнение челленджа',
};

/* Разложение личных очков на ten_events (R-1): deal=80, learning=40, дата —
 * детерминированный сдвиг (idx*37 % 118)+1 сутки назад → естественные бакеты
 * week(≤7 дн.) / month(≤30 дн.) без отдельной подгонки. */

interface EventSeed {
  tenId: string;
  kind: 'deal' | 'learning';
  title: string;
  pointsDelta: number;
  userId: string;
  daysAgo: number;
}

function buildEventSeeds(): EventSeed[] {
  const out: EventSeed[] = [];
  let idx = 0;
  for (const seed of TEN_SEEDS) {
    for (const m of seed.roster) {
      const who = personById(m.userId);
      let rest = m.points;
      while (rest >= 80) {
        out.push({
          tenId: seed.key, kind: 'deal', title: `${KIND_TITLE.deal} — ${who.name}`,
          pointsDelta: 80, userId: m.userId, daysAgo: ((idx * 37) % 118) + 1,
        });
        idx += 1;
        rest -= 80;
      }
      if (rest === 40) {
        out.push({
          tenId: seed.key, kind: 'learning', title: `${KIND_TITLE.learning} — ${who.name}`,
          pointsDelta: 40, userId: m.userId, daysAgo: ((idx * 37) % 118) + 1,
        });
        idx += 1;
      }
    }
  }
  return out;
}

const EVENT_SEEDS: readonly EventSeed[] = buildEventSeeds();

/* ─────────────────────────── Row-таблицы (мок-хранилище) ─────────────────────────── */

const TEN_ROWS: TensRow[] = TEN_SEEDS.map((seed, i) => {
  const seasonPoints = seed.roster.reduce((s, m) => s + m.points, 0);
  return {
    ...baseRow(seed.key, 60 + i * 15),
    name: seed.name,
    emblem_url: `https://cdn.anomaliya.demo/emblems/${seed.key}.png`,
    color: seed.color,
    clan_id: null,
    bio: seed.bio,
    season_points: seasonPoints,
    metrics: { revenue: (4 + i * 5) * 100_000, deals: 3 + i * 2, learning: 5 + i, followers_growth: 2 + i },
    is_private_stats: true,
    captain_user_id: seed.roster[0].userId,
  };
});

const TEN_MEMBER_ROWS: TenMembersRow[] = TEN_SEEDS.flatMap((seed, ti) =>
  seed.roster.map((m, k): TenMembersRow => ({
    ...baseRow(`tm:${seed.key}:${m.userId}`, 30 + ti * 7 + k),
    ten_id: seed.key,
    user_id: m.userId,
    joined_at: isoDaysAgo(30 + ti * 7 + k),
    left_at: null,
    personal_points: m.points,
    role: k === 0 ? 'captain' : 'member',
  })),
);

const TEN_EVENT_ROWS: TenEventsRow[] = EVENT_SEEDS.map((e, i): TenEventsRow => ({
  ...baseRow(`tev-${String(i).padStart(3, '0')}`, e.daysAgo),
  ten_id: e.tenId,
  kind: e.kind,
  title: e.title,
  points_delta: e.pointsDelta,
  user_id: e.userId,
  event_date: isoDaysAgo(e.daysAgo, (i % 9) + 1),
}));

/* ── агрегаты по бакетам (повторяет логику bucket() сида: challenge→activity) ── */

function bucketOf(kind: TenEventKind): 'deals' | 'learning' | 'activity' {
  switch (kind) {
    case 'deal': return 'deals';
    case 'learning': return 'learning';
    default: return 'activity';
  }
}

function eventsWithin(period: RatingPeriod): readonly EventSeed[] {
  const limitDays = period === 'week' ? 7 : period === 'month' ? 30 : Number.POSITIVE_INFINITY;
  return EVENT_SEEDS.filter((e) => e.daysAgo <= limitDays);
}

const RATINGS_ROWS: RatingsRow[] = (() => {
  const rows: RatingsRow[] = [];
  const periods: RatingPeriod[] = ['week', 'month', 'season'];
  for (const period of periods) {
    const totals = new Map<string, { total: number; bd: Record<string, number> }>();
    for (const e of eventsWithin(period)) {
      const cur = totals.get(e.tenId) ?? { total: 0, bd: { deals: 0, learning: 0, activity: 0 } };
      cur.total += e.pointsDelta;
      cur.bd[bucketOf(e.kind)] = (cur.bd[bucketOf(e.kind)] ?? 0) + e.pointsDelta;
      totals.set(e.tenId, cur);
    }
    const ranked = [...totals.entries()].sort(
      (a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]), // D3-N11
    );
    ranked.forEach(([tenId, agg], pos) => {
      rows.push({
        ...baseRow(`rat:${period}:${tenId}`, 1),
        period,
        subject_type: 'ten',
        subject_id: tenId,
        total_points: agg.total,
        breakdown: agg.bd,
        position: pos + 1,
        computed_at: isoDaysAgo(0),
      });
    });
  }
  return rows;
})();

/* ─────────────────────────── челленджи ─────────────────────────── */

const CHALLENGE_ACTIVE_ID = 'chal-active-sprint';

const CHALLENGE_ROWS: ChallengesRow[] = [
  {
    ...baseRow(CHALLENGE_ACTIVE_ID, 5),
    title: 'Спринт сделок: 2 400 очков',
    description:
      'Десяток набирает 2 400 очков за сделками и обучением до конца спринта. ' +
      'Засчитываются закрытые сделки участников и пройденные курсы.',
    rules: [{ target_points: 2400, min_deals_per_member: 1, counted_kinds: ['deal', 'learning'] }],
    starts_at: isoDaysAgo(5),
    ends_at: isoDaysAgo(-9),
    scoring: { deal: 80, learning: 40, challenge: 40 },
    prize: 'Капитанский ужин за счёт сообщества',
    status: 'active',
    scope: 'ten',
  },
  {
    ...baseRow('chal-upcoming-marathon', 0),
    title: 'Обучающий марафон «Юнит-экономика»',
    description: 'Пройти трек курсов до 31 декабря — очки за каждый завершённый модуль.',
    rules: [{ target_points: 1200, counted_kinds: ['learning'] }],
    starts_at: isoDaysAgo(-10),
    ends_at: isoDaysAgo(-38),
    scoring: { learning: 40 },
    prize: 'Бейдж «Аналитик» в профиль',
    status: 'upcoming',
    scope: 'ten',
  },
  {
    ...baseRow('chal-finished-autumn', 90),
    title: 'Осенний кубок десяток',
    description: 'Сезонный спринт осени — финальный зачёт по десятичкам.',
    rules: [{ target_points: 3000 }],
    starts_at: isoDaysAgo(95),
    ends_at: isoDaysAgo(65),
    scoring: { deal: 80, learning: 40, challenge: 40 },
    prize: 'Место в клановом зале славы',
    status: 'finished',
    scope: 'ten',
  },
];

const CHALLENGE_PROGRESS_ROWS: ChallengeProgressRow[] = [
  // уровень десятка (user_id = null) по активному челленджу
  { ...baseRow('cp-a-01', 4), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-01', user_id: null, points: 1560 },
  { ...baseRow('cp-a-02', 4), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-02', user_id: null, points: 1880 },
  { ...baseRow('cp-a-03', 4), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-03', user_id: null, points: 1240 },
  { ...baseRow('cp-a-04', 4), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-04', user_id: null, points: 980 },
  { ...baseRow('cp-a-05', 4), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-05', user_id: null, points: 1120 },
  { ...baseRow('cp-a-06', 4), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-06', user_id: null, points: 760 },
  { ...baseRow('cp-a-07', 4), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-07', user_id: null, points: 640 },
  // личный вклад участников моего десятка
  { ...baseRow('cp-a-01-u1', 3), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-01', user_id: 'usr-01', points: 480 },
  { ...baseRow('cp-a-01-u2', 3), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-01', user_id: 'usr-02', points: 400 },
  { ...baseRow(`cp-a-01-me`, 2), challenge_id: CHALLENGE_ACTIVE_ID, ten_id: 'ten-01', user_id: MY_USER_ID, points: 320 },
];

/* ─────────────────────────── правила: типобезопасное чтение ─────────────────────────── */

function isJsonObject(v: JsonValue): v is { [k: string]: JsonValue } {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Достаёт rules.target_points из JsonValue[] без any; null — если правила не числовые. */
export function readTargetPoints(rules: readonly JsonValue[]): number | null {
  for (const item of rules) {
    if (!isJsonObject(item)) continue;
    const tp = item['target_points'];
    if (typeof tp === 'number') return tp;
  }
  return null;
}

/* ─────────────────────────── view-модели для экранов ─────────────────────────── */

export interface LeaderboardEntry {
  position: number;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  points: number;
  ten_id: string;
  ten_name: string;
  is_captain: boolean;
  rank_badge: RankBadge;
  rank_label: string;
  rank_tone: RankTone;
}

export interface TenSummary {
  ten: TensRow;
  members_count: number;
  captain_name: string | null;
}

export interface TenMemberView {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  role: TenMembersRow['role'];
  personal_points: number;
  joined_at: string;
  is_me: boolean;
}

export interface ObligationParty {
  user_id: string;
  display_name: string;
}

export interface PairObligation {
  id: string;
  debtor: ObligationParty;
  creditor: ObligationParty;
  title: string;
  due_date: string;
  status: 'open' | 'done' | 'overdue';
}

export interface ChallengeTenProgress {
  ten_id: string;
  ten_name: string;
  points: number;
}

export interface ChallengeView {
  challenge: ChallengesRow;
  target_points: number;
  my_ten_id: string;
  my_ten_points: number;
  progress_pct: number;
  my_personal_points: number;
  board: ChallengeTenProgress[];
}

export interface TenDetailView {
  ten: TensRow;
  members: TenMemberView[];
  obligations: PairObligation[];
  recent_events: TenEventsRow[];
  active_challenge: ChallengeView | null;
}

/* ─────────────────────────── парные обязательства (витрина E41) ─────────────────────────── */

function party(userId: string): ObligationParty {
  const p = personById(userId);
  return { user_id: p.id, display_name: p.name };
}

const OBLIGATIONS_BY_TEN: Record<string, PairObligation[]> = {
  'ten-01': [
    { id: 'obl-01', debtor: party('usr-02'), creditor: party('usr-01'), title: 'Разобрать юнит-экономику кофейни', due_date: isoDaysAgo(-3), status: 'open' },
    { id: 'obl-02', debtor: party(MY_USER_ID), creditor: party('usr-04'), title: 'Познакомить с поставщиком упаковки', due_date: isoDaysAgo(1), status: 'overdue' },
    { id: 'obl-03', debtor: party('usr-05'), creditor: party(MY_USER_ID), title: 'Дать обратную связь по лендингу', due_date: isoDaysAgo(-6), status: 'open' },
    { id: 'obl-04', debtor: party('usr-01'), creditor: party('usr-06'), title: 'Передать шаблон финмодели', due_date: isoDaysAgo(8), status: 'done' },
    { id: 'obl-05', debtor: party('usr-07'), creditor: party('usr-02'), title: 'Рекомендация двум клиентам на подбор', due_date: isoDaysAgo(-10), status: 'open' },
  ],
};

/* ─────────────────────────── ранги ─────────────────────────── */

function rankOf(position: number): { badge: RankBadge; label: string; tone: RankTone } {
  if (position === 1) return { badge: 'legend', label: 'Легенда', tone: 'gold' };
  if (position <= 3) return { badge: 'master', label: 'Мастер', tone: position === 2 ? 'silver' : 'bronze' };
  if (position <= 10) return { badge: 'pro', label: 'Профи', tone: 'none' };
  return { badge: 'rising', label: 'Растущий', tone: 'none' };
}

/* ─────────────────────────── служебное ─────────────────────────── */

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cloneRow<T extends object>(row: T): T {
  return { ...row };
}

function tenById(tenId: string): TensRow {
  const t = TEN_ROWS.find((x) => x.id === tenId);
  if (!t) throw new Error(`tens-mock: нет десятка ${tenId}`);
  return t;
}

function myMembership(): TenMembersRow {
  const m = TEN_MEMBER_ROWS.find((x) => x.user_id === MY_USER_ID && x.left_at === null);
  if (!m) throw new Error('tens-mock: у демо-пользователя нет активного десятка');
  return m;
}

function buildChallengeView(challenge: ChallengesRow): ChallengeView {
  const target = readTargetPoints(challenge.rules) ?? 0;
  const myTenId = myMembership().ten_id;
  const tenRows = CHALLENGE_PROGRESS_ROWS.filter(
    (p) => p.challenge_id === challenge.id && p.user_id === null,
  );
  const board: ChallengeTenProgress[] = tenRows
    .map((p) => ({ ten_id: p.ten_id, ten_name: tenById(p.ten_id).name, points: p.points }))
    .sort((a, b) => b.points - a.points || a.ten_id.localeCompare(b.ten_id));
  const myTenPoints = tenRows.find((p) => p.ten_id === myTenId)?.points ?? 0;
  const myPersonal =
    CHALLENGE_PROGRESS_ROWS.find(
      (p) => p.challenge_id === challenge.id && p.user_id === MY_USER_ID,
    )?.points ?? 0;
  return {
    challenge: cloneRow(challenge),
    target_points: target,
    my_ten_id: myTenId,
    my_ten_points: myTenPoints,
    progress_pct: target > 0 ? Math.min(100, Math.round((myTenPoints / target) * 100)) : 0,
    my_personal_points: myPersonal,
    board,
  };
}

/* ─────────────────────────── публичный API мока ─────────────────────────── */

/** Все десятки, сортировка по сезонным очкам (рейтинговая витрина E40). */
export async function getTens(): Promise<TenSummary[]> {
  await delay(120);
  return [...TEN_ROWS]
    .sort((a, b) => b.season_points - a.season_points || a.id.localeCompare(b.id))
    .map((ten) => {
      const members = TEN_MEMBER_ROWS.filter((m) => m.ten_id === ten.id && m.left_at === null);
      const captain = ten.captain_user_id ? personById(ten.captain_user_id) : null;
      return {
        ten: cloneRow(ten),
        members_count: members.length,
        captain_name: captain ? captain.name : null,
      };
    });
}

/** Детальная карточка произвольного десятка (E41 по tenId). */
export async function getTenDetail(tenId: string): Promise<TenDetailView> {
  await delay(160);
  const ten = cloneRow(tenById(tenId));
  const members: TenMemberView[] = TEN_MEMBER_ROWS.filter(
    (m) => m.ten_id === tenId && m.left_at === null,
  )
    .sort((a, b) => b.personal_points - a.personal_points || a.user_id.localeCompare(b.user_id))
    .map((m) => {
      const p = personById(m.user_id);
      return {
        user_id: p.id,
        display_name: p.name,
        avatar_url: p.avatarUrl,
        role: m.role,
        personal_points: m.personal_points,
        joined_at: m.joined_at,
        is_me: p.id === MY_USER_ID,
      };
    });
  const active = CHALLENGE_ROWS.find((c) => c.status === 'active');
  return {
    ten,
    members,
    obligations: (OBLIGATIONS_BY_TEN[tenId] ?? []).map((o) => ({ ...o })),
    recent_events: TEN_EVENT_ROWS.filter((e) => e.ten_id === tenId)
      .sort((a, b) => b.event_date.localeCompare(a.event_date))
      .slice(0, 8)
      .map(cloneRow),
    active_challenge: active ? buildChallengeView(active) : null,
  };
}

/** Мой десяток — то же, что getTenDetail, но по MY_USER_ID (домашний срез E41). */
export async function getMyTen(): Promise<TenDetailView> {
  return getTenDetail(myMembership().ten_id);
}

/**
 * Личный топ-20 рейтинга (E80). season: бакет недельных/месячных очков считается
 * по ten_events (R-1), сезон — canonical season-бакет. tenId — фильтр «в рамках
 * десятка» (null = все десятки).
 */
export async function getLeaderboard(
  season: RatingPeriod = 'season',
  tenId: string | null = null,
): Promise<LeaderboardEntry[]> {
  await delay(140);
  const sums = new Map<string, number>();
  for (const e of eventsWithin(season)) {
    if (tenId !== null && e.tenId !== tenId) continue;
    sums.set(e.userId, (sums.get(e.userId) ?? 0) + e.pointsDelta);
  }
  const ranked = [...sums.entries()]
    .filter(([, pts]) => pts > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) // D3-N11
    .slice(0, 20);
  return ranked.map(([userId, points], i) => {
    const p = personById(userId);
    const membership = TEN_MEMBER_ROWS.find((m) => m.user_id === userId && m.left_at === null);
    const ten = membership ? tenById(membership.ten_id) : null;
    const rank = rankOf(i + 1);
    return {
      position: i + 1,
      user_id: p.id,
      display_name: p.name,
      avatar_url: p.avatarUrl,
      points,
      ten_id: ten ? ten.id : '',
      ten_name: ten ? ten.name : '—',
      is_captain: membership ? membership.role === 'captain' : false,
      rank_badge: rank.badge,
      rank_label: rank.label,
      rank_tone: rank.tone,
    };
  });
}

/** Активные челленджи с прогрессом моего десятка и доской остальных (E41/E82). */
export async function getActiveChallenges(): Promise<ChallengeView[]> {
  await delay(120);
  return CHALLENGE_ROWS.filter((c) => c.status === 'active').map(buildChallengeView);
}

/** Служебное: Row-срезы для тестов тестировщика (эмуляция select без фильтра). */
export const __mockTables = {
  tens: () => TEN_ROWS.map(cloneRow),
  ten_members: () => TEN_MEMBER_ROWS.map(cloneRow),
  ten_events: () => TEN_EVENT_ROWS.map(cloneRow),
  ratings: (): RatingsRow[] => RATINGS_ROWS.map(cloneRow),
  challenges: () => CHALLENGE_ROWS.map(cloneRow),
  challenge_progress: () => CHALLENGE_PROGRESS_ROWS.map(cloneRow),
} as const;
