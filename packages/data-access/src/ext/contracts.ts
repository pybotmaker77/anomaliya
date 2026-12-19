/**
 * ext/contracts.ts — домен «Контракты / Займы» (экраны E47 / E50), слой мока.
 *
 * Канон строк: `ContractsRow`, `ContractEventsRow` из @anomaliya/types (schema.types.ts),
 * DDL: supabase/ALL_MIGRATIONS_FINAL.sql, 0008a/0008b (CREATE TABLE public.contracts,
 * public.contract_events). Мок соблюдает CHECK-ограничения DDL:
 *  - code ~ '^AN-[0-9]{4}-[0-9]{3,6}$', amount 10 000..1 000 000, term_days 1..730,
 *    rate_pct 1..50, total_due >= amount, note IS NULL OR length >= 5,
 *    status IN draft|proposed|signed|active|completed|overdue,
 *    collateral_type IN none|surety|pledge|personal.
 *
 * СТАТУСЫ: канон схемы — draft/proposed/signed/active/completed(/overdue).
 * Продуктовые ярлыки «offered/executing/closed» отображаются на proposed/active/completed.
 *
 * ВНИМАНИЕ (зафиксировано заказу): таблицы `loan_applications` НЕТ ни в schema.types.ts,
 * ни в ALL_MIGRATIONS_FINAL.sql. Тип `LoanApplicationRow` ниже — локальное ext-расширение
 * для мока; код заявки наследует формат contracts.code (^AN-\d{4}-\d{3,6}$).
 * При появлении миграции тип переезжает в @anomaliya/types без изменения сигнатур функций.
 */

import type { ContractEventsRow, ContractStatus, ContractsRow } from '@anomaliya/types';

/* ------------------------------------------------------------------ */
/* Демо-субъекты (uuid-формат, как в проде)                            */
/* ------------------------------------------------------------------ */

/** Демо-пользователь «я» (заёмщик R-роли заёмщика; для E50 заявки его имени). */
export const DEMO_USER_ID = '11111111-1111-4111-8111-111111111101';
const U_LENDER_1 = '22222222-2222-4222-8222-222222222202';
const U_LENDER_2 = '22222222-2222-4222-8222-222222222203';
const U_GUARANTOR = '33333333-3333-4333-8333-333333333304';

/* ------------------------------------------------------------------ */
/* Контракты (5 шт., все статусы статуса-машины)                       */
/* ------------------------------------------------------------------ */

