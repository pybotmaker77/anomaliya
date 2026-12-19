/**
 * ext/projects.ts — домен ПРОЕКТЫ (E42/E43), мок-адаптер поверх канонических Row-типов
 * (@anomaliya/types, ТЗ-АН1v2-DDL): таблицы `projects` (ProjectsRow) и
 * `project_participants` (ProjectParticipantsRow). Общие файлы не трогает:
 * только новый модуль; в индекс пакета добавляется одна реэкспорт-строка (см. README задачи).
 *
 * Канон статусов DDL: draft|moderating|rejected|collecting|funded|running|completed.
 * Доменные стадии UI (фильтр E42, бейдж E43): idea|recruiting|in_progress|done —
 * выводятся маппингом STATUS_TO_STAGE, моки при этом остаются валидными Rows.
 * Роли участия DDL author|investor|partner → доменные founder|member|mentor.
 *
 * strict TS: без any, без unknown-кастов наружу; все мутации — только in-memory
 * (мок), публичный API возвращает неизменяемые проекции (summary/detail).
 */

import type { ProjectParticipantsRow, ProjectsRow } from '@anomaliya/types';

/* ------------------------------------------------------------------ */
/* Доменные типы проекций                                              */
/* ------------------------------------------------------------------ */

/** Стадия проекта для фильтра E42 и статус-бейджа E43. */
export type ProjectStage = 'idea' | 'recruiting' | 'in_progress' | 'done';

/** Роль участника в UI-терминах (маппинг из DDL author|investor|partner). */
export type ProjectMemberRole = 'founder' | 'member' | 'mentor';

export interface ProjectMember {
  user_id: string;
  name: string;
  avatar_url: string | null;
  role: ProjectMemberRole;
}

/** Карточка списка E42. */
export interface ProjectSummary {
  id: string;
  title: string;
  sector: string;
  status: ProjectsRow['status'];
  stage: ProjectStage;
  /** 0..100, считается из raised/raise; completed ⇒ 100. */
  progress_pct: number;
  members_count: number;
  slots_total: number;
  slots_left: number;
  raise_amount: number;
  raised_amount: number;
  term_months: number;
  expected_return_pct: number | null;
  cover_url: string | null;
}

/** Этап таймлайна E43. */
export interface ProjectStageStep {
  title: string;
  detail: string | null;
  date: string;
  done: boolean;
}

/** Детальная страница E43. */
export interface ProjectDetail extends ProjectSummary {
  author_id: string;
  description: string;
  risks: string[];
  collateral: string | null;
  min_ticket: number;
  listed_at: string | null;
  members: ProjectMember[];
  steps: ProjectStageStep[];
  /** Текущий демо-пользователь состоит в проекте (не exited). */
  is_member: boolean;
  /** Можно жать «Вступить»: стадия собирает, места есть, ещё не участник. */
  can_join: boolean;
}

/* ------------------------------------------------------------------ */
/* Маппинги DDL → домен                                                */
/* ------------------------------------------------------------------ */

const STATUS_TO_STAGE: Record<ProjectsRow['status'], ProjectStage> = {
  draft: 'idea',
  moderating: 'idea',
  rejected: 'idea',
  collecting: 'recruiting',
  funded: 'in_progress',
  running: 'in_progress',
  completed: 'done',
};

const PARTICIPANT_ROLE_TO_MEMBER: Record<ProjectParticipantsRow['role'], ProjectMemberRole> = {
  author: 'founder',
  investor: 'member',
  partner: 'mentor',
};

/** Порядок чипов-фильтров E42. */
export const STAGE_ORDER: readonly ProjectStage[] = ['idea', 'recruiting', 'in_progress', 'done'];

export const STAGE_LABELS: Record<ProjectStage, string> = {
  idea: 'Идея',
  recruiting: 'Набор команды',
  in_progress: 'В работе',
  done: 'Завершён',
};

/* ------------------------------------------------------------------ */
/* Мок-данные (валидные Rows по DDL)                                   */
/* ------------------------------------------------------------------ */

/** Демо-пользователь от имени которого действует приложение (seed users). */
export const PROJECT_DEMO_USER_ID = 'usr-demo-current';

interface PersonRef {
  name: string;
  avatar_url: string | null;
}

