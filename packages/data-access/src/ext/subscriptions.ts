/** STATUS mock-only до смены на DataPort. */
import type {
  CertificatesRow,
  EntitlementsRow,
  FeatureKey,
  PaymentsDemoRow,
  PlanCode,
  SubscriptionPlansRow,
} from '@anomaliya/types';

/**
 * ext/subscriptions.ts — домен «ПОДПИСКИ / ТАРИФЫ / СЕРТИФИКАТЫ» (E40, E71, E72).
 *
 * Источник формы данных — канон ТЗ-АН1v2-DDL (`supabase/ALL_MIGRATIONS_FINAL.sql`):
 *  - `subscription_plans` (миграция 0002b, строка 209): code ∈ start|growth|syndicate,
 *    price_month ≥ 1000, price_year ≥ price_month·10, ровно одна highlight-строка;
 *  - `app_features` (0002b): словарь гейтинга из ровно 14 ключей (G12/Б-8);
 *  - `entitlements` (0002c, строка 266): status ∈ active|expired|revoked,
 *    revoked_at только при status='revoked', одна активная подписка на пользователя;
 *  - `certificates` (0010, строка 1330): number ~ '^AN-CERT-[0-9]{6}$',
 *    price > 0 только при is_paid = true, pdf_url — http(s) или null;
 *  - `payments_demo` (0010, строка 1352): period ∈ month|year|option, amount > 0,
 *    status ∈ simulated|failed.
 *
 * Это НАДСТРОЙКА мока только для волны экранов подписки: общий слой (`port.ts`, `port`-адаптеры,
 * `mock.ts`) не меняется. Когда в `DataPort` появятся методы тарифов (задача D2), экраны
 * переключат source загрузки на порт, а формат представлений (view-модели ниже) сохранится.
 *
 * Четыре статуса подписки в UI: БД знает три (`active|expired|revoked`), четвёртый `demo`
 * выводится из `kind='demo_mode'` / `granted_by='demo_switch'` — см. `toSubscriptionStatus`.
 */

/** Статус подписки для чипа UI: 3 статусных значения БД + производный «демо». */
export type SubscriptionStatus = 'active' | 'expired' | 'revoked' | 'demo';

/** Порядок карточек/бейджей фич — единый для E71 (сравнение планов) и E40 (состав подписки). */
export const FEATURE_ORDER: readonly FeatureKey[] = [
  'premium_content',
  'search_advanced_filters',
  'knowledge_premium_article',
  'project_financials',
  'project_private_chat',
  'project_documents_premium',
  'contract_full_terms',
  'project_participate',
  'contract_create',
  'business_finance',
  'profile_finance_blocks',
  'ten_private_stats',
  'rating_analytics',
  'certificate_paid_download',
];

/** Справочник фич (аналог seed-таблицы `app_features`: key → title/benefit_text). */
export interface FeatureDictEntry {
  key: FeatureKey;
  title: string;
  benefit: string;
}

export const FEATURES_DICT: Readonly<Record<FeatureKey, FeatureDictEntry>> = {
  premium_content: { key: 'premium_content', title: 'Премиум-контент', benefit: 'Закрытые разборы и аналитика ленты' },
  search_advanced_filters: { key: 'search_advanced_filters', title: 'Умные фильтры поиска', benefit: 'Отбор проектов и людей по метрикам' },
  knowledge_premium_article: { key: 'knowledge_premium_article', title: 'База знаний PRO', benefit: 'Курсы и статьи только для подписчиков' },
  project_financials: { key: 'project_financials', title: 'Финансы проекта', benefit: 'План/факт и юнит-экономика сделок' },
  project_private_chat: { key: 'project_private_chat', title: 'Приватный чат проекта', benefit: 'Круг участников без публичной ленты' },
  project_documents_premium: { key: 'project_documents_premium', title: 'Документы проекта', benefit: 'Отчёты и приложения в полном составе' },
  contract_full_terms: { key: 'contract_full_terms', title: 'Полные условия договора', benefit: 'Ставка, график, обеспечение до подписания' },
  project_participate: { key: 'project_participate', title: 'Участие в сделках', benefit: 'Заявка в проект через RPC project_apply' },
  contract_create: { key: 'contract_create', title: 'Создание договоров', benefit: 'Конструктор займа и публичная оферта' },
  business_finance: { key: 'business_finance', title: 'Финансы бизнеса', benefit: 'Выручка, маржа и кассовые разрывы' },
  profile_finance_blocks: { key: 'profile_finance_blocks', title: 'Финансовые блоки профиля', benefit: 'Показывать цифры партнёрам' },
  ten_private_stats: { key: 'ten_private_stats', title: 'Статистика десятки', benefit: 'Метрики десятки и вклад участника' },
  rating_analytics: { key: 'rating_analytics', title: 'Аналитика рейтингов', benefit: 'Динамика мест за сезон и разбор очков' },
  certificate_paid_download: { key: 'certificate_paid_download', title: 'Платные сертификаты', benefit: 'PDF-сертификаты квалификации' },
};

