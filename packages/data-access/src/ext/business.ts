/** STATUS mock-only до смены на DataPort. */
/**
 * data-access/ext/business — мок домена «МОЙ БИЗНЕС» (Э60).
 *
 * Канон сверки:
 *  - packages/types/src/schema.types.ts → `BusinessesRow` (таблица public.businesses, миграция 0007);
 *  - supabase/ALL_MIGRATIONS_FINAL.sql:722 `CREATE TABLE public.businesses` — поля name / industry(CHECK 10 значений)
 *    / stage(CHECK idea|u1m|1_10m|over_10m) / finance jsonb / logo_url / site_url / tg_url / project_id;
 *  - верификация владельца живёт НЕ в businesses, а в profiles.kyc_status ('none'|'in_progress'|'verified')
 *    и profiles.verified_at — см. schema.types.ts `ProfilesRow`.
 *
 * ВНИМАНИЕ (сознательное расширение, не правка канона): таблиц `listings` и `listing_offers` в
 * ALL_MIGRATIONS_FINAL.sql НЕТ — в DDL есть только ключи модерации item_type IN ('listing_project','listing_contract')
 * (строки 653/679) и `contract_offers` (строка 934). Поэтому Row-типы листингов объявлены здесь, как ext-домен,
 * по формату канона: id/created_at/updated_at/is_seed (RowBase) + varchar+CHECK → union-типы (G2),
 * суммы numeric(12,0) → number, timestamps → ISO-строки на границе PostgREST.
 * Структурно `ListingOffersRow` повторяет `ContractOffersRow` (amount_offered/message/status/decided_at),
 * чтобы переход на реальный DDL был механическим.
 */

import type { BusinessesRow, ProfilesRow, RowBase } from '@anomaliya/types';

/* ────────────────────────────── ext Row-типы ────────────────────────────── */

/** Тип листинга. varchar(12) + CHECK (kind IN ('buy','sell','service')). */
export type ListingKind = 'buy' | 'sell' | 'service';

/** Статус листинга. varchar(12) + CHECK (status IN ('draft','published','closed')). */
export type ListingStatus = 'draft' | 'published' | 'closed';

/** Статус оффера. Зеркало CK_contract_offers_status (ALL_MIGRATIONS_FINAL.sql:947). */
export type ListingOfferStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';

/** Таблица `listings` (ext, поверх businesses). */
export interface ListingsRow extends RowBase {
  business_id: string;
  kind: ListingKind;
  /** varchar(120), как CK_businesses_name. */
  title: string;
  /** text, ≤ 2000, как CK_businesses_description. */
  description: string | null;
  /** numeric(12,0), CHECK BETWEEN 10000 AND 100000000; null — «цена по договорённости». */
  price: number | null;
  status: ListingStatus;
  published_at: string | null;
  closed_at: string | null;
  views_count: number;
}

/** Таблица `listing_offers` (ext). */
export interface ListingOffersRow extends RowBase {
  listing_id: string;
  /** автор оффера (users.id). */
  bidder_user_id: string;
  /** денормализовано для мока; в проде — join к users.display_name. */
  bidder_name: string;
  /** numeric(12,0), как CK_contract_offers_amount_offered. */
  amount_offered: number;
  /** varchar(300). */
  message: string | null;
  status: ListingOfferStatus;
  decided_at: string | null;
}

/* ────────────────────────────── агрегат профиля ────────────────────────────── */

/** Диапазон выручки из businesses.stage (CK_businesses_stage). */
export type RevenueRange = 'idea' | 'do_1m' | '1_10m' | 'over_10m';

/** Шапка Э60: бизнес + верификация владельца + диапазон выручки. */
export interface MyBusinessProfile {
  business: BusinessesRow;
  /** profiles.kyc_status — источник истины верификации (в businesses такой колонки нет). */
  kyc_status: ProfilesRow['kyc_status'];
  verified: boolean;
  verified_at: string | null;
  revenue_range: RevenueRange;
  /** Подпись диапазона для UI, напр. «выручка 1–10 млн ₽ / мес». */
  revenue_range_label: string;
  /** Сырой businesses.finance (в проде скрыт RLS без entitlement business_finance). */
  finance: Record<string, unknown>;
}

/** Вход createListing — черновик без системных полей. */
export interface CreateListingDraft {
  title: string;
  kind: ListingKind;
  description?: string;
  price?: number | null;
}

/* ────────────────────────────── мок-данные ────────────────────────────── */

const OWNER_ID = '3f2a1c9d-1111-4a7b-9a10-4d5e6f708090';
const BUSINESS_ID = 'b7e4d0c1-2222-4c2d-8f31-9a0b1c2d3e4f';

const STAGE_TO_RANGE: Record<BusinessesRow['stage'], RevenueRange> = {
  idea: 'idea',
  u1m: 'do_1m',
  '1_10m': '1_10m',
  over_10m: 'over_10m',
};