interface ContractSeed {
  readonly id: string;
  readonly code: string;
  readonly borrowerId: string;
  readonly lenderId: string | null;
  readonly guarantorId: string | null;
  readonly amount: number;
  readonly termDays: number;
  readonly ratePct: number;
  readonly schedule: ContractsRow['schedule'];
  readonly purpose: string;
  readonly conditions: string | null;
  readonly collateralType: ContractsRow['collateral_type'];
  readonly collateralDetail: string | null;
  readonly dueDate: string;
  readonly status: ContractStatus;
  readonly isPublic: boolean;
  readonly signedAtBorrower: string | null;
  readonly signedAtLender: string | null;
  readonly borrowerRating: number | null;
  readonly publishedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** overpay/total_due — как в проде «только сервер» (ЦЛ-09): считаем, а не хардкодим. */
function calcOverpay(amount: number, ratePct: number, termDays: number): number {
  return Math.round((amount * ratePct * termDays) / 36500);
}

function toContract(s: ContractSeed): ContractsRow {
  const overpay = calcOverpay(s.amount, s.ratePct, s.termDays);
  return {
    id: s.id,
    code: s.code,
    borrower_id: s.borrowerId,
    lender_id: s.lenderId,
    guarantor_id: s.guarantorId,
    amount: s.amount,
    term_days: s.termDays,
    rate_pct: s.ratePct,
    overpay,
    total_due: s.amount + overpay,
    schedule: s.schedule,
    purpose: s.purpose,
    conditions: s.conditions,
    collateral_type: s.collateralType,
    collateral_detail: s.collateralDetail,
    due_date: s.dueDate,
    status: s.status,
    is_public: s.isPublic,
    signed_at_borrower: s.signedAtBorrower,
    signed_at_lender: s.signedAtLender,
    borrower_rating: s.borrowerRating,
    published_at: s.publishedAt,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
    is_seed: true,
  };
}

const C_DRAFT = 'c0000001-0000-4000-8000-000000000101';
const C_PROPOSED = 'c0000001-0000-4000-8000-000000000102';
const C_SIGNED = 'c0000001-0000-4000-8000-000000000103';
const C_ACTIVE = 'c0000001-0000-4000-8000-000000000104';
const C_COMPLETED = 'c0000001-0000-4000-8000-000000000105';

const CONTRACT_SEEDS: readonly ContractSeed[] = [
  {
    id: C_DRAFT,
    code: 'AN-2026-101',
    borrowerId: DEMO_USER_ID,
    lenderId: null,
    guarantorId: null,
    amount: 150000,
    termDays: 30,
    ratePct: 12,
    schedule: 'end_of_term',
    purpose: 'Закупка партии кофе в зерне под сезон',
    conditions: 'Погашение одним платежом в конце срока, досрочно — без комиссии.',
    collateralType: 'pledge',
    collateralDetail: 'Залог: кофемашина La Marzocco Linea Mini, инв. № LM-221',
    dueDate: '2026-02-15',
    status: 'draft',
    isPublic: false,
    signedAtBorrower: null,
    signedAtLender: null,
    borrowerRating: 4.6,
    publishedAt: null,
    createdAt: '2026-12-16T10:05:00Z',
    updatedAt: '2026-12-16T10:05:00Z',
  },
  {
    id: C_PROPOSED,
    code: 'AN-2026-098',
    borrowerId: DEMO_USER_ID,
    lenderId: null,
    guarantorId: U_GUARANTOR,
    amount: 400000,
    termDays: 90,
    ratePct: 14,
    schedule: 'monthly',
    purpose: 'Ремонт второго зала кофейни перед летним сезоном',
    conditions: 'Ежемесячные платежи равными долями; просрочка > 5 дней — право требования.',
    collateralType: 'surety',
    collateralDetail: 'Поручительство третьего лица (резидент, рейтинг 4.8)',
    dueDate: '2026-03-20',
    status: 'proposed',
    isPublic: true,
    signedAtBorrower: null,
    signedAtLender: null,
    borrowerRating: 4.6,
    publishedAt: '2026-12-14T09:00:00Z',
    createdAt: '2026-12-12T12:30:00Z',
    updatedAt: '2026-12-14T09:00:00Z',
  },
  {
    id: C_SIGNED,
    code: 'AN-2026-087',
    borrowerId: DEMO_USER_ID,
    lenderId: U_LENDER_1,
    guarantorId: null,
    amount: 250000,
    termDays: 60,
    ratePct: 11,
    schedule: 'end_of_term',
    purpose: 'Оборотные средства: аренда склада за квартал',
    conditions: null,
    collateralType: 'personal',
    collateralDetail: 'Личное поручительство собственника бизнеса',
    dueDate: '2026-03-05',
    status: 'signed',
    isPublic: true,
    signedAtBorrower: '2026-12-17T14:20:00Z',
    signedAtLender: null,
    borrowerRating: 4.6,
    publishedAt: '2026-11-28T08:00:00Z',
    createdAt: '2026-11-25T16:45:00Z',
    updatedAt: '2026-12-17T14:20:00Z',
  },
  {
    id: C_ACTIVE,
    code: 'AN-2026-064',
    borrowerId: DEMO_USER_ID,
    lenderId: U_LENDER_2,
    guarantorId: null,
    amount: 800000,
    termDays: 180,
    ratePct: 16,
    schedule: 'monthly',
    purpose: 'Запуск линии розлива: оборудование и пусконаладка',
    conditions: 'Залог оборудования у кредитора до полного погашения.',
    collateralType: 'pledge',
    collateralDetail: 'Залог: линия розлива FILL-3, оценочная стоимость 1 100 000 ₽',
    dueDate: '2026-05-30',
    status: 'active',
    isPublic: true,
    signedAtBorrower: '2026-10-02T11:00:00Z',
    signedAtLender: '2026-10-03T09:30:00Z',
    borrowerRating: 4.6,
    publishedAt: '2026-09-20T10:00:00Z',
    createdAt: '2026-09-18T09:15:00Z',
    updatedAt: '2026-12-01T07:00:00Z',
  },
  {
    id: C_COMPLETED,
    code: 'AN-2026-042',
    borrowerId: DEMO_USER_ID,
    lenderId: U_LENDER_1,
    guarantorId: null,
    amount: 120000,
    termDays: 30,
    ratePct: 10,
    schedule: 'end_of_term',
    purpose: 'Срочная закупка упаковки перед праздниками',
    conditions: null,
    collateralType: 'none',
    collateralDetail: null,
    dueDate: '2026-01-15',
    status: 'completed',
    isPublic: true,
    signedAtBorrower: '2025-12-16T10:00:00Z',
    signedAtLender: '2025-12-16T12:00:00Z',
    borrowerRating: 4.6,
    publishedAt: '2025-12-10T10:00:00Z',
    createdAt: '2025-12-08T18:00:00Z',
    updatedAt: '2026-01-14T15:40:00Z',
  },
];

/** Изменяемое «хранилище» мока (имитация таблицы между вызовами). */
let contractsStore: ContractsRow[] = CONTRACT_SEEDS.map(toContract);

/* ------------------------------------------------------------------ */
/* Журнал событий контракта (contract_events)                          */
/* ------------------------------------------------------------------ */

interface EventSeed {
  readonly id: string;
  readonly contractId: string;
  readonly fromStatus: ContractStatus | null;
  readonly toStatus: ContractStatus;
  readonly actorId: string | null;
  readonly note: string | null;
  readonly eventDate: string;
}

const EVENT_SEEDS: readonly EventSeed[] = [
  { id: 'eeee0001-0000-4000-8000-000000000201', contractId: C_DRAFT, fromStatus: null, toStatus: 'draft', actorId: DEMO_USER_ID, note: 'Контракт создан из черновика заявки займа', eventDate: '2026-12-16T10:05:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000202', contractId: C_PROPOSED, fromStatus: null, toStatus: 'draft', actorId: DEMO_USER_ID, note: 'Контракт создан, условия заполнены', eventDate: '2026-12-12T12:30:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000203', contractId: C_PROPOSED, fromStatus: 'draft', toStatus: 'proposed', actorId: DEMO_USER_ID, note: 'Опубликован в витрине займов, ожидает отклик кредитора', eventDate: '2026-12-14T09:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000204', contractId: C_SIGNED, fromStatus: null, toStatus: 'draft', actorId: DEMO_USER_ID, note: 'Контракт создан, условия заполнены', eventDate: '2026-11-25T16:45:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000205', contractId: C_SIGNED, fromStatus: 'draft', toStatus: 'proposed', actorId: DEMO_USER_ID, note: 'Опубликован в витрине займов', eventDate: '2026-11-28T08:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000206', contractId: C_SIGNED, fromStatus: 'proposed', toStatus: 'signed', actorId: DEMO_USER_ID, note: 'Заёмщик подписал договор со своей стороны', eventDate: '2026-12-17T14:20:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000207', contractId: C_ACTIVE, fromStatus: null, toStatus: 'draft', actorId: DEMO_USER_ID, note: 'Контракт создан, условия заполнены', eventDate: '2026-09-18T09:15:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000208', contractId: C_ACTIVE, fromStatus: 'draft', toStatus: 'proposed', actorId: DEMO_USER_ID, note: 'Опубликован в витрине займов', eventDate: '2026-09-20T10:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000209', contractId: C_ACTIVE, fromStatus: 'proposed', toStatus: 'signed', actorId: U_LENDER_2, note: 'Принят отклик кредитора, обе подписи проставлены', eventDate: '2026-10-03T09:30:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000210', contractId: C_ACTIVE, fromStatus: 'signed', toStatus: 'active', actorId: null, note: 'Средства перечислены заёмщику, график платежей активен', eventDate: '2026-10-04T07:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000211', contractId: C_ACTIVE, fromStatus: null, toStatus: 'active', actorId: null, note: 'Плановый платёж 1 из 6 принят без просрочки', eventDate: '2026-12-01T07:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000212', contractId: C_COMPLETED, fromStatus: null, toStatus: 'draft', actorId: DEMO_USER_ID, note: 'Контракт создан, условия заполнены', eventDate: '2025-12-08T18:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000213', contractId: C_COMPLETED, fromStatus: 'draft', toStatus: 'proposed', actorId: DEMO_USER_ID, note: 'Опубликован в витрине займов', eventDate: '2025-12-10T10:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000214', contractId: C_COMPLETED, fromStatus: 'proposed', toStatus: 'signed', actorId: U_LENDER_1, note: 'Договор подписан обеими сторонами', eventDate: '2025-12-16T12:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000215', contractId: C_COMPLETED, fromStatus: 'signed', toStatus: 'active', actorId: null, note: 'Средства перечислены заёмщику', eventDate: '2025-12-16T13:00:00Z' },
  { id: 'eeee0001-0000-4000-8000-000000000216', contractId: C_COMPLETED, fromStatus: 'active', toStatus: 'completed', actorId: null, note: 'Полное погашение тела и процентов, контракт закрыт', eventDate: '2026-01-14T15:40:00Z' },
];

function toEvent(s: EventSeed): ContractEventsRow {
  return {
    id: s.id,
    contract_id: s.contractId,
    from_status: s.fromStatus,
    to_status: s.toStatus,
    actor_id: s.actorId,
    note: s.note,
    event_date: s.eventDate,
    created_at: s.eventDate,
    updated_at: s.eventDate,
    is_seed: true,
  };
}

let eventsStore: ContractEventsRow[] = EVENT_SEEDS.map(toEvent);

/* ------------------------------------------------------------------ */
/* Заявки займа (loan_applications — ext-тип, см. шапку файла)         */
/* ------------------------------------------------------------------ */

export type LoanApplicationStatus = 'draft' | 'submitted' | 'matching' | 'approved' | 'rejected';

/** Локальный ext-тип: канонической таблицы loan_applications в схеме пока нет. */
export interface LoanApplicationRow {
  id: string;
  /** Код в формате contracts.code: ^AN-[0-9]{4}-[0-9]{3,6}$. */
  code: string;
  applicant_id: string;
  amount: number;
  term_days: number;
  purpose: string;
  preferred_schedule: ContractsRow['schedule'];
  collateral_type: ContractsRow['collateral_type'];
  collateral_detail: string | null;
  status: LoanApplicationStatus;
  /** Контракт, созданный из заявки после одобрения (или null). */
  linked_contract_id: string | null;
  created_at: string;
  updated_at: string;
  is_seed: boolean;
}

const L_DRAFT = 'f0000001-0000-4000-8000-000000000301';
const L_SUBMITTED = 'f0000001-0000-4000-8000-000000000302';
const L_APPROVED = 'f0000001-0000-4000-8000-000000000303';

let loansStore: LoanApplicationRow[] = [
  {
    id: L_DRAFT,
    code: 'AN-2026-001',
    applicant_id: DEMO_USER_ID,
    amount: 300000,
    term_days: 60,
    purpose: 'Пополнение оборотных средств перед сезоном поставок',
    preferred_schedule: 'monthly',
    collateral_type: 'pledge',
    collateral_detail: 'Готов заложить торговое оборудование',
    status: 'draft',
    linked_contract_id: null,
    created_at: '2026-12-18T11:00:00Z',
    updated_at: '2026-12-18T11:00:00Z',
    is_seed: true,
  },
  {
    id: L_SUBMITTED,
    code: 'AN-2026-002',
    applicant_id: DEMO_USER_ID,
    amount: 90000,
    term_days: 30,
    purpose: 'Разовая закупка мебели для зала',
    preferred_schedule: 'end_of_term',
    collateral_type: 'personal',
    collateral_detail: 'Личное поручительство',
    status: 'submitted',
    linked_contract_id: null,
    created_at: '2026-12-15T09:30:00Z',
    updated_at: '2026-12-15T09:45:00Z',
    is_seed: true,
  },
  {
    id: L_APPROVED,
    code: 'AN-2026-003',
    applicant_id: DEMO_USER_ID,
    amount: 800000,
    term_days: 180,
    purpose: 'Запуск линии розлива (первоначальный взнос за оборудование)',
    preferred_schedule: 'monthly',
    collateral_type: 'pledge',
    collateral_detail: 'Линия розлива FILL-3 после покупки',
    status: 'approved',
    linked_contract_id: C_ACTIVE,
    created_at: '2026-09-10T08:00:00Z',
    updated_at: '2026-09-18T09:15:00Z',
    is_seed: true,
  },
];

/* ------------------------------------------------------------------ */
/* График платежей (производный, по полям контракта)                   */
/* ------------------------------------------------------------------ */

export interface ContractPaymentRow {
  index: number;
  due_date: string;
  amount: number;
  paid: boolean;
}

function shiftIsoDate(isoDate: string, daysBack: number): string {
  const t = Date.parse(`${isoDate}T00:00:00Z`);
  const shifted = new Date(t - daysBack * 86400000);
  return shifted.toISOString().slice(0, 10);
}

/** end_of_term — один платёж; monthly — равные доли, остаток в последний месяц. */
export function buildPaymentPlan(c: ContractsRow): ContractPaymentRow[] {
  if (c.schedule === 'end_of_term') {
    return [{ index: 1, due_date: c.due_date, amount: c.total_due, paid: c.status === 'completed' }];
  }
  const months = Math.max(1, Math.round(c.term_days / 30));
  const base = Math.floor(c.total_due / months);
  const rows: ContractPaymentRow[] = [];
  const paidCount = c.status === 'completed' ? months : c.status === 'active' ? Math.floor(months / 2) : 0;
  for (let i = 1; i <= months; i += 1) {
    const amount = i === months ? c.total_due - base * (months - 1) : base;
    rows.push({
      index: i,
      due_date: shiftIsoDate(c.due_date, (months - i) * 30),
      amount,
      paid: i <= paidCount,
    });
  }
  return rows;
}

/* ------------------------------------------------------------------ */
/* Статус-машина контракта                                             */
/* ------------------------------------------------------------------ */

/** Разрешённые переходы (канон ЦЛ: без прыжков; overdue→completed — реструктуризация). */
export const CONTRACT_TRANSITIONS: Readonly<Record<ContractStatus, readonly ContractStatus[]>> = {
  draft: ['proposed'],
  proposed: ['signed'],
  signed: ['active'],
  active: ['completed', 'overdue'],
  completed: [],
  overdue: ['completed'],
};

export class ContractAccessError extends Error {
  readonly code: 'CONTRACT_NOT_FOUND' | 'FORBIDDEN_TRANSITION';
  constructor(code: 'CONTRACT_NOT_FOUND' | 'FORBIDDEN_TRANSITION', message: string) {
    super(message);
    this.name = 'ContractAccessError';
    this.code = code;
  }
}

/* ------------------------------------------------------------------ */
/* Публичный API мока                                                  */
/* ------------------------------------------------------------------ */

/** Аудитория ленты контрактов: чьи карточки показывать. */
export type ContractAudience = 'borrower' | 'lender' | 'showcase';

export interface ContractDetail {
  contract: ContractsRow;
  events: ContractEventsRow[];
  payments: ContractPaymentRow[];
}

const tick = (ms = 120): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const cloneContract = (c: ContractsRow): ContractsRow => ({ ...c });
const cloneEvent = (e: ContractEventsRow): ContractEventsRow => ({ ...e });
const cloneLoan = (l: LoanApplicationRow): LoanApplicationRow => ({ ...l });

/** Лента контрактов по роли наблюдателя (сортировка: свежие изменения сверху). */
export async function getContracts(role: ContractAudience): Promise<ContractsRow[]> {
  await tick();
  const visible = contractsStore.filter((c) => {
    if (role === 'borrower') return c.borrower_id === DEMO_USER_ID;
    if (role === 'lender') return (c.status === 'proposed' && c.is_public) || c.lender_id === DEMO_USER_ID;
    return c.is_public && c.status !== 'draft'; // showcase
  });
  return visible
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(cloneContract);
}

/** Контракт целиком: строка + журнал событий + график платежей. */
export async function getContractById(id: string): Promise<ContractDetail> {
  await tick();
  const contract = contractsStore.find((c) => c.id === id);
  if (!contract) {
    throw new ContractAccessError('CONTRACT_NOT_FOUND', `Контракт ${id} не найден`);
  }
  const events = eventsStore
    .filter((e) => e.contract_id === id)
    .slice()
    .sort((a, b) => b.event_date.localeCompare(a.event_date))
    .map(cloneEvent);
  return { contract: cloneContract(contract), events, payments: buildPaymentPlan(contract) };
}

/** Локальный переход статуса + запись в журнал (для кнопок E47). */
export async function transitionContract(
  contractId: string,
  to: ContractStatus,
  actorId: string = DEMO_USER_ID,
  note?: string,
): Promise<ContractDetail> {
  await tick();
  const contract = contractsStore.find((c) => c.id === contractId);
  if (!contract) {
    throw new ContractAccessError('CONTRACT_NOT_FOUND', `Контракт ${contractId} не найден`);
  }
  const allowed: readonly ContractStatus[] = CONTRACT_TRANSITIONS[contract.status];
  if (!allowed.includes(to)) {
    throw new ContractAccessError(
      'FORBIDDEN_TRANSITION',
      `Переход ${contract.status} → ${to} запрещён статус-машиной`,
    );
  }
  const now = new Date().toISOString();
  const nextNote =
    note ??
    ({
      proposed: 'Контракт предложен: опубликован в витрине займов',
      signed: 'Контракт подписан со стороны заёмщика',
      active: 'Подписи обеих сторон собраны, исполнение начато',
      completed: 'Обязательства исполнены, контракт закрыт',
      overdue: 'Допущена просрочка платежа',
    } as Partial<Record<ContractStatus, string>>)[to] ??
    'Статус обновлён участником';
  contractsStore = contractsStore.map((c) =>
    c.id === contractId ? { ...c, status: to, updated_at: now } : c,
  );
  const event: ContractEventsRow = {
    id: `local-${contractId}-${to}-${Date.now()}`,
    contract_id: contractId,
    from_status: contract.status,
    to_status: to,
    actor_id: actorId,
    note: nextNote,
    event_date: now,
    created_at: now,
    updated_at: now,
    is_seed: false,
  };
  eventsStore = [...eventsStore, event];
  return getContractById(contractId);
}

/** Все заявки займа пользователя (лента E50), свежие сверху. */
export async function getLoanApplications(): Promise<LoanApplicationRow[]> {
  await tick();
  return loansStore
    .filter((l) => l.applicant_id === DEMO_USER_ID)
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(cloneLoan);
}

/** Черновики заявок (верх ленты E50, кнопка «Продолжить»). */
export async function getLoanDrafts(): Promise<LoanApplicationRow[]> {
  const all = await getLoanApplications();
  return all.filter((l) => l.status === 'draft');
}

/** Отправка черновика: draft → submitted; повторный вызов невалиден. */
export async function submitLoanApplication(draft: LoanApplicationRow): Promise<LoanApplicationRow> {
  await tick();
  const stored = loansStore.find((l) => l.id === draft.id);
  if (!stored) {
    throw new ContractAccessError('CONTRACT_NOT_FOUND', `Заявка ${draft.code} не найдена`);
  }
  if (stored.status !== 'draft') {
    throw new ContractAccessError(
      'FORBIDDEN_TRANSITION',
      `Заявка ${stored.code} уже отправлена (статус ${stored.status})`,
    );
  }
  const now = new Date().toISOString();
  loansStore = loansStore.map((l) =>
    l.id === stored.id ? { ...l, status: 'submitted', updated_at: now } : l,
  );
  return cloneLoan(loansStore.find((l) => l.id === stored.id) as LoanApplicationRow);
}