/* ------------------------------------------------------------------ время мока */

const DAY_MS = 86_400_000;
/** Якорь мока: данные считаются от момента загрузки модуля, чтобы сроки выглядели живыми. */
const NOW = Date.now();
const isoFromNow = (days: number): string => new Date(NOW + days * DAY_MS).toISOString();
const isoMonthAgo = (monthsBack: number, dayOfMonth: number): string => {
  const d = new Date(NOW);
  d.setMonth(d.getMonth() - monthsBack, dayOfMonth);
  d.setHours(11, 24, 0, 0);
  return d.toISOString();
};

const CURRENT_USER_ID = 'me';
const MOCK_LATENCY_MS = 300;

const delay = (ms: number): Promise<void> =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/* ------------------------------------------------------- справочник тарифов (rows) */

const START_FEATURES: readonly FeatureKey[] = ['premium_content', 'search_advanced_filters'];

const GROWTH_FEATURES: readonly FeatureKey[] = [
  ...START_FEATURES,
  'knowledge_premium_article',
  'project_financials',
  'project_private_chat',
  'project_documents_premium',
  'contract_full_terms',
  'project_participate',
  'contract_create',
  'business_finance',
  'profile_finance_blocks',
  'ten_private_stats',
  'rating_analytics',
];

const SYNDICATE_FEATURES: readonly FeatureKey[] = [...GROWTH_FEATURES, 'certificate_paid_download'];

/** Строки `subscription_plans` (code ∈ start|growth|syndicate, ровно один highlight). */
export const TARIFF_PLAN_ROWS: readonly SubscriptionPlansRow[] = [
  {
    id: 'a1000000-0000-4000-8000-000000000057',
    created_at: isoFromNow(-400),
    updated_at: isoFromNow(-31),
    is_seed: true,
    code: 'start',
    name: 'Старт',
    price_month: 4900,
    price_year: 49000,
    features: ['Премиум-контент ленты', 'Умные фильтры поиска', 'Профиль и участие в жизни сообщества'],
    feature_keys: [...START_FEATURES],
    highlight: false,
    sort_order: 1,
    active: true,
  },
  {
    id: 'b2000000-0000-4000-8000-000000000057',
    created_at: isoFromNow(-400),
    updated_at: isoFromNow(-14),
    is_seed: true,
    code: 'growth',
    name: 'Рост',
    price_month: 14900,
    price_year: 149000,
    features: [
      'Всё из тарифа «Старт»',
      'Финансы и документы проектов',
      'Сделки и договоры: полный доступ',
      'Статистика десятки и аналитика рейтингов',
    ],
    feature_keys: [...GROWTH_FEATURES],
    highlight: true,
    sort_order: 2,
    active: true,
  },
  {
    id: 'c3000000-0000-4000-8000-000000000057',
    created_at: isoFromNow(-400),
    updated_at: isoFromNow(-6),
    is_seed: true,
    code: 'syndicate',
    name: 'Синдикат · годовой',
    price_month: 29900,
    price_year: 358800,
    features: [
      'Всё из тарифа «Рост»',
      'Платные сертификаты квалификации',
      'Годовой период: 12 месяцев по цене 12 + поддержка 24/7',
      'Приоритетный разбор заявок модератором',
    ],
    feature_keys: [...SYNDICATE_FEATURES],
    highlight: false,
    sort_order: 3,
    active: true,
  },
];

/** Карточка тарифа для E71 (представление строки `subscription_plans`). */
export interface TariffPlan {
  code: PlanCode;
  name: string;
  tagline: string;
  priceMonth: number;
  /**null — годовой период недоступен (в моке доступен у всех трёх). */
  priceYear: number | null;
  /** Выгода годового периода в рублях: price_month·12 − price_year. */
  yearSaving: number | null;
  features: readonly FeatureKey[];
  featureTitles: readonly string[];
  highlight: boolean;
  sortOrder: number;
}

