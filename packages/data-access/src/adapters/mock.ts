import type { AuthPort, DataPort, Page } from '../port';
import type {
  AppSettings,
  BlogPost,
  CalendarEventView,
  CalendarMonthView,
  CertificateView,
  ChatMessage,
  ChatSummary,
  CreatePostInput,
  FeatureKey,
  KnowledgeArticleView,
  LeaderRowView,
  ListingOfferView,
  ListingView,
  MySubscriptionsView,
  PostCommentView,
  RsvpDecision,
  RsvpStatusView,
  SubscriptionOptionView,
  SubscriptionPlanRefView,
  TariffPlanView,
  TenDetailView,
  UserAccessRow,
} from '../types';
import { CURRENT_USER_ID, getCalendarMonth } from '../ext/calendar';
import {
  getArticleById,
  getArticles,
  KB_CATEGORY_LABELS,
  type KbArticlesRow,
  type KbCategoryCode,
} from '../ext/knowledge';
import {
  CERTIFICATE_ROWS,
  getCertificates,
  getMySubscriptions,
  getTariffPlans,
  TARIFF_PLAN_ROWS,
} from '../ext/subscriptions';

/**
 * Mock-адаптер для запуска без Supabase-среды (R0-каркас, стенд QA до R0-деплоя D2).
 * Поведение: детерминированные демо-данные; сеть считается «доступной», если mockOnline=true.
 * Экраны при этом проходят все состояния G-3 через переключатели ниже.
 */
let mockOnline = true;
export const setMockOnline = (v: boolean) => {
  mockOnline = v;
};

const now = Date.now();
const iso = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();

const posts: BlogPost[] = [1, 2, 3, 4].map((i) => {
  const text = i === 4
    ? 'Закрытая аналитика рынка: как мы считали unit-экономику десятка. Только для подписчиков.'
    : `Демонстрационный пост №${i}: синтетический контент для витрины R0.`;
  return {
  id: `p${i}`,
  author_id: `u${i}`,
  author_name: ['Анна Ковалёва', 'Дмитрий Орлов', 'Мария Светлова', 'Игорь Тен'][i - 1]!,
  author_avatar_url: null,
  title: `Пост №${i}`,
  body: text,
  media: [],
  text:
    i === 4
      ? 'Закрытая аналитика рынка: как мы считали unit-экономику десятка. Только для подписчиков.'
      : `Демонстрационный пост №${i}: синтетический контент для витрины R0.`,
  image_url: null,
  is_premium: i === 4,
  status: 'published',
  moderation_status: 'approved_auto',
  likes_count: 12 * i,
  comments_count: 3 * i,
  liked_by_me: false,
  created_at: iso(i * 37),
  };
});

const chats: ChatSummary[] = [
  { id: 'c1', type: 'direct', title: 'Дмитрий Орлов', last_message_text: 'Скину выгрузку завтра', last_message_at: iso(4), unread_count: 2, pinned_entity: null },
  { id: 'c2', type: 'project', title: 'Десятка «Запуск за 30 дней»', last_message_text: 'Ментор: встреча в четверг 19:00', last_message_at: iso(52), unread_count: 0, pinned_entity: null },
  { id: 'c3', type: 'contract', title: 'Контракт · займ 800 000 ₽', last_message_text: 'Договор сформирован, жду подпись', last_message_at: iso(180), unread_count: 1, pinned_entity: null },
];

const messages: ChatMessage[] = [
    { id: 'm1', chat_id: 'c1', sender_id: 'u2', kind: 'text', body: 'Привет! Видел твой пост про юнит-экономику', text: 'Привет! Видел твой пост про юнит-экономику',    media_url: null, client_ref: 'm1', client_id: 'm1', read_by: ['me'],    delivered_at: iso(30), delivery: 'read', created_at: iso(30) },
    { id: 'm2', chat_id: 'c1', sender_id: 'me', kind: 'text', body: 'Да, могу скинуть таблицу', text: 'Да, могу скинуть таблицу',    media_url: null, client_ref: 'm2', client_id: 'm2', read_by: [],    delivered_at: iso(28), delivery: 'delivered', created_at: iso(28) },
    { id: 'm3', chat_id: 'c1', sender_id: 'u2', kind: 'text', body: 'Скину выгрузку завтра', text: 'Скину выгрузку завтра',    media_url: null, client_ref: 'm3', client_id: 'm3', read_by: ['me'],    delivered_at: iso(4), delivery: 'read', created_at: iso(4) },
];