/** Мини-справочник людей для сборки состава (в DDL имена в users/profiles). */
const PEOPLE: Record<string, PersonRef> = {
  [PROJECT_DEMO_USER_ID]: { name: 'Алекс Аномалия', avatar_url: null },
  'usr-anna': { name: 'Анна Северцева', avatar_url: null },
  'usr-boris': { name: 'Борис Кац', avatar_url: null },
  'usr-vera': { name: 'Вера Логинова', avatar_url: null },
  'usr-gleb': { name: 'Глеб Морозов', avatar_url: null },
  'usr-darya': { name: 'Дарья Ким', avatar_url: null },
  'usr-igor': { name: 'Игорь Стрельцов', avatar_url: null },
  'usr-elena': { name: 'Елена Титова', avatar_url: null },
  'usr-maxim': { name: 'Максим Дорн', avatar_url: null },
  'usr-nina': { name: 'Нина Верес', avatar_url: null },
  'usr-oleg': { name: 'Олег Багров', avatar_url: null },
  'usr-polina': { name: 'Полина Грот', avatar_url: null },
  'usr-sergey': { name: 'Сергей Ясень', avatar_url: null },
  'usr-tatiana': { name: 'Татьяна Роль', avatar_url: null },
  'usr-yury': { name: 'Юрий Валк', avatar_url: null },
  'usr-zoya': { name: 'Зоя Пастернак', avatar_url: null },
  'usr-artem': { name: 'Артём Кроль', avatar_url: null },
  'usr-marina': { name: 'Марина Ланская', avatar_url: null },
  'usr-den': { name: 'Ден Савельев', avatar_url: null },
  'usr-alla': { name: 'Алла Румянцева', avatar_url: null },
  'usr-kirill': { name: 'Кирилл Ветров', avatar_url: null },
};

const BASE_TS = '2026-10-01T09:00:00Z';

function projectRow(seed: Omit<ProjectsRow, 'created_at' | 'updated_at' | 'is_seed'>): ProjectsRow {
  return { ...seed, created_at: BASE_TS, updated_at: BASE_TS, is_seed: true };
}

const PROJECT_ROWS: ProjectsRow[] = [
  projectRow({
    id: 'prj-0001',
    author_id: 'usr-anna',
    business_id: null,
    title: 'Кофейня «Полутень» на Никольской',
    cover_url: null,
    description:
      'Спешелти-кофейня формата grab-and-go в пешеходной зоне. Готовое помещение с ремонтом, ' +
      'оборудование закуплено на 40%, выход на операционную безубыточность — месяц 4. ' +
      'Привлечение идёт на добор оборудования и оборотный капитал первых месяцев.',
    sector: 'ho.reca',
    raise_amount: 3_500_000,
    raised_amount: 0,
    min_ticket: 150_000,
    term_months: 18,
    expected_return_pct: 28,
    risks: ['сезонность трафика', 'ремонт у соседей перекроет вход', 'рост цен на зерно'],
    collateral: 'оборудование бара (оценка 1,4 млн ₽)',
    slots_total: 6,
    status: 'draft',
    reject_reason: null,
    listed_at: null,
  }),
  projectRow({
    id: 'prj-0002',
    author_id: 'usr-gleb',
    business_id: null,
    title: 'IT-аутсорс «Синтекс»: выход в госсегмент',
    cover_url: null,
    description:
      'Команда из 9 инженеров, 14 постоянных клиентов, LTV контракта 26 мес. Средства идут на ' +
      'аккредитацию, аттестованный контур и двух менеджеров госконтрактов. Контрактная база уже ' +
      'подтверждена письмами трёх заказчиков.',
    sector: 'it',
    raise_amount: 6_000_000,
    raised_amount: 3_720_000,
    min_ticket: 300_000,
    term_months: 24,
    expected_return_pct: 34,
    risks: ['сжатие госбюджетов', 'уход ключевого тимлида'],
    collateral: 'поручительство двух участников ten-«Кедр»',
    slots_total: 8,
    status: 'collecting',
    reject_reason: null,
    listed_at: '2026-11-05T12:00:00Z',
  }),
  projectRow({
    id: 'prj-0003',
    author_id: 'usr-vera',
    business_id: null,
    title: 'Сыроварня крафтовая «Луговина»',
    cover_url: null,
    description:
      'Мини-сыроварня на 400 кг/мес с собственным молоком от трёх фермерских хозяйств. Цех смонтирован, ' +
      'идёт пусконаладка камер созревания. Средства закрыли капзатраты, сейчас формируется канал ' +
      'HoReCa-дистрибуции по региону.',
    sector: 'production',
    raise_amount: 12_000_000,
    raised_amount: 8_880_000,
    min_ticket: 500_000,
    term_months: 36,
    expected_return_pct: 26,
    risks: ['санитарные проверки', 'рост цены молока', 'долгий цикл вызревания'],
    collateral: 'оборудование цеха и товар в камерах созревания',
    slots_total: 10,
    status: 'running',
    reject_reason: null,
    listed_at: '2026-08-14T10:00:00Z',
  }),
  projectRow({
    id: 'prj-0004',
    author_id: 'usr-igor',
    business_id: null,
    title: 'Логистический хаб «Восток-1»',
    cover_url: null,
    description:
      'Распределительный хаб 2 200 м² под склад класса B+ с кросс-докингом. Проект завершён: ' +
      'площадка выведена на штатную загрузку 92%, инвесторам выплачена доходность по графику, ' +
      'паи выкуплены автором. Архивная карточка для трека истории сообщества.',
    sector: 'logistics',
    raise_amount: 9_000_000,
    raised_amount: 9_000_000,
    min_ticket: 400_000,
    term_months: 30,
    expected_return_pct: 31,
    risks: [],
    collateral: 'залог спецтехники (погашен)',
    slots_total: 8,
    status: 'completed',
    reject_reason: null,
    listed_at: '2025-11-02T08:30:00Z',
  }),
];