const TAGLINES: Readonly<Record<PlanCode, string>> = {
  start: 'Первый шаг: лента, поиск и сообщество',
  growth: 'Для тех, кто ведёт сделки и проекты',
  syndicate: 'Максимум возможностей на год вперёд',
};

function toTariffPlan(row: SubscriptionPlansRow): TariffPlan {
  const featureKeys = row.feature_keys.filter((k): k is FeatureKey => k in FEATURES_DICT);
  return {
    code: row.code,
    name: row.name,
    tagline: TAGLINES[row.code],
    priceMonth: row.price_month,
    priceYear: row.price_year,
    yearSaving: row.price_year === null ? null : Math.max(row.price_month * 12 - row.price_year, 0),
    features: featureKeys,
    featureTitles: row.features.filter((f): f is string => typeof f === 'string'),
    highlight: row.highlight,
    sortOrder: row.sort_order,
  };
}

/** Строка матрицы сравнения планов на E71. */
export interface TariffComparisonRow {
  key: FeatureKey;
  title: string;
  benefit: string;
  includedIn: readonly PlanCode[];
}

/* ------------------------------------------------------------- entitlements (rows) */

/**
 * Строки `entitlements` текущего демо-пользователя: по одной на каждый статус UI.
 * Соблюдены CHECK-констрейнты: feature_keys непустой, expires_at > starts_at,
 * revoked_at только у status='revoked', ровно одна активная subscription_plan.
 * Замечание: `ref_id` строки plan_option — слабая ссылка на seed-строку `plan_options`
 * (триггер trg_entitlements_ref_exists проверяется только на сервере, в моке не воспроизводится).
 */
export const ENTITLEMENT_ROWS: readonly EntitlementsRow[] = [
  {
    id: '22222222-2222-4222-8222-000000000001',
    created_at: isoFromNow(-12),
    updated_at: isoFromNow(-12),
    is_seed: true,
    user_id: CURRENT_USER_ID,
    kind: 'subscription_plan',
    ref_id: 'b2000000-0000-4000-8000-000000000057',
    feature_keys: [...GROWTH_FEATURES],
    status: 'active',
    starts_at: isoFromNow(-12),
    expires_at: isoFromNow(18),
    granted_by: 'self_purchase',
    amount_snapshot: 14900,
    revoked_at: null,
  },
  {
    id: '22222222-2222-4222-8222-000000000002',
    created_at: isoFromNow(-232),
    updated_at: isoFromNow(-190),
    is_seed: true,
    user_id: CURRENT_USER_ID,
    kind: 'subscription_plan',
    ref_id: 'a1000000-0000-4000-8000-000000000057',
    feature_keys: [...START_FEATURES],
    status: 'expired',
    starts_at: isoFromNow(-232),
    expires_at: isoFromNow(-190),
    granted_by: 'self_purchase',
    amount_snapshot: 4900,
    revoked_at: null,
  },
  {
    id: '22222222-2222-4222-8222-000000000003',
    created_at: isoFromNow(-96),
    updated_at: isoFromNow(-40),
    is_seed: true,
    user_id: CURRENT_USER_ID,
    kind: 'plan_option',
    ref_id: '33333333-3333-4333-8333-000000000001',
    feature_keys: ['project_financials'],
    status: 'revoked',
    starts_at: isoFromNow(-96),
    expires_at: isoFromNow(-40),
    granted_by: 'admin',
    amount_snapshot: 1900,
    revoked_at: isoFromNow(-40),
  },
  {
    id: '22222222-2222-4222-8222-000000000004',
    created_at: isoFromNow(-3),
    updated_at: isoFromNow(-3),
    is_seed: true,
    user_id: CURRENT_USER_ID,
    kind: 'demo_mode',
    ref_id: null,
    feature_keys: ['rating_analytics', 'ten_private_stats'],
    status: 'active',
    starts_at: isoFromNow(-3),
    expires_at: isoFromNow(7),
    granted_by: 'demo_switch',
    amount_snapshot: null,
    revoked_at: null,
  },
];

/** План по id справочника (для подстановки названия в карточку подписки). */
function planById(refId: string | null): SubscriptionPlansRow | null {
  if (refId === null) return null;
  return TARIFF_PLAN_ROWS.find((p) => p.id === refId) ?? null;
}