/**
 * Демо-витрина: показываем продукт глазами ПРЕМИУМ-подписчика (иначе каждый экран
 * перегорожен AnGateBadge «только для подписчиков»). Реальный доступ считается
 * Supabase RLS/auth в боевом режиме; здесь это только витрина.
 */
const access: UserAccessRow = { user_id: 'me', is_premium: true, features: [] as FeatureKey[] };;

const settings: AppSettings = {
  demo_premium_mode: true,
  auto_moderate_listings: true,
  show_demo_panel: false,
  bot_replies_enabled: true,
  season_starts_at: new Date(Date.now() - 21 * 864e5).toISOString(),
};

/* ==================================================================== */
/* Домены волн Ф1.                                                      */
/* Календарь: делегирование в ../ext/calendar — ровно тот же источник   */
/* и те же данные, что у E30 на прямом моке (переключение на порт не     */
/* вызывает смены картинки/состава — экраны не мигают). RSVP-решения     */
/* порта запоминаются поверх ext-мока, чтобы повторная загрузка месяца   */
/* сохраняла ответ пользователя.                                        */
/* Подписки/тарифы/сертификаты и знания: делегирование в                */
/* ../ext/subscriptions и ../ext/knowledge (доставлены) с               */
/* перепроецированием ext-view → View-типы порта (имена полей View      */
/* сохранены). Десятки/рейтинг: ../ext/tens в пакет не доставлен —       */
/* ниже остаются детерминированные сиды строго по канону DDL 02a.       */
/* Биржа (business) также не доставлена — сид сохранён.                  */
/* ==================================================================== */

/** Канон CHECK event_participants.response → доменный RSVP (порт принимает going/not_going). */
function decisionToRsvp(status: RsvpDecision): RsvpStatusView {
  return status === 'going' ? 'accepted' : 'declined';
}

const rsvpOverrides = new Map<string, RsvpStatusView>();

function applyRsvpOverride(ev: CalendarEventView): CalendarEventView {
  const override = rsvpOverrides.get(ev.id);
  if (override === undefined) return ev;
  return {
    ...ev,
    my_rsvp: override,
    participants: ev.participants.map((p) =>
      p.user_id === CURRENT_USER_ID ? { ...p, response: override } : p,
    ),
  };
}

async function mockCalendarMonth(year: number, month: number): Promise<CalendarMonthView> {
  const m = await getCalendarMonth(year, month);
  return {
    ...m,
    days: m.days.map((d) => ({ ...d, events: d.events.map(applyRsvpOverride) })),
    dayEvents: m.dayEvents.map(applyRsvpOverride),
  };
}

/* ---------------- Комментарии (E14) ---------------- */

const MY_DISPLAY_NAME = 'Алексей Пряхин'; // совпадает с profile() выше

const baseComments: PostCommentView[] = [
  { id: 'pc1', post_id: 'p1', author_id: 'u2', author_name: 'Дмитрий Орлов', author_avatar_url: null, parent_id: null, body: 'Отличный разбор, особенно про маржу.', created_at: iso(30) },
  { id: 'pc2', post_id: 'p1', author_id: 'u3', author_name: 'Мария Светлова', author_avatar_url: null, parent_id: 'pc1', body: 'Поддерживаю, добавил бы ещё юнит по логистике.', created_at: iso(24) },
  { id: 'pc3', post_id: 'p2', author_id: 'u1', author_name: 'Анна Ковалёва', author_avatar_url: null, parent_id: null, body: 'Готово к встрече в четверг, скину материалы.', created_at: iso(60) },
  { id: 'pc4', post_id: 'p3', author_id: 'u4', author_name: 'Игорь Тень', author_avatar_url: null, parent_id: null, body: 'По займу 800к — график платежей ок.', created_at: iso(150) },
];
const addedComments: PostCommentView[] = [];
let commentSeq = 0;