interface MemberSeed {
  user_key: string;
  role: ProjectParticipantsRow['role'];
  amount: number;
  share_pct: number | null;
  status: ProjectParticipantsRow['status'];
}

/** Состав участников: 3 / 5 / 8 / 4 человека по проектам (требование 3–8). */
const MEMBER_SEEDS: Record<string, readonly MemberSeed[]> = {
  'prj-0001': [
    { user_key: 'usr-anna', role: 'author', amount: 700_000, share_pct: 20, status: 'signed' },
    { user_key: 'usr-boris', role: 'investor', amount: 300_000, share_pct: 8, status: 'approved' },
    { user_key: 'usr-elena', role: 'partner', amount: 0, share_pct: null, status: 'approved' },
  ],
  'prj-0002': [
    { user_key: 'usr-gleb', role: 'author', amount: 1_200_000, share_pct: 18, status: 'signed' },
    { user_key: 'usr-darya', role: 'investor', amount: 900_000, share_pct: 9, status: 'signed' },
    { user_key: 'usr-maxim', role: 'investor', amount: 600_000, share_pct: 6, status: 'topped_up' },
    { user_key: 'usr-nina', role: 'partner', amount: 0, share_pct: null, status: 'approved' },
    { user_key: 'usr-oleg', role: 'investor', amount: 1_020_000, share_pct: 10, status: 'signed' },
  ],
  'prj-0003': [
    { user_key: 'usr-vera', role: 'author', amount: 2_500_000, share_pct: 22, status: 'signed' },
    { user_key: 'usr-polina', role: 'investor', amount: 1_500_000, share_pct: 12, status: 'signed' },
    { user_key: 'usr-sergey', role: 'investor', amount: 1_000_000, share_pct: 9, status: 'signed' },
    { user_key: 'usr-tatiana', role: 'investor', amount: 800_000, share_pct: 7, status: 'topped_up' },
    { user_key: 'usr-yury', role: 'investor', amount: 780_000, share_pct: 7, status: 'signed' },
    { user_key: 'usr-zoya', role: 'partner', amount: 0, share_pct: null, status: 'approved' },
    { user_key: 'usr-artem', role: 'investor', amount: 1_300_000, share_pct: 11, status: 'signed' },
    { user_key: 'usr-marina', role: 'partner', amount: 0, share_pct: null, status: 'approved' },
  ],
  'prj-0004': [
    { user_key: 'usr-igor', role: 'author', amount: 1_800_000, share_pct: 20, status: 'signed' },
    { user_key: 'usr-den', role: 'investor', amount: 1_400_000, share_pct: 14, status: 'signed' },
    { user_key: 'usr-alla', role: 'partner', amount: 0, share_pct: null, status: 'exited' },
    { user_key: 'usr-kirill', role: 'investor', amount: 1_600_000, share_pct: 15, status: 'signed' },
    { user_key: 'usr-marina', role: 'partner', amount: 0, share_pct: null, status: 'approved' },
  ],
};