function toSubscriptionStatus(row: EntitlementsRow): SubscriptionStatus {
  if (row.status === 'revoked') return 'revoked';
  if (row.status === 'expired') return 'expired';
  if (row.kind === 'demo_mode' || row.granted_by === 'demo_switch') return 'demo';
  return 'active';
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.max(Math.ceil((new Date(toIso).getTime() - new Date(fromIso).getTime()) / DAY_MS), 0);
}

/** Карточка моей подписки на E40 (представление строки `entitlements`). */
export interface SubscriptionSummary {
  entitlementId: string;
  planCode: PlanCode | null;
  kind: EntitlementsRow['kind'];
  title: string;
  subtitle: string;
  status: SubscriptionStatus;
  startsAt: string;
  expiresAt: string | null;
  /** Дней до окончания (0 — срок истёк / бессрочно). */
  daysLeft: number;
  /** Срок показан как «бессрочно» (demo-правки администратора). */
  indefinite: boolean;
  amountSnapshot: number | null;
  features: readonly FeatureKey[];
  /** Активная подписка-план — та, что даёт текущий уровень доступа. */
  isCurrent: boolean;
  /** Показать кнопку продления/подключения. */
  actionable: boolean;
}

function firstFeatureTitle(keys: readonly FeatureKey[]): string {
  for (const key of keys) return FEATURES_DICT[key].title;
  return 'Доступ';
}

function toSubscriptionSummary(row: EntitlementsRow): SubscriptionSummary {
  const status = toSubscriptionStatus(row);
  const plan = planById(row.ref_id);
  const indefinite = row.expires_at === null;
  const features = row.feature_keys.filter((k): k is FeatureKey => k in FEATURES_DICT);
  const subtitle =
    plan !== null
      ? `${firstFeatureTitle(features)} и ещё ${Math.max(features.length - 1, 0)}`
      : row.kind === 'demo_mode'
        ? 'Демо-доступ включён вручную, права сгорают автоматически'
        : 'Разовая опция доступа';
  return {
    entitlementId: row.id,
    planCode: plan?.code ?? null,
    kind: row.kind,
    title: plan?.name ?? (row.kind === 'plan_option' ? 'Опция «Финансы проекта»' : 'Демо-доступ PRO'),
    subtitle,
    status,
    startsAt: row.starts_at,
    expiresAt: row.expires_at,
    daysLeft: indefinite ? 0 : daysBetween(isoFromNow(0), row.expires_at),
    indefinite,
    amountSnapshot: row.amount_snapshot,
    features,
    isCurrent: row.kind === 'subscription_plan' && status === 'active',
    actionable: status === 'expired' || status === 'revoked',
  };
}

/* ------------------------------------------------------------ payments_demo (rows) */

interface PaymentSeed {
  monthsBack: number;
  day: number;
  planCode: PlanCode | null;
  optionCode: string | null;
  period: PaymentsDemoRow['period'];
  amount: number;
  status: PaymentsDemoRow['status'];
}

/** История списаний за 6 месяцев: апгрейд start → growth, сбой платежа, продления. */
const PAYMENT_SEED: readonly PaymentSeed[] = [
  { monthsBack: 5, day: 8, planCode: 'start', optionCode: null, period: 'month', amount: 4900, status: 'simulated' },
  { monthsBack: 4, day: 8, planCode: 'growth', optionCode: null, period: 'month', amount: 14900, status: 'simulated' },
  { monthsBack: 3, day: 8, planCode: 'growth', optionCode: 'invest_radar', period: 'option', amount: 1900, status: 'simulated' },
  { monthsBack: 2, day: 8, planCode: 'growth', optionCode: null, period: 'month', amount: 14900, status: 'failed' },
  { monthsBack: 1, day: 8, planCode: 'growth', optionCode: null, period: 'month', amount: 14900, status: 'simulated' },
  { monthsBack: 0, day: 8, planCode: 'growth', optionCode: null, period: 'month', amount: 14900, status: 'simulated' },
];

export const PAYMENT_ROWS: readonly PaymentsDemoRow[] = PAYMENT_SEED.map((seed, index) => ({
  id: `44444444-4444-4444-8444-00000000000${index + 1}`,
  created_at: isoMonthAgo(seed.monthsBack, seed.day),
  updated_at: isoMonthAgo(seed.monthsBack, seed.day),
  is_seed: true,
  user_id: CURRENT_USER_ID,
  plan_code: seed.planCode,
  option_code: seed.optionCode,
  period: seed.period,
  amount: seed.amount,
  status: seed.status,
  simulated_at: isoMonthAgo(seed.monthsBack, seed.day),
}));