/* ---------------- Биржа листингов (business) ---------------- */

const listings: ListingView[] = [
  { id: 'lst1', kind: 'service', title: 'Запуск за 30 дней', description: 'Услуга сборки запуска сети кофеен: оборудование, первая точка, маркетинг.', price: 3_000_000, status: 'published', author_id: CURRENT_USER_ID, author_name: MY_DISPLAY_NAME, offers_count: 2, created_at: iso(2 * 24 * 60) },
  { id: 'lst2', kind: 'sell', title: 'Оборудование обжарки (б/у)', description: 'Продал бы линию обжарки: ростер, охладитель, фасовка. Состояние отличное.', price: 800_000, status: 'published', author_id: CURRENT_USER_ID, author_name: MY_DISPLAY_NAME, offers_count: 1, created_at: iso(5 * 24 * 60) },
  { id: 'lst3', kind: 'buy', title: 'Кофейня 2.0: ищу обжарочный цех', description: 'Черновик: ищу подрядчика на собственный обжарочный цех для сети.', price: 5_500_000, status: 'draft', author_id: CURRENT_USER_ID, author_name: MY_DISPLAY_NAME, offers_count: 1, created_at: iso(9 * 24 * 60) },
];
let listingSeq = 0;

const offers: ListingOfferView[] = [
  { id: 'of1', listing_id: 'lst1', bidder_id: 'u2', bidder_name: 'Дмитрий Орлов', amount: 500_000, message: 'Вхожу с проверкой метрик на 3 месяца.', status: 'pending', created_at: iso(28 * 60), decided_at: null },
  { id: 'of2', listing_id: 'lst1', bidder_id: 'u5', bidder_name: 'Пётр Гранин', amount: 300_000, message: null, status: 'pending', created_at: iso(20 * 60), decided_at: null },
  { id: 'of3', listing_id: 'lst2', bidder_id: 'u6', bidder_name: 'Елена Соль', amount: 800_000, message: 'Готова подписать на условиях графика.', status: 'pending', created_at: iso(40 * 60), decided_at: null },
  { id: 'of4', listing_id: 'lst3', bidder_id: 'u3', bidder_name: 'Мария Светлова', amount: 250_000, message: 'Интересно после модерации.', status: 'pending', created_at: iso(12 * 60), decided_at: null },
];

/* ---------------- Десятки / рейтинг (tens) ---------------- */
/* TODO-DELIVERY: ../ext/tens.ts в пакет не доставлен — функций           */
/* getLeaderboard()/getMyTen() в доступных источниках нет (grep по        */
/* packages/data-access пуст). Ниже остаются внутренние упрощённые сиды   */
/* по канону DDL 02a; при доставке ext/tens заменить делегированием с      */
/* перепроецированием Row/ext-view → LeaderRowView/TenDetailView без       */
/* изменения сигнатур порта.                                              */

const myTenSeed: TenDetailView = {
  id: 'ten1',
  name: 'Десятка «Запуск за 30 дней»',
  emblem_url: null,
  color: '#7C4DFF',
  bio: 'Десятка резидентов, запускающих бизнес-проекты синдицированными сделками.',
  season_points: 1840,
  captain_user_id: 'u1',
  season_position: 2,
  members: [
    { user_id: 'u1', display_name: 'Анна Ковалёва', role: 'captain', personal_points: 410, joined_at: iso(120 * 24 * 60) },
    { user_id: CURRENT_USER_ID, display_name: MY_DISPLAY_NAME, role: 'member', personal_points: 240, joined_at: iso(90 * 24 * 60) },
    { user_id: 'u2', display_name: 'Дмитрий Орлов', role: 'member', personal_points: 300, joined_at: iso(80 * 24 * 60) },
    { user_id: 'u3', display_name: 'Мария Светлова', role: 'member', personal_points: 180, joined_at: iso(60 * 24 * 60) },
  ],
  my_personal_points: 240,
};