const RANGE_LABEL: Record<RevenueRange, string> = {
  idea: 'выручка пока нулевая',
  do_1m: 'выручка до 1 млн ₽ / мес',
  '1_10m': 'выручка 1–10 млн ₽ / мес',
  over_10m: 'выручка свыше 10 млн ₽ / мес',
};

/** Одна запись businesses (единственный бизнес демо-пользователя). */
const BUSINESS: BusinessesRow = {
  id: BUSINESS_ID,
  owner_id: OWNER_ID,
  name: 'Пекарня «Хлеб и дым»',
  industry: 'retail',
  city: 'Казань',
  stage: '1_10m',
  description:
    'Ремесленная пекарня: 2 точки, собственное производство, доставка по городу. Ищем оборудование и партнёров.',
  finance: { revenue_month_avg: 1_850_000, margin_pct: 22, staff: 11, debts: 0 },
  logo_url: null,
  site_url: 'https://hleb-i-dym.example.ru',
  tg_url: 'https://t.me/hleb_i_dym',
  project_id: null,
  created_at: '2026-02-11T09:15:00.000Z',
  updated_at: '2026-12-14T12:02:00.000Z',
  is_seed: true,
};

const LISTINGS: readonly ListingsRow[] = [
  {
    id: 'l0000001-3333-4444-8888-1c2d3e4f5a61',
    business_id: BUSINESS_ID,
    kind: 'sell',
    title: 'Онлайн-школа кондитеров, 340 учеников',
    description: 'Готовый цифровой актив: платформа, база учеников, 4 курса. Продаём из-за фокуса на пекарне.',
    price: 350_000,
    status: 'published',
    published_at: '2026-11-20T10:00:00.000Z',
    closed_at: null,
    views_count: 412,
    created_at: '2026-11-18T08:30:00.000Z',
    updated_at: '2026-12-10T16:45:00.000Z',
    is_seed: true,
  },
  {
    id: 'l0000002-3333-4444-8888-1c2d3e4f5a62',
    business_id: BUSINESS_ID,
    kind: 'buy',
    title: 'Куплю подовую печь б/у, до 2 камер',
    description: 'Второй цех запускаем в феврале. Рассмотрю варианты с демонтажем и доставкой по РТ.',
    price: 220_000,
    status: 'published',
    published_at: '2026-12-02T07:20:00.000Z',
    closed_at: null,
    views_count: 96,
    created_at: '2026-12-01T19:05:00.000Z',
    updated_at: '2026-12-05T11:11:00.000Z',
    is_seed: true,
  },
  {
    id: 'l0000003-3333-4444-8888-1c2d3e4f5a63',
    business_id: BUSINESS_ID,
    kind: 'service',
    title: 'Кейтеринг выпечки на мероприятия',
    description: 'Поставка круассанов и хлебов на кофейни и офисы. От 50 позиций, свой курьер.',
    price: 90_000,
    status: 'published',
    published_at: '2026-10-05T09:00:00.000Z',
    closed_at: null,
    views_count: 1_204,
    created_at: '2026-10-04T14:00:00.000Z',
    updated_at: '2026-11-28T09:30:00.000Z',
    is_seed: true,
  },
  {
    id: 'l0000004-3333-4444-8888-1c2d3e4f5a64',
    business_id: BUSINESS_ID,
    kind: 'sell',
    title: 'Кофейня у метро «Яшьлек» — готовый бизнес',
    description: 'Черновик: считаем финальную оценку перед публикацией, собраны фото и выписка P&L.',
    price: 1_450_000,
    status: 'draft',
    published_at: null,
    closed_at: null,
    views_count: 0,
    created_at: '2026-12-15T13:40:00.000Z',
    updated_at: '2026-12-18T18:20:00.000Z',
    is_seed: true,
  },
  {
    id: 'l0000005-3333-4444-8888-1c2d3e4f5a65',
    business_id: BUSINESS_ID,
    kind: 'service',
    title: 'Доставка выпечки по городу (курьерская ветка)',
    description: 'Закрыли: ветка передана франчайзи, обязательства выполнены, спорных сделок нет.',
    price: 45_000,
    status: 'closed',
    published_at: '2026-06-14T09:00:00.000Z',
    closed_at: '2026-11-01T10:00:00.000Z',
    views_count: 318,
    created_at: '2026-06-10T12:00:00.000Z',
    updated_at: '2026-11-01T10:00:00.000Z',
    is_seed: true,
  },
];

