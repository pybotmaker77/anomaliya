/**
 * E05/E06 — мок домена «Уведомления» + глобальный поиск. Файл НОВЫЙ, общие модули не тронуты.
 *
 * Канон строки: NotificationsRow из @anomaliya/types (schema.types.ts, таблица `notifications`).
 * ДИСКРЕПАНСИ (фиксирую явно): ТЗ на волну просит 4 логических типа уведомлений
 * (event/message/finance/system), но в DDL-объединении `notifications.type` таких значений нет
 * ('like'|'comment'|'message'|'challenge'|'application'|'broadcast'|'kyc'|'moderation').
 * Решение без правки схемы: колонка `type` заполняется ближайшим каноническим значением
 * (см. KIND_TO_ROW_TYPE), а логический тип несёт payload.kind (payload — открытый
 * Record<string, JsonValue>). Для экрана дополнительно раскрыты удобные поля kind/title/body.
 *
 * Импорт спецификатора пакета: '@anomaliya/types' и реэкспорт этого модуля из
 * '@anomaliya/data-access' — конвенция монорепо (см. Generic.tsx: '@anomaliya/tokens',
 * '@anomaliya/ui-kit'). Если баррель data-access ещё не реэкспортирует ./ext/notifications —
 * добавить одну строку владельцу пакета.
 */

import type {
  BlogPostsRow,
  EventsCalendarRow,
  NotificationsRow,
  ProjectsRow,
  UserRole,
  UsersRow,
} from '@anomaliya/types';

/* ------------------------------------------------------------------ */
/* Уведомления: модель и мок                                           */
/* ------------------------------------------------------------------ */

/** Логические типы уведомлений по ТЗ волны (несётся в payload.kind). */
export type NotificationKind = 'event' | 'message' | 'finance' | 'system';

/** Строка `notifications` + производные для экрана поля. */
export interface AppNotification extends NotificationsRow {
  /** Дубль payload.kind — чтобы экран не копался в payload. */
  kind: NotificationKind;
  title: string;
  body: string;
}

/** Отображение логического типа в канонический enum колонки `type`. */
const KIND_TO_ROW_TYPE: Record<NotificationKind, NotificationsRow['type']> = {
  event: 'challenge',
  message: 'message',
  finance: 'application',
  system: 'broadcast',
};

const DEMO_USER_ID = 'u-001';
const HOUR_MS = 3_600_000;
const NOW_MS = Date.now();

/** Детерминированный внутри сессии ISO-штамп: «N часов назад от запуска мока». */
function isoFromNow(hoursAgo: number): string {
  return new Date(NOW_MS - hoursAgo * HOUR_MS).toISOString();
}

interface SeedInput {
  id: string;
  hoursAgo: number;
  kind: NotificationKind;
  title: string;
  body: string;
  deepLink: string;
  actorId?: string;
  read?: boolean;
}

function seed(input: SeedInput): AppNotification {
  const ts = isoFromNow(input.hoursAgo);
  return {
    id: input.id,
    created_at: ts,
    updated_at: ts,
    is_seed: true,
    user_id: DEMO_USER_ID,
    type: KIND_TO_ROW_TYPE[input.kind],
    payload: {
      deep_link: input.deepLink,
      kind: input.kind,
      title: input.title,
      body: input.body,
    },
    read_at: input.read === true ? ts : null,
    actor_id: input.actorId ?? null,
    kind: input.kind,
    title: input.title,
    body: input.body,
  };
}