function tenUserRows(): LeaderRowView[] {
  return [...myTenSeed.members]
    .sort((a, b) => b.personal_points - a.personal_points)
    .map((m, i): LeaderRowView => ({
      position: i + 1,
      subject_type: 'user',
      subject_id: m.user_id,
      name: m.display_name,
      color: null,
      total_points: m.personal_points,
      breakdown: {},
    }));
}

const ratingsByPeriod: Record<'week' | 'month' | 'season', LeaderRowView[]> = {
  week: [
    { position: 1, subject_type: 'ten', subject_id: 'ten2', name: 'Десятка «Синдикат»', color: '#FFB300', total_points: 320, breakdown: { deals: 180, learning: 90, challenges: 50 } },
    { position: 2, subject_type: 'ten', subject_id: 'ten1', name: myTenSeed.name, color: myTenSeed.color, total_points: 280, breakdown: { deals: 150, learning: 80, challenges: 50 } },
    { position: 3, subject_type: 'ten', subject_id: 'ten3', name: 'Десятка «Оборот»', color: '#26A69A', total_points: 210, breakdown: { deals: 100, learning: 60, challenges: 50 } },
  ],
  month: [
    { position: 1, subject_type: 'ten', subject_id: 'ten2', name: 'Десятка «Синдикат»', color: '#FFB300', total_points: 1180, breakdown: { deals: 700, learning: 280, challenges: 200 } },
    { position: 2, subject_type: 'ten', subject_id: 'ten1', name: myTenSeed.name, color: myTenSeed.color, total_points: 1040, breakdown: { deals: 620, learning: 220, challenges: 200 } },
    { position: 3, subject_type: 'ten', subject_id: 'ten3', name: 'Десятка «Оборот»', color: '#26A69A', total_points: 890, breakdown: { deals: 480, learning: 210, challenges: 200 } },
  ],
  season: [
    { position: 1, subject_type: 'clan', subject_id: 'clan1', name: 'Клан «Вертикаль»', color: '#EF5350', total_points: 5400, breakdown: { deals: 3200, learning: 1200, challenges: 1000 } },
    { position: 2, subject_type: 'ten', subject_id: 'ten1', name: myTenSeed.name, color: myTenSeed.color, total_points: myTenSeed.season_points, breakdown: { deals: 1050, learning: 440, challenges: 350 } },
    { position: 3, subject_type: 'ten', subject_id: 'ten2', name: 'Десятка «Синдикат»', color: '#FFB300', total_points: 1780, breakdown: { deals: 1000, learning: 430, challenges: 350 } },
  ],
};

/* ---------------- Подписки / тарифы (делегирование в ../ext/subscriptions) --- */

/**
 * Проекция ext-view → MySubscriptionsView порта. Источник данных —
 * ext/subscriptions.getMySubscriptions() (entitlements-мок E40): активный
 * план берётся из карточки с isCurrent=true; цены/название добираются из
 * канонического справочника TARIFF_PLAN_ROWS (в SubscriptionSummary цен нет —
 * поля View сохранены, источник тот же ext-модуль). Опции: активные
 * entitlement kind='plan_option' (в текущем сиде таких нет → пустой массив).
 */
async function mockMySubscriptions(): Promise<MySubscriptionsView> {
  const ext = await getMySubscriptions();
  const current = ext.items.find((i) => i.isCurrent);
  let plan: SubscriptionPlanRefView | null = null;
  if (current !== undefined && current.planCode !== null) {
    const row = TARIFF_PLAN_ROWS.find((p) => p.code === current.planCode);
    if (row !== undefined) {
      plan = {
        code: row.code,
        name: row.name,
        price_month: row.price_month,
        price_year: row.price_year,
        feature_keys: [...current.features],
      };
    }
  }
  const options: SubscriptionOptionView[] = ext.items
    .filter((i) => i.kind === 'plan_option' && i.status === 'active' && i.features.length > 0)
    .map((i) => ({
      // Машинного code в ext-view нет — слабая ссылка entitlementId
      // (ref_id на plan_options в Row-сиде не разворачивается в моке).
      code: i.entitlementId,
      name: i.title,
      price_month: i.amountSnapshot ?? 0,
      feature_key: i.features[0]!,
    }));
  return {
    plan,
    options,
    expires_at: current?.expiresAt ?? null,
    // self_purchase активный план = автопродление; demo-доступ — нет.
    auto_renews: current !== undefined && current.status === 'active',
  };
}