/** Платёж в истории на E40. */
export interface PaymentHistoryItem {
  id: string;
  title: string;
  periodLabel: string;
  amount: number;
  simulatedAt: string;
  succeeded: boolean;
}

const PERIOD_LABEL: Readonly<Record<PaymentsDemoRow['period'], string>> = {
  month: 'помесячно',
  year: 'годовой период',
  option: 'доп. опция',
};

function planNameByCode(code: string | null): string {
  const plan = TARIFF_PLAN_ROWS.find((p) => p.code === code);
  return plan?.name ?? 'Опция «Финансы проекта»';
}

function toPaymentItem(row: PaymentsDemoRow): PaymentHistoryItem {
  return {
    id: row.id,
    title: row.option_code !== null ? `Опция · ${planNameByCode(row.plan_code)}` : `Подписка «${planNameByCode(row.plan_code)}»`,
    periodLabel: PERIOD_LABEL[row.period],
    amount: row.amount,
    simulatedAt: row.simulated_at,
    succeeded: row.status === 'simulated',
  };
}

/* ------------------------------------------------------------------ сертификаты */

/** Строки `certificates` (number ~ '^AN-CERT-[0-9]{6}$', цена только у is_paid). */
export const CERTIFICATE_ROWS: readonly CertificatesRow[] = [
  {
    id: '55555555-5555-4555-8555-000000000001',
    created_at: isoFromNow(-74),
    updated_at: isoFromNow(-74),
    is_seed: true,
    user_id: CURRENT_USER_ID,
    article_id: '66666666-6666-4666-8666-000000000001',
    number: 'AN-CERT-000184',
    title: 'Инвестор: базовая квалификация',
    issued_at: isoFromNow(-74),
    is_paid: false,
    price: null,
    pdf_url: null,
    status: 'issued',
  },
  {
    id: '55555555-5555-4555-8555-000000000002',
    created_at: isoFromNow(-38),
    updated_at: isoFromNow(-38),
    is_seed: true,
    user_id: CURRENT_USER_ID,
    article_id: '66666666-6666-4666-8666-000000000002',
    number: 'AN-CERT-000207',
    title: 'Займы между участниками: практика',
    issued_at: isoFromNow(-38),
    is_paid: true,
    price: 990,
    pdf_url: 'https://cdn.anomaliya.example/certs/AN-CERT-000207.pdf',
    status: 'issued',
  },
  {
    id: '55555555-5555-4555-8555-000000000003',
    created_at: isoFromNow(-151),
    updated_at: isoFromNow(-60),
    is_seed: true,
    user_id: CURRENT_USER_ID,
    article_id: '66666666-6666-4666-8666-000000000003',
    number: 'AN-CERT-000119',
    title: 'Автор проекта: подготовка питча',
    issued_at: isoFromNow(-151),
    is_paid: false,
    price: null,
    pdf_url: null,
    status: 'revoked',
  },
];

/** Плитка сертификата на E40. */
export interface CertificateItem {
  id: string;
  number: string;
  title: string;
  issuedAt: string;
  paid: boolean;
  price: number | null;
  /** Скачивание PDF закрыто гейтом `certificate_paid_download` (тариф «Синдикат»). */
  downloadLocked: boolean;
  hasPdf: boolean;
  revoked: boolean;
}

function toCertificateItem(row: CertificatesRow): CertificateItem {
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    issuedAt: row.issued_at,
    paid: row.is_paid,
    price: row.price,
    downloadLocked: row.is_paid,
    hasPdf: row.pdf_url !== null,
    revoked: row.status === 'revoked',
  };
}

/* ---------------------------------------------------------------------- сезон */

/** Прогресс сезона (в реале — `app_settings.season_starts_at` + рейтинг сезона). */
export interface SeasonProgress {
  title: string;
  startsAt: string;
  endsAt: string;
  elapsedPct: number;
  daysLeft: number;
  myPoints: number;
  targetPoints: number;
  personalRank: number;
}

const SEASON_TOTAL_DAYS = 90;
const SEASON_ELAPSED_DAYS = 21;