function participantRow(projectId: string, seed: MemberSeed, idx: number): ProjectParticipantsRow {
  return {
    id: `pp-${projectId}-${idx}`,
    created_at: BASE_TS,
    updated_at: BASE_TS,
    is_seed: true,
    project_id: projectId,
    user_id: seed.user_key,
    role: seed.role,
    amount: seed.amount,
    share_pct: seed.share_pct,
    status: seed.status,
    decision_note: null,
    decided_by: null,
    decided_at: null,
    signed_at: seed.status === 'signed' ? BASE_TS : null,
  };
}

let participationRows: ProjectParticipantsRow[] = Object.entries(MEMBER_SEEDS).flatMap(
  ([projectId, seeds]) => seeds.map((seed, idx) => participantRow(projectId, seed, idx)),
);

/** Этапы таймлайна E43 (в проде — проекция project_events, здесь мок по стадиям). */
const STEPS_BY_PROJECT: Record<string, readonly ProjectStageStep[]> = {
  'prj-0001': [
    { title: 'Идея и юнит-экономика', detail: 'Сходимость P&L на горизонте 18 мес., точка B/E — 214 чеков/день.', date: '2026-09-12', done: true },
    { title: 'Сбор команды', detail: 'Нужны технолог бара и инвесторы 4 слота × от 150 тыс. ₽.', date: '2026-12-01', done: false },
    { title: 'Раунд привлечения', detail: 'Открытие сбора после модерации листинга.', date: '2027-01-15', done: false },
    { title: 'Запуск точки', detail: 'Открытие, выход на плановый трафик.', date: '2027-03-01', done: false },
  ],
  'prj-0002': [
    { title: 'Листинг и верификация метрик', detail: 'Выручка 214 млн ₽/год подтверждена аудитом.', date: '2026-10-20', done: true },
    { title: 'Набор команды', detail: 'Закрыто 5 слотов из 8, идёт проверка заявок (KYC-гейт).', date: '2026-11-05', done: true },
    { title: 'Добор раунда', detail: 'Осталось собрать 2,28 млн ₽; дедлайн раунда — 31.01.2027.', date: '2027-01-31', done: false },
    { title: 'Аккредитация и первый госконтракт', detail: 'Цель — 3 контракта в первом квартале.', date: '2027-04-10', done: false },
  ],
  'prj-0003': [
    { title: 'Раунд закрыт', detail: 'Собрано 8,88 из 12 млн ₽, решение о запуске принято пулом.', date: '2026-08-14', done: true },
    { title: 'Монтаж цеха', detail: 'Линия и камеры созревания смонтированы, ПНР 70%.', date: '2026-10-30', done: true },
    { title: 'Первая партия', detail: 'Выпуск тестовых 1,2 т сыра, дегустационные комитеты HoReCa.', date: '2026-12-20', done: false },
    { title: 'Канал сбыта', detail: 'Контракты с 12 ресторанами региона, маркетплейсы фермерских товаров.', date: '2027-03-15', done: false },
  ],
  'prj-0004': [
    { title: 'Раунд закрыт', detail: '9 млн ₽ собраны за 21 день, 8 паев.', date: '2025-11-02', done: true },
    { title: 'Ввод площадки', detail: 'Хаб принят комиссией, загрузка 60% на старте.', date: '2026-02-18', done: true },
    { title: 'Штатный режим', detail: 'Загрузка 92%, EBITDA-маржа 24%.', date: '2026-07-01', done: true },
    { title: 'Выход инвесторов', detail: 'Паи выкуплены автором, доходность 31% годовых выплачена.', date: '2026-11-25', done: true },
  ],
};

/* ------------------------------------------------------------------ */
/* Сборка проекций                                                     */
/* ------------------------------------------------------------------ */

function progressPct(row: ProjectsRow): number {
  if (row.status === 'completed') {
    return 100;
  }
  if (row.raise_amount <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((row.raised_amount / row.raise_amount) * 100));
}

function isActiveMember(p: ProjectParticipantsRow): boolean {
  return p.status !== 'exited' && p.status !== 'declined' && p.status !== 'withdrawn';
}

function membersOf(projectId: string): ProjectMember[] {
  return participationRows
    .filter((p) => p.project_id === projectId && isActiveMember(p))
    .map((p) => ({
      user_id: p.user_id,
      name: PEOPLE[p.user_id]?.name ?? p.user_id,
      avatar_url: PEOPLE[p.user_id]?.avatar_url ?? null,
      role: PARTICIPANT_ROLE_TO_MEMBER[p.role],
    }));
}