/** Проекция ext/subscriptions.TariffPlan → TariffPlanView порта (имена полей View). */
async function mockTariffPlans(): Promise<TariffPlanView[]> {
  const plans = await getTariffPlans();
  return plans.map((p) => ({
    code: p.code,
    name: p.name,
    price_month: p.priceMonth,
    price_year: p.priceYear,
    features: [...p.featureTitles],
    feature_keys: [...p.features],
    highlight: p.highlight,
    sort_order: p.sortOrder,
  }));
}

/* ---------------- Сертификаты (делегирование в ../ext/subscriptions) --- */

/**
 * Проекция ext/subscriptions.getCertificates() → CertificateView порта.
 * Ext-плитка не несёт article_id/article_title/pdf_url — эти поля View
 * добираются join-ом из канонического Row-сида CERTIFICATE_ROWS того же
 * ext-модуля (тот же источник данных); заголовки статей знаний в моке
 * синтетические (DDL knowledge_articles для этих id не заводился).
 */
const ARTICLE_TITLES_BY_ID: Readonly<Record<string, string>> = {
  '66666666-6666-4666-8666-000000000001': 'Инвестор-минимум: базовая квалификация',
  '66666666-6666-4666-8666-000000000002': 'Займы между участниками: практика',
  '66666666-6666-4666-8666-000000000003': 'Автор проекта: подготовка питча',
};

async function mockMyCertificates(): Promise<CertificateView[]> {
  const items = await getCertificates();
  return items.map((item) => {
    const row = CERTIFICATE_ROWS.find((r) => r.id === item.id);
    return {
      id: item.id,
      number: item.number,
      title: item.title,
      article_id: row?.article_id ?? '',
      article_title: ARTICLE_TITLES_BY_ID[row?.article_id ?? ''] ?? item.title,
      issued_at: item.issuedAt,
      is_paid: item.paid,
      price: item.price,
      pdf_url: row?.pdf_url ?? null,
      status: item.revoked ? 'revoked' : 'issued',
    };
  });
}

/* ---------------- Знания (делегирование в ../ext/knowledge) ----------- */

/** Машинный код категории из строки порта; неизвестная/пустая → без фильтра. */
function toKbCategoryCode(category: string | null | undefined): KbCategoryCode | undefined {
  if (category === null || category === undefined) return undefined;
  return Object.prototype.hasOwnProperty.call(KB_CATEGORY_LABELS, category)
    ? (category as KbCategoryCode)
    : undefined;
}

/** Проекция KbArticlesRow (экст-мок kb_articles) → KnowledgeArticleView порта. */
function toKnowledgeArticleView(row: KbArticlesRow): KnowledgeArticleView {
  return {
    id: row.id,
    title: row.title,
    excerpt: row.excerpt,
    // Блоки {kind:'h'|'p', text} — плоские объекты; interface без индексной
    // сигнатуры прямо к Record<string, unknown> не приводится, поэтому блоки
    // копируются в структурные словари (поверхностная копия дёшева, семантика та же).
    body: row.body.map((block): Record<string, unknown> => ({ kind: block.kind, text: block.text })),
    is_premium: row.is_premium,
    views: row.views,
    // read_minutes в источнике nullable (колонка kb_articles.read_minutes);
    // View ждёт число — отсутствующая оценка проецируется в 0.
    read_minutes: row.read_minutes ?? 0,
    tags: [...row.tags],
    // Категория View — человекочитаемая метка по словарю ext-модуля.
    category: KB_CATEGORY_LABELS[row.category],
    created_at: row.created_at,
  };
}

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(() => resolve(), ms); });
async function net<T>(v: T): Promise<T> {
  await wait(250);
  if (!mockOnline) throw Object.assign(new TypeError('failed to fetch'));
  return v;
}