/** 15 seeded-уведомлений: 4 события / 4 сообщения / 4 финансы / 3 система; 6 непрочитанных. */
const SEEDS: readonly SeedInput[] = [
  // сегодня
  { id: 'ntf-001', hoursAgo: 1, kind: 'message', title: 'Лена Ким', body: 'Ответила в чате сделки: «Документы посмотрела, беру».', deepLink: '/app/chat/ch-014', actorId: 'u-002' },
  { id: 'ntf-002', hoursAgo: 3, kind: 'event', title: 'Питч-ночь в «Секторе Чистая»', body: 'Начинается завтра в 19:30. Возьми визитки — мест мало.', deepLink: '/app/event/ev-001' },
  { id: 'ntf-003', hoursAgo: 6, kind: 'finance', title: 'Выплата по договору К-118', body: 'Зачислено +42 500 ₽ от Марка Дорохова. Договор закрыт.', deepLink: '/app/contract/c-118' },
  { id: 'ntf-004', hoursAgo: 8, kind: 'system', title: 'Обнови профиль', body: 'Добавлены новые роли десят. Заполни направление, чтобы тебя находили.', deepLink: '/app/profile', read: true },
  { id: 'ntf-005', hoursAgo: 11, kind: 'message', title: 'Тимур Асланов упомянул тебя', body: '«…спроси у @Марка, он держал такую юнит-экономику» — в комментарии к посту.', deepLink: '/app/post/p-207', actorId: 'u-003', read: true },
  // вчера
  { id: 'ntf-006', hoursAgo: 27, kind: 'finance', title: 'Дедлайн займа «Якорь»', body: 'Через 3 дня платёж 180 000 ₽. Проведи заранее, окно банка узкое.', deepLink: '/app/contract/c-131' },
  { id: 'ntf-007', hoursAgo: 30, kind: 'event', title: 'Ужин синдиката «Горизонт»', body: 'Время перенесено на 20:00, место то же — лофт в Квартале Трубы.', deepLink: '/app/event/ev-002', read: true },
  { id: 'ntf-008', hoursAgo: 33, kind: 'message', title: 'Чат проекта «Вертикаль»', body: 'Новое сообщение: «Смета на климат прилетела, делись мнением до пятницы».', deepLink: '/app/chat/ch-021', actorId: 'u-004' },
  { id: 'ntf-009', hoursAgo: 38, kind: 'system', title: 'KYC пройден', body: 'Проверка пройдена автоматически. Открыты блоки финансовой витрины.', deepLink: '/app/kyc', read: true },
  // позавчера
  { id: 'ntf-010', hoursAgo: 50, kind: 'event', title: 'Челлендж «7 сделок за неделю»', body: 'Открыт набор. Приз — буст профиля на месяц, участие через десятку.', deepLink: '/app/challenge/ch-004' },
  { id: 'ntf-011', hoursAgo: 55, kind: 'finance', title: 'Итоги недели портфеля', body: 'Доходность +2,1%. Две позиции на контроле: «Якорь», «Таксопарк».', deepLink: '/app/portfolio', read: true },
  { id: 'ntf-012', hoursAgo: 60, kind: 'message', title: 'Приглашение в десятку «Маяк»', body: 'Соня Гринёва приглашает: нужны люди с опытом общепита.', deepLink: '/app/ten/t-003', actorId: 'u-005', read: true },
  // ранее
  { id: 'ntf-013', hoursAgo: 96, kind: 'system', title: 'План «Рост» продлён', body: 'Подписка продлена на месяц. Следующее списание — 15 января.', deepLink: '/app/billing', read: true },
  { id: 'ntf-014', hoursAgo: 120, kind: 'event', title: 'Созвон десятков отменён', body: '«Гравитация» перенесла созвон на неопределённый срок.', deepLink: '/app/event/ev-004', read: true },
  { id: 'ntf-015', hoursAgo: 150, kind: 'finance', title: 'Платёж по «Таксопарк Гавань-9»', body: 'Первый транш 63 000 ₽ завершён. Отчёт участника опубликован.', deepLink: '/app/project/pr-004', read: true },
];

/** Изменяемое состояние мока (живёт пока живёт процесс Metro; сброс — перезапуск). */
let mockRows: AppNotification[] = SEEDS.map(seed);