function toSummary(row: ProjectsRow): ProjectSummary {
  const members = membersOf(row.id);
  return {
    id: row.id,
    title: row.title,
    sector: row.sector,
    status: row.status,
    stage: STATUS_TO_STAGE[row.status],
    progress_pct: progressPct(row),
    members_count: members.length,
    slots_total: row.slots_total,
    slots_left: Math.max(0, row.slots_total - members.length),
    raise_amount: row.raise_amount,
    raised_amount: row.raised_amount,
    term_months: row.term_months,
    expected_return_pct: row.expected_return_pct,
    cover_url: row.cover_url,
  };
}

function toDetail(row: ProjectsRow): ProjectDetail {
  const summary = toSummary(row);
  const members = membersOf(row.id);
  const isMember = participationRows.some(
    (p) => p.project_id === row.id && p.user_id === PROJECT_DEMO_USER_ID && isActiveMember(p),
  );
  const joinableStage = summary.stage === 'idea' || summary.stage === 'recruiting';
  return {
    ...summary,
    author_id: row.author_id,
    description: row.description,
    risks: [...row.risks],
    collateral: row.collateral,
    min_ticket: row.min_ticket,
    listed_at: row.listed_at,
    members,
    steps: (STEPS_BY_PROJECT[row.id] ?? []).map((s) => ({ ...s })),
    is_member: isMember,
    can_join: joinableStage && !isMember && summary.slots_left > 0,
  };
}

function tick(ms = 140): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function findRowOrThrow(id: string): ProjectsRow {
  const row = PROJECT_ROWS.find((r) => r.id === id);
  if (!row) {
    throw new Error(`PROJECT_NOT_FOUND: ${id}`);
  }
  return row;
}

/* ------------------------------------------------------------------ */
/* Публичный API                                                       */
/* ------------------------------------------------------------------ */

/** E42: список проектов, опционально — фильтр по стадии. */
export async function getProjects(filterStage?: ProjectStage): Promise<ProjectSummary[]> {
  await tick();
  const rows = filterStage
    ? PROJECT_ROWS.filter((r) => STATUS_TO_STAGE[r.status] === filterStage)
    : PROJECT_ROWS;
  return rows.map(toSummary);
}

/** E43: детальная карточка с составом, этапами и правами CTA. */
export async function getProjectById(id: string): Promise<ProjectDetail> {
  await tick();
  return toDetail(findRowOrThrow(id));
}

/**
 * Вступление текущего пользователя: заявка в project_participants
 * (status 'requested' — решение за автором/RPC project_apply, АРХ-23).
 * Отказы воспроизводят коды FailureCode: DUP_PARTICIPANT, SLOTS_FULL, FORBIDDEN_TRANSITION.
 */
export async function joinProject(id: string): Promise<ProjectDetail> {
  await tick();
  const row = findRowOrThrow(id);
  const detail = toDetail(row);
  if (detail.is_member) {
    throw new Error('DUP_PARTICIPANT');
  }
  if (detail.slots_left <= 0) {
    throw new Error('SLOTS_FULL');
  }
  if (!(detail.stage === 'idea' || detail.stage === 'recruiting')) {
    throw new Error('FORBIDDEN_TRANSITION');
  }
  participationRows = participationRows.concat({
    id: `pp-${id}-me-${Date.now()}`,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_seed: false,
    project_id: id,
    user_id: PROJECT_DEMO_USER_ID,
    role: 'investor',
    amount: row.min_ticket,
    share_pct: null,
    status: 'requested',
    decision_note: null,
    decided_by: null,
    decided_at: null,
    signed_at: null,
  });
  return toDetail(row);
}

/** Выход текущего пользователя из проекта (soft-exit: status 'withdrawn'). */
export async function leaveProject(id: string): Promise<ProjectDetail> {
  await tick();
  const row = findRowOrThrow(id);
  const mine = participationRows.filter(
    (p) => p.project_id === id && p.user_id === PROJECT_DEMO_USER_ID && isActiveMember(p) && p.role !== 'author',
  );
  if (mine.length === 0) {
    throw new Error('NOT_A_MEMBER');
  }
  participationRows = participationRows.map((p) =>
    mine.some((m) => m.id === p.id)
      ? { ...p, status: 'withdrawn' as const, updated_at: new Date().toISOString() }
      : p,
  );
  return toDetail(row);
}