const OFFERS: readonly ListingOffersRow[] = [
  {
    id: 'o0000001-5555-4444-8888-6e7f8091a2b1',
    listing_id: 'l0000001-3333-4444-8888-1c2d3e4f5a61',
    bidder_user_id: 'u1000001-6666-4444-8888-aa00bb11cc01',
    bidder_name: 'Алина Гизатуллина',
    amount_offered: 300_000,
    message: 'Заберу школу целиком, оплата в два транша. Готова выйти на сделку на этой неделе.',
    status: 'pending',
    decided_at: null,
    created_at: '2026-12-12T15:30:00.000Z',
    updated_at: '2026-12-12T15:30:00.000Z',
    is_seed: true,
  },
  {
    id: 'o0000002-5555-4444-8888-6e7f8091a2b2',
    listing_id: 'l0000002-3333-4444-8888-1c2d3e4f5a62',
    bidder_user_id: 'u1000002-6666-4444-8888-aa00bb11cc02',
    bidder_name: 'Сергей Дёмин (Оборудование ПФ)',
    amount_offered: 198_000,
    message: 'Печь двухкамерная, 2021 г., состояние рабочее, доставка бесплатная по Казани.',
    status: 'pending',
    decided_at: null,
    created_at: '2026-12-13T09:10:00.000Z',
    updated_at: '2026-12-13T09:10:00.000Z',
    is_seed: true,
  },
  {
    id: 'o0000003-5555-4444-8888-6e7f8091a2b3',
    listing_id: 'l0000003-3333-4444-8888-1c2d3e4f5a63',
    bidder_user_id: 'u1000003-6666-4444-8888-aa00bb11cc03',
    bidder_name: 'Сеть кофеен «Зерно»',
    amount_offered: 90_000,
    message: 'Подтверждаем объём 120 позиций в неделю, договор подписали.',
    status: 'accepted',
    decided_at: '2026-11-28T09:35:00.000Z',
    created_at: '2026-11-25T11:00:00.000Z',
    updated_at: '2026-11-28T09:35:00.000Z',
    is_seed: true,
  },
];

/* ────────────────────────────── сервис (мок) ────────────────────────────── */

/** Локальное хранилище мока: createListing дополняет список, не мутируя seeded-константы. */
let listingsStore: ListingsRow[] = LISTINGS.map((row) => ({ ...row }));
let sequence = 0;

/** RN-safe генератор id (без crypto.randomUUID). */
function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${sequence.toString(36)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

/** Иммитация сетевой задержки PostgREST. */
function tick<T>(value: T, ms = 220): Promise<T> {
  return new Promise<T>((resolve) => {
    setTimeout(() => resolve(value), ms);
  });
}

/** Э60 шапка: профиль бизнеса + верификация владельца + диапазон выручки. */
export function getMyBusiness(): Promise<MyBusinessProfile> {
  const range = STAGE_TO_RANGE[BUSINESS.stage];
  return tick({
    business: { ...BUSINESS },
    kyc_status: 'verified',
    verified: true,
    verified_at: '2026-03-02T11:00:00.000Z',
    revenue_range: range,
    revenue_range_label: RANGE_LABEL[range],
    finance: { ...BUSINESS.finance },
  });
}

/** Листинги бизнеса; без аргумента — все статусы. Сортировка: свежие изменения сверху. */
export function getListings(status?: ListingStatus): Promise<ListingsRow[]> {
  const rows = listingsStore
    .filter((row) => (status === undefined ? true : row.status === status))
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return tick(rows.map((row) => ({ ...row })));
}

/** Офферы: все или по конкретному листингу. */
export function getListingOffers(listingId?: string): Promise<ListingOffersRow[]> {
  const rows = OFFERS.filter((row) => (listingId === undefined ? true : row.listing_id === listingId));
  return tick(rows.map((row) => ({ ...row })));
}

/**
 * Создать листинг. Возвращает строку со status='draft' (публикация — отдельный шаг/RPC,
 * как moderating→collecting в ALL_MIGRATIONS_FINAL.sql:1854).
 * Бросает Error('INVALID_STATUS_VALUE') при пустом названии — код отказа из FailureCode.
 */
export function createListing(draft: CreateListingDraft): Promise<ListingsRow> {
  const title = draft.title.trim();
  if (title.length < 3 || title.length > 120) {
    return Promise.reject(new Error('INVALID_STATUS_VALUE'));
  }
  const ts = nowIso();
  const row: ListingsRow = {
    id: nextId('l'),
    business_id: BUSINESS_ID,
    kind: draft.kind,
    title,
    description: draft.description !== undefined && draft.description.trim().length > 0 ? draft.description.trim() : null,
    price: draft.price ?? null,
    status: 'draft',
    published_at: null,
    closed_at: null,
    views_count: 0,
    created_at: ts,
    updated_at: ts,
    is_seed: false,
  };
  listingsStore = [row, ...listingsStore];
  return tick({ ...row });
}

/** Только что созданный листинг — в начало списка (для локального state экрана). */
export function prependListing(row: ListingsRow): void {
  listingsStore = [row, ...listingsStore.filter((x) => x.id !== row.id)];
}

/** Метки типов/статусов для UI (экрану не нужно переводить enum-строки самому). */
export const LISTING_KIND_LABEL: Record<ListingKind, string> = {
  buy: 'купля',
  sell: 'продажа',
  service: 'услуга',
};

export const LISTING_STATUS_LABEL: Record<ListingStatus, string> = {
  draft: 'черновик',
  published: 'активен',
  closed: 'закрыт',
};

export const OFFER_STATUS_LABEL: Record<ListingOfferStatus, string> = {
  pending: 'ожидает',
  accepted: 'принят',
  rejected: 'отклонён',
  withdrawn: 'отозван',
};