/**
 * Клиентский uuid v4-подобный для новых сущностей мока (id blog_posts —
 * клиентский PK по канону идемпотентности REZ-04). Хелпера makeId в пакете
 * нет: детерминированный внутри запуска ГПСЧ (старт процесса + счётчик),
 * формат 8-4-4-4-12 с version=4/variant=10xx совместим с uuid-парсерами экранов.
 */
let uuidCounter = 0;
function makeUuid(): string {
  uuidCounter += 1;
  let state = (now ^ Math.imul(uuidCounter, 2654435761)) >>> 0;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
  // h — ровно len младших hex-разрядов беззнакового числа.
  const h = (n: number, len: number): string =>
    (n >>> 0).toString(16).padStart(len, '0').slice(-len);
  const a = next();
  const b = next();
  const c = next();
  const d = next();
  return [
    h(a, 8),
    h(b >>> 16, 4),
    `4${h(c, 3)}`, // version 4
    ((8 + ((d >>> 28) & 3)).toString(16)) + h(d >>> 4, 3), // variant 10xx: ровно 1 hex + 3
    h((a ^ b) >>> 0, 4) + h((c ^ d) >>> 0, 8),
  ].join('-');
}

const auth: AuthPort = {
  async signInWithDemoCode() {
    await net(null);
  },
  async signOut() {},
  async currentUser() {
    return { id: 'me' };
  },
};