const delay = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Список уведомлений текущего демо-пользователя, свежие сверху. */
export async function getNotifications(): Promise<AppNotification[]> {
  await delay(150);
  return [...mockRows].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Прочитать одно уведомление (идемпотентно). */
export async function markRead(id: string): Promise<void> {
  await delay(60);
  mockRows = mockRows.map((row) =>
    row.id === id && row.read_at === null
      ? { ...row, read_at: new Date().toISOString(), updated_at: new Date().toISOString() }
      : row,
  );
}

/** Прочитать все. */
export async function markAllRead(): Promise<void> {
  await delay(80);
  const ts = new Date().toISOString();
  mockRows = mockRows.map((row) =>
    row.read_at === null ? { ...row, read_at: ts, updated_at: ts } : row,
  );
}

/** Синхронный счётчик непрочитанных (для badge вне цикла загрузки). */
export function unreadCount(rows: ReadonlyArray<AppNotification>): number {
  return rows.filter((row) => row.read_at === null).length;
}

/* ------------------------------------------------------------------ */
/* Группировка по дням                                                 */
/* ------------------------------------------------------------------ */

export interface NotificationDayGroup {
  /** Ключ дня YYYY-MM-DD (стабилен для ключей списка). */
  dayKey: string;
  /** Человекочитаемый заголовок: Сегодня / Вчера / «17 декабря». */
  dayLabel: string;
  items: AppNotification[];
}

const MONTHS_GENITIVE: readonly string[] = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

/** Название месяца в родительном падеже со страховкой от индекса за границами (strict TS). */
export function monthNameGenitive(monthIndex: number): string {
  return MONTHS_GENITIVE[monthIndex] ?? 'месяца';
}

function startOfDay(date: Date): number {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy.getTime();
}

/** Группировка по календарным дням, дни и элементы — свежие сверху. */
export function groupByDays(rows: ReadonlyArray<AppNotification>): NotificationDayGroup[] {
  const todayStart = startOfDay(new Date());
  const buckets = new Map<string, NotificationDayGroup>();
  for (const row of [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const date = new Date(row.created_at);
    const dayKey = row.created_at.slice(0, 10);
    const diffDays = Math.round((todayStart - startOfDay(date)) / 86_400_000);
    const dayLabel =
      diffDays <= 0 ? 'Сегодня' : diffDays === 1 ? 'Вчера' : `${date.getDate()} ${monthNameGenitive(date.getMonth())}`;
    const bucket = buckets.get(dayKey);
    if (bucket) {
      bucket.items.push(row);
    } else {
      buckets.set(dayKey, { dayKey, dayLabel, items: [row] });
    }
  }
  return [...buckets.values()];
}

/* ------------------------------------------------------------------ */
/* Глобальный поиск: мини-коллекции демо-сити «АномалиЯ»              */
/* ------------------------------------------------------------------ */

function rowTimes(hoursAgo: number): { created_at: string; updated_at: string } {
  const ts = isoFromNow(hoursAgo);
  return { created_at: ts, updated_at: ts };
}

interface PostSeed {
  id: string;
  hoursAgo: number;
  authorId: string;
  title: string;
  body: string;
  likes: number;
  comments: number;
  premium?: boolean;
}

function mkPost(seedInput: PostSeed): BlogPostsRow {
  return {
    id: seedInput.id,
    ...rowTimes(seedInput.hoursAgo),
    is_seed: true,
    id_client: `client-${seedInput.id}`,
    author_id: seedInput.authorId,
    business_id: null,
    project_id: null,
    kind: 'post',
    title: seedInput.title,
    body: seedInput.body,
    media: [],
    is_premium: seedInput.premium === true,
    status: 'published',
    deleted_at: null,
    moderation_status: 'approved_auto',
    ai_verdict: null,
    moderation_reason: null,
    likes_count: seedInput.likes,
    comments_count: seedInput.comments,
    edited_at: null,
    published_at: isoFromNow(seedInput.hoursAgo),
  };
}

const MOCK_POSTS: readonly BlogPostsRow[] = [
  mkPost({ id: 'p-201', hoursAgo: 4, authorId: 'u-002', title: 'Рынок Гавани-9 растёт третий месяц подряд', body: 'Разбираем трафик ночных точек: куда переезжают точки и почему арендодатели снижают ставку.', likes: 84, comments: 12 }),
  mkPost({ id: 'p-202', hoursAgo: 9, authorId: 'u-003', title: 'Как мы собрали 1,2 млн на цех вертикальных ферм', body: 'Разбивка раунда по участникам, ошибки в оферте и что бы сделали иначе во втором круге.', likes: 132, comments: 27 }),
  mkPost({ id: 'p-203', hoursAgo: 20, authorId: 'u-001', title: 'Ночной рынок в Квартале Трубы: итоги сезона', body: 'Выручка рядов, средний чек и список тех, кто выходит зимой под навес.', likes: 61, comments: 9 }),
  mkPost({ id: 'p-204', hoursAgo: 28, authorId: 'u-004', title: 'Гайд: первая сделка между десятками без потерь', body: 'Чек-лист проверки контрагента, шаблон расписки и как вести трекинг выплат.', likes: 210, comments: 41, premium: true }),
  mkPost({ id: 'p-205', hoursAgo: 44, authorId: 'u-005', title: 'Кофейня «Пар» открыла вторую точку на Трубе', body: 'Открытие у перехода, найм за неделю и первые цифры маржи — в комментариях разберём.', likes: 97, comments: 18 }),
  mkPost({ id: 'p-206', hoursAgo: 52, authorId: 'u-006', title: 'Разбор: почему сорвался раунд сервиса «Якорь»', body: 'Три причины: размытая unit-экономика, слабый залог и автор без публичной истории.', likes: 145, comments: 33 }),
  mkPost({ id: 'p-207', hoursAgo: 70, authorId: 'u-003', title: 'Итоги питч-ночи в «Секторе Чистая»', body: 'Семь проектов, два предконтракта и один спорный питч про таксопарк Гавани.', likes: 73, comments: 15 }),
  mkPost({ id: 'p-208', hoursAgo: 90, authorId: 'u-002', title: '«Вертикаль»: как считаем доходность без маркетинга', body: 'Считаем юнит на кластере стеллажей, делим риски между четырьмя инвесторами.', likes: 58, comments: 7 }),
];

interface UserSeed {
  id: string;
  hoursAgo: number;
  name: string;
  phone: string;
  roles: UserRole[];
}

function mkUser(seedInput: UserSeed): UsersRow {
  return {
    id: seedInput.id,
    ...rowTimes(seedInput.hoursAgo),
    is_seed: true,
    phone: seedInput.phone,
    display_name: seedInput.name,
    avatar_url: null,
    role_set: seedInput.roles,
    status: 'active',
    blocked_reason: null,
    last_seen_at: isoFromNow(seedInput.hoursAgo / 2),
    deleted_at: null,
  };
}

const MOCK_USERS: readonly UsersRow[] = [
  mkUser({ id: 'u-001', hoursAgo: 1, name: 'Марк Дорохов', phone: '+7 900 001-01-01', roles: ['R1', 'R4'] }),
  mkUser({ id: 'u-002', hoursAgo: 2, name: 'Лена Ким', phone: '+7 900 001-02-02', roles: ['R2'] }),
  mkUser({ id: 'u-003', hoursAgo: 5, name: 'Тимур Асланов', phone: '+7 900 001-03-03', roles: ['R1', 'R3'] }),
  mkUser({ id: 'u-004', hoursAgo: 12, name: 'Соня Гринёва', phone: '+7 900 001-04-04', roles: ['R2', 'R5'] }),
  mkUser({ id: 'u-005', hoursAgo: 26, name: 'Артём Бекетов', phone: '+7 900 001-05-05', roles: ['R1'] }),
  mkUser({ id: 'u-006', hoursAgo: 40, name: 'Вера Луц', phone: '+7 900 001-06-06', roles: ['R3', 'R6'] }),
];

interface EventSeed {
  id: string;
  hoursAgo: number;
  ownerId: string;
  title: string;
  type: EventsCalendarRow['type'];
  startsInHours: number;
  location: string | null;
  online: boolean;
  description: string;
}

function mkEvent(seedInput: EventSeed): EventsCalendarRow {
  return {
    id: seedInput.id,
    ...rowTimes(seedInput.hoursAgo),
    is_seed: true,
    owner_id: seedInput.ownerId,
    title: seedInput.title,
    type: seedInput.type,
    starts_at: new Date(NOW_MS + seedInput.startsInHours * HOUR_MS).toISOString(),
    ends_at: new Date(NOW_MS + (seedInput.startsInHours + 3) * HOUR_MS).toISOString(),
    all_day: false,
    location: seedInput.location,
    is_online: seedInput.online,
    description: seedInput.description,
    project_id: null,
    business_id: null,
    visibility: 'public',
    cancelled_at: null,
  };
}

const MOCK_EVENTS: readonly EventsCalendarRow[] = [
  mkEvent({ id: 'ev-001', hoursAgo: 6, ownerId: 'u-003', title: 'Питч-ночь в «Секторе Чистая»', type: 'event', startsInHours: 20, location: 'Сектор Чистая, ангар 3', online: false, description: 'Семь команд по 6 минут, потом разбор от синдиката «Горизонт».' }),
  mkEvent({ id: 'ev-002', hoursAgo: 30, ownerId: 'u-002', title: 'Ужин синдиката «Горизонт»', type: 'dinner', startsInHours: 72, location: 'Лофт, Квартал Трубы', online: false, description: 'Закрытый ужин: два новых проекта и голосование по займу «Якорю».' }),
  mkEvent({ id: 'ev-003', hoursAgo: 27, ownerId: 'u-001', title: 'Дедлайн выплаты по займу «Якорь»', type: 'deadline', startsInHours: 72, location: null, online: false, description: 'Платёж 180 000 ₽. Провести до 18:00, окно банка узкое.' }),
  mkEvent({ id: 'ev-004', hoursAgo: 120, ownerId: 'u-005', title: 'Созвон десятков «Маяк» × «Гравитация»', type: 'call', startsInHours: 96, location: null, online: true, description: 'Сверка рейтингов сезона и обмен лидами по общепиту.' }),
  mkEvent({ id: 'ev-005', hoursAgo: 50, ownerId: 'u-004', title: 'Старт челленджа «7 сделок за неделю»', type: 'challenge', startsInHours: 120, location: null, online: true, description: 'Зачёт по подписанным договорам, приз — буст профиля.' }),
];

interface ProjectSeed {
  id: string;
  hoursAgo: number;
  authorId: string;
  title: string;
  description: string;
  sector: string;
  raise: number;
  raised: number;
  ticket: number;
  months: number;
  status: ProjectsRow['status'];
}

function mkProject(seedInput: ProjectSeed): ProjectsRow {
  return {
    id: seedInput.id,
    ...rowTimes(seedInput.hoursAgo),
    is_seed: true,
    author_id: seedInput.authorId,
    business_id: null,
    title: seedInput.title,
    cover_url: null,
    description: seedInput.description,
    sector: seedInput.sector,
    raise_amount: seedInput.raise,
    raised_amount: seedInput.raised,
    min_ticket: seedInput.ticket,
    term_months: seedInput.months,
    expected_return_pct: 24,
    risks: ['сезонный спрос', 'арендные каникулы'],
    collateral: 'поручительство автора',
    slots_total: 12,
    status: seedInput.status,
    reject_reason: null,
    listed_at: isoFromNow(seedInput.hoursAgo),
  };
}

const MOCK_PROJECTS: readonly ProjectsRow[] = [
  mkProject({ id: 'pr-001', hoursAgo: 10, authorId: 'u-003', title: 'Цех вертикальных ферм «Вертикаль»', description: 'Кластер стеллажей в Ангаре 3: зелень на район Гавань-9 и кофейни квартала.', sector: 'production', raise: 1_200_000, raised: 840_000, ticket: 50_000, months: 18, status: 'collecting' }),
  mkProject({ id: 'pr-002', hoursAgo: 44, authorId: 'u-005', title: 'Кофейня «Пар» на Трубе', description: 'Вторая точка у перехода Ночной рынок — метры уже подписаны, ждём оборудование.', sector: 'ho.reca', raise: 600_000, raised: 600_000, ticket: 30_000, months: 12, status: 'running' }),
  mkProject({ id: 'pr-003', hoursAgo: 52, authorId: 'u-006', title: 'Сервис заявок «Якорь» для управляек', description: 'Биржа подряда для УК района: заявки, акты, трекинг оплат. Раунд перезапущен.', sector: 'it', raise: 2_400_000, raised: 420_000, ticket: 100_000, months: 24, status: 'collecting' }),
  mkProject({ id: 'pr-004', hoursAgo: 150, authorId: 'u-004', title: 'Таксопарк «Гавань-9»', description: 'Пять машин в каршеринг-пул района, водители из десятков на льготных рейсах.', sector: 'logistics', raise: 3_000_000, raised: 3_000_000, ticket: 150_000, months: 24, status: 'funded' }),
];

/** Результат глобального поиска E06. */
export interface SearchAllResult {
  posts: BlogPostsRow[];
  users: UsersRow[];
  events: EventsCalendarRow[];
  projects: ProjectsRow[];
}

function matches(queryLower: string, ...fields: Array<string | null>): boolean {
  return fields.some((field) => field !== null && field.toLowerCase().includes(queryLower));
}

/**
 * Глобальный поиск по мок-коллекциям выше. Пустой запрос — пустые секции
 * (экран сам решает, показывать подсказку или пустое состояние).
 */
export async function searchAll(query: string): Promise<SearchAllResult> {
  const q = query.trim().toLowerCase();
  await delay(150);
  if (q.length === 0) {
    return { posts: [], users: [], events: [], projects: [] };
  }
  return {
    posts: MOCK_POSTS.filter((post) => matches(q, post.title, post.body)).slice(),
    users: MOCK_USERS.filter((user) => matches(q, user.display_name)).slice(),
    events: MOCK_EVENTS.filter((event) => matches(q, event.title, event.location, event.description)).slice(),
    projects: MOCK_PROJECTS.filter((project) => matches(q, project.title, project.description, project.sector)).slice(),
  };
}