function buildSeasonProgress(): SeasonProgress {
  const startsAt = isoFromNow(-SEASON_ELAPSED_DAYS);
  const endsAt = isoFromNow(SEASON_TOTAL_DAYS - SEASON_ELAPSED_DAYS);
  return {
    title: 'Сезон 3 · Десятки',
    startsAt,
    endsAt,
    elapsedPct: Math.round((SEASON_ELAPSED_DAYS / SEASON_TOTAL_DAYS) * 100),
    daysLeft: SEASON_TOTAL_DAYS - SEASON_ELAPSED_DAYS,
    myPoints: 1240,
    targetPoints: 2000,
    personalRank: 7,
  };
}

/* --------------------------------------------------------------- форматтеры */

const MONTHS_RU: readonly string[] = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
];

/**
 * Дата для UI без Intl: Hermes-сборки RN не гарантируют `Intl.DateTimeFormat`
 * во всех локалях, поэтому формат «12 мар 2026» собирается вручную.
 */
export function formatDateRu(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MONTHS_RU[d.getMonth()]} ${d.getFullYear()}`;
}

/** Склонение «день/дня/дней» для счётчиков остатка срока. */
export function pluralDays(days: number): string {
  const mod100 = days % 100;
  const mod10 = days % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'дней';
  if (mod10 === 1) return 'день';
  if (mod10 >= 2 && mod10 <= 4) return 'дня';
  return 'дней';
}

/* --------------------------------------------------------------- API мока */

/** Единый ответ E40: мои подписки + история платежей + прогресс сезона. */
export interface MySubscriptionsView {
  items: readonly SubscriptionSummary[];
  payments: readonly PaymentHistoryItem[];
  season: SeasonProgress;
}

const STATUS_RANK: Readonly<Record<SubscriptionStatus, number>> = {
  active: 0,
  demo: 1,
  expired: 2,
  revoked: 3,
};

/** E40: карточки моих подписок (по одному на статус), история 6 мес и прогресс сезона. */
export async function getMySubscriptions(): Promise<MySubscriptionsView> {
  await delay(MOCK_LATENCY_MS);
  const items = ENTITLEMENT_ROWS.map(toSubscriptionSummary).sort(
    (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || b.startsAt.localeCompare(a.startsAt),
  );
  return {
    items,
    payments: PAYMENT_ROWS.map(toPaymentItem).sort((a, b) => b.simulatedAt.localeCompare(a.simulatedAt)),
    season: buildSeasonProgress(),
  };
}

/** E71: три активных плана (базовый / премиум / годовой) в порядке sort_order. */
export async function getTariffPlans(): Promise<TariffPlan[]> {
  await delay(MOCK_LATENCY_MS);
  return TARIFF_PLAN_ROWS.filter((row) => row.active)
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(toTariffPlan);
}

/** E71: матрица сравнения планов по всем 14 ключам словаря гейтинга. */
export async function getTariffComparison(): Promise<TariffComparisonRow[]> {
  await delay(MOCK_LATENCY_MS);
  const plans = TARIFF_PLAN_ROWS.filter((row) => row.active).sort((a, b) => a.sort_order - b.sort_order);
  return FEATURE_ORDER.map((key) => ({
    key,
    title: FEATURES_DICT[key].title,
    benefit: FEATURES_DICT[key].benefit,
    includedIn: plans.filter((p) => p.feature_keys.includes(key)).map((p) => p.code),
  }));
}

/** E40: сертификаты пользователя (плитки), свежие сверху, отозванные — в конец. */
export async function getCertificates(): Promise<CertificateItem[]> {
  await delay(MOCK_LATENCY_MS);
  return CERTIFICATE_ROWS.map(toCertificateItem).sort(
    (a, b) => Number(a.revoked) - Number(b.revoked) || b.issuedAt.localeCompare(a.issuedAt),
  );
}

/** Отдельный доступ к истории платежей (E42 «Финансы», дублировать мок незачем). */
export async function getPaymentHistory(): Promise<PaymentHistoryItem[]> {
  await delay(MOCK_LATENCY_MS);
  return PAYMENT_ROWS.map(toPaymentItem).sort((a, b) => b.simulatedAt.localeCompare(a.simulatedAt));
}

/** Текущий активный план демо-пользователя (для подсветки «ваш тариф» на E71). */
export async function getCurrentPlanCode(): Promise<PlanCode | null> {
  await delay(MOCK_LATENCY_MS);
  const active = ENTITLEMENT_ROWS.find(
    (row) => row.kind === 'subscription_plan' && row.status === 'active' && row.user_id === CURRENT_USER_ID,
  );
  return planById(active?.ref_id ?? null)?.code ?? null;
}