export function createMockDataPort(): DataPort {
  return {
    auth,
    communityProfile: () => net({ name: 'АномалиЯ', tagline: 'Эксклюзивное пространство для участников', logo_url: null }),
    profile: (id) =>
      net({ id, display_name: 'Алексей Пряхин', avatar_url: null, bio: 'Основатель сети кофеен', kyc_status: 'verified', onboarding_completed: true }),
    feed: async (cursor, limit = 20) => {
      const items = cursor ? [] : posts.slice(0, limit);
      return net<Page<BlogPost>>({ items, nextCursor: null });
    },
    postById: (id) => net(posts.find((p) => p.id === id) ?? posts[0]!),
    toggleLike: async () => net(undefined),
    createPost: async (input: CreatePostInput) => {
      // Источник тот же, что читает feed: новый пост встаёт в начало posts,
      // поэтому ближайший feed() вернёт его первым (как INSERT blog_posts
      // c created_at now в реальном адаптере).
      await net(null);
      const created: BlogPost = {
        id: makeUuid(),
        author_id: 'me',
        author_name: MY_DISPLAY_NAME,
        author_avatar_url: null,
        title: input.title ?? null,
        body: input.body,
        media: input.media_urls.map((url) => ({ url })),
        // @deprecated производные для UI-R0 (см. types.BlogPost): синхронны канону.
        text: input.title !== undefined && input.title.length > 0
          ? `${input.title}\n${input.body}`
          : input.body,
        image_url: input.media_urls[0] ?? null,
        is_premium: input.is_premium,
        status: 'published',
        // Мок автоодобряет публикации (в реальном адаптере путь модерации
        // решает RPC на сервере); approved_auto — как у сидов ленты выше.
        moderation_status: 'approved_auto',
        likes_count: 0,
        comments_count: 0,
        liked_by_me: false,
        created_at: new Date().toISOString(),
      };
      posts.unshift(created);
      return created;
    },
    chats: () => net(chats),
    messages: async (chatId) => net<Page<ChatMessage>>({ items: messages.filter((m) => m.chat_id === chatId), nextCursor: null }),
    sendMessage: async (chatId, clientId, text) =>
      net({ id: clientId, chat_id: chatId, sender_id: 'me', kind: 'text' as const, body: text, text, media_url: null, client_ref: clientId, client_id: clientId, read_by: [] as string[], delivered_at: null, delivery: 'sent' as const, created_at: new Date().toISOString() }),
    markRead: async () => net(undefined),
    userAccess: () => net(access),
    appSettings: () => net(settings),
    subscribeUserAccess: () => () => undefined,
    subscribeAppSettings: () => () => undefined,
    networkProbe: async () => mockOnline,

    /* ---------------- Домены волн Ф1 ---------------- */

    getCalendarMonth: async (year, month) => net(await mockCalendarMonth(year, month)),
    rsvpEvent: async (eventId, status) => {
      await net(null);
      // Мок живёт в памяти процесса: ответ запоминается поверх ext-календаря
      // (в Supabase это UPSERT event_participants c тем же поведением).
      rsvpOverrides.set(eventId, decisionToRsvp(status));
    },
    postComments: (postId) =>
      net(
        [...baseComments, ...addedComments]
          .filter((c) => c.post_id === postId)
          .sort((a, b) => a.created_at.localeCompare(b.created_at)),
      ),
    addPostComment: async (postId, body) => {
      await net(null);
      commentSeq += 1;
      const created: PostCommentView = {
        id: `pc-new-${commentSeq}`,
        post_id: postId,
        author_id: CURRENT_USER_ID,
        author_name: MY_DISPLAY_NAME,
        author_avatar_url: null,
        parent_id: null,
        body,
        created_at: new Date().toISOString(),
      };
      addedComments.push(created);
      return created;
    },
    myListings: (status) => net(status ? listings.filter((l) => l.status === status) : [...listings]),
    createListing: async (draft) => {
      await net(null);
      listingSeq += 1;
      const created: ListingView = {
        id: `lst-new-${listingSeq}`,
        kind: draft.kind,
        title: draft.title,
        description: draft.description,
        price: draft.price,
        // auto_moderate_listings=true в моке → путь автопроверки (moderating).
        status: settings.auto_moderate_listings ? 'moderating' : 'draft',
        author_id: CURRENT_USER_ID,
        author_name: MY_DISPLAY_NAME,
        offers_count: 0,
        created_at: new Date().toISOString(),
      };
      listings.push(created);
      return created;
    },
    listingOffers: (listingId) => net(offers.filter((o) => o.listing_id === listingId)),
    decideOffer: async (offerId, accept) => {
      await net(null);
      const target = offers.find((o) => o.id === offerId);
      if (target === undefined) return;
      const nowIso = new Date().toISOString();
      target.status = accept ? 'accepted' : 'rejected';
      target.decided_at = nowIso;
      if (accept) {
        // Канон RPC decide_offer: остальные pending этого листинга отклоняются.
        for (const other of offers) {
          if (other.listing_id === target.listing_id && other.id !== target.id && other.status === 'pending') {
            other.status = 'rejected';
            other.decided_at = nowIso;
          }
        }
      }
    },
    leaderboard: (period, tenId) => net(tenId !== undefined ? tenUserRows() : ratingsByPeriod[period] ?? []),
    myTen: () => net(myTenSeed),
    // Делегирование в ../ext/subscriptions (см. проекции mockMySubscriptions /
    // mockTariffPlans / mockMyCertificates выше): экраны после переключения на
    // порт видят ровно те же данные E40/E71/E72, что на прямом ext-моке.
    mySubscriptions: async () => net(await mockMySubscriptions()),
    tariffPlans: async () => net(await mockTariffPlans()),
    myCertificates: async () => net(await mockMyCertificates()),

    // Делегирование в ../ext/knowledge: getArticles/getArticleById c
    // перепроецированием KbArticlesRow → KnowledgeArticleView (category —
    // человекочитаемая метка по KB_CATEGORY_LABELS того же модуля).
    knowledgeArticles: async (category) => {
      const rows = await getArticles(toKbCategoryCode(category));
      return net(rows.map(toKnowledgeArticleView));
    },
    knowledgeArticleById: async (id) => {
      const row = await getArticleById(id);
      return net(row === null ? null : toKnowledgeArticleView(row));
    },
  };
}
