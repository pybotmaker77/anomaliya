// TODO-DELIVERY: временный прямой мок вместо DataPort.
// При сшивке волны «Календарь/События» с адаптером Supabase методы ниже
// (getCalendars / getCalendarMonth / getEventById) переезжают в DataPort
// (packages/data-access/src/port.ts), экран E30 переключается на useAppPort +
// useAsyncResource без изменения контрактов возвращаемых типов.
/**
 * Домен «Календарь / События» (экран E30).
 *
 * Источник истины по схеме — строки `events_calendar` (EventsCalendarRow) и
 * `event_participants` (EventParticipantsRow) из @anomaliya/types (канон
 * ТЗ-АН1v2-DDL, packages/types/src/schema.types.ts). Таблицы `calendars` в
 * схеме DatabaseTables НЕТ — карточка канала 02a её не содержит; чтобы не
 * менять общие файлы, справочник календарей здесь представлен лёгким
 * доменным типом CalendarMeta (мок), а привязка события к календарю —
 * полем calendar_id.
 *
 * RSVP-канон схемы: event_participants.response ∈ invited | going | not_going
 * (G2: varchar+CHECK). Доменный статус RSVP — invited | accepted | declined;
 * отображение строго через responseToRsvp/rsvpToResponse ниже.
 *
 * Детерминированность: 16 событий генерируются один раз при загрузке модуля
 * от Date.now() (текущий месяц + следующий), без Math.random(): позиции,
 * времена, участники и ответы задаются индексами и остатками от фиксированных
 * констант. Один и тот же запуск даёт идентичный набор.
 */

import type { EventParticipantsRow, EventsCalendarRow } from '@anomaliya/types';

/* ------------------------------------------------------------------ */
/* Доменные типы                                                       */
/* ------------------------------------------------------------------ */

/** Формат проведения события для UI (согласован с CalendarEventKind ui-kit). */
export type CalendarEventKind = 'offline' | 'online' | 'mixer';

/** Доменный RSVP текущего пользователя. */
export type RsvpStatus = 'invited' | 'accepted' | 'declined';

/** Канон колонки event_participants.response (G2). */
export type SchemaParticipantResponse = 'invited' | 'going' | 'not_going';

/** Демон-пользователь витрины (совпадает с mock-адаптером: currentUser.id='me'). */
export const CURRENT_USER_ID = 'me';

/** Справочник календарей (таблицы `calendars` в схеме нет — см. шапку модуля). */
export interface CalendarMeta {
  id: string;
  title: string;
  owner_user_id: string;
  visibility: 'private' | 'public';
}

export interface CalendarParticipant {
  user_id: string;
  display_name: string;
  response: RsvpStatus;
}

/** Событие дня для E30: строка events_calendar + участники + мой RSVP. */
export interface CalendarEvent {
  id: string;
  calendar_id: string;
  title: string;
  kind: CalendarEventKind;
  /** ISO timestamptz (граница PostgREST). */
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  description: string | null;
  project_id: string | null;
  /** events_calendar.cancelled_at != null. */
  cancelled: boolean;
  /** Ответ текущего пользователя (строка event_participants где user_id=CURRENT_USER_ID). */
  my_rsvp: RsvpStatus;
  participants: CalendarParticipant[];
}

/** Одна ячейка сетки месяца (включая «хвосты» соседних месяцев для выравнивания). */
export interface CalendarDay {
  /** Локальная дата 'YYYY-MM-DD'. */
  dateISO: string;
  /** День принадлежит запрашиваемому месяцу (иначе — добивка сетки). */
  inMonth: boolean;
  events: CalendarEvent[];
}

export interface CalendarMonth {
  year: number;
  /** 1–12 (человекочисленная нумерация; НЕ Date.getMonth()). */
  month: number;
  /** Полная сетка недель (Пн…Вс) с добивкой краями соседних месяцев. */
  days: CalendarDay[];
  /** Плоский список всех событий месяца (в пределах дней, а не сетки), по starts_at. */
  dayEvents: CalendarEvent[];
}

/* ------------------------------------------------------------------ */
/* Маппинг схема ⇄ домен                                               */
/* ------------------------------------------------------------------ */

export function responseToRsvp(r: SchemaParticipantResponse): RsvpStatus {
  if (r === 'going') return 'accepted';
  if (r === 'not_going') return 'declined';
  return 'invited';
}

export function rsvpToResponse(s: RsvpStatus): SchemaParticipantResponse {
  if (s === 'accepted') return 'going';
  if (s === 'declined') return 'not_going';
  return 'invited';
}

/** Строка events_calendar + её участники → доменное событие (формат-агностичный kind даёт вызывающий). */
export function toDomainEvent(
  row: EventsCalendarRow,
  parts: EventParticipantsRow[],
  kind: CalendarEventKind,
): CalendarEvent {
  const participants: CalendarParticipant[] = parts.map((p) => ({
    user_id: p.user_id,
    display_name: p.user_id === CURRENT_USER_ID ? 'Вы' : DISPLAY_NAMES[p.user_id] ?? 'Участник',
    response: responseToRsvp(p.response),
  }));
  const mine = participants.find((p) => p.user_id === CURRENT_USER_ID);
  return {
    id: row.id,
    calendar_id: row.business_id !== null ? 'cal-team' : 'cal-me',
    title: row.title,
    kind,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    all_day: row.all_day,
    location: row.location,
    description: row.description,
    project_id: row.project_id,
    cancelled: row.cancelled_at !== null,
    my_rsvp: mine !== undefined ? mine.response : 'invited',
    participants,
  };
}

/** Чистый апдейт моего RSVP для оптимистичной локальной смены состояния на экране. */
export function withRsvp(ev: CalendarEvent, status: RsvpStatus): CalendarEvent {
  return {
    ...ev,
    my_rsvp: status,
    participants: ev.participants.map((p) =>
      p.user_id === CURRENT_USER_ID ? { ...p, response: status } : p,
    ),
  };
}

/* ------------------------------------------------------------------ */
/* Мок-генерация (детерминированная, якорь — Date.now())               */
/* ------------------------------------------------------------------ */

const NOW_MS = Date.now();
const DAY_MS = 86_400_000;
const isoAt = (ms: number): string => new Date(ms).toISOString();

const CALENDARS: CalendarMeta[] = [
  { id: 'cal-me', title: 'Мой календарь', owner_user_id: CURRENT_USER_ID, visibility: 'private' },
  { id: 'cal-team', title: 'Календарь десятки', owner_user_id: 'u1', visibility: 'public' },
];

const DISPLAY_NAMES: Record<string, string> = {
  u1: 'Анна Ковалёва',
  u2: 'Дмитрий Орлов',
  u3: 'Мария Светлова',
  u4: 'Игорь Тень',
  u5: 'Пётр Гранин',
  u6: 'Елена Соль',
  u7: 'Кирилл Мороз',
  u8: 'Ольга Ветрова',
};
const USER_IDS = Object.keys(DISPLAY_NAMES);

type KindSpec = { kind: CalendarEventKind; schemaType: EventsCalendarRow['type']; title: string };

const EVENT_SPECS: KindSpec[] = [
  { kind: 'mixer', schemaType: 'event', title: 'Синдикат: питч-сессия' },
  { kind: 'offline', schemaType: 'dinner', title: 'Завтрак с ментором' },
  { kind: 'online', schemaType: 'call', title: 'Онколл по юнит-экономике' },
  { kind: 'online', schemaType: 'meeting', title: 'Десятка: недельная сверка' },
  { kind: 'offline', schemaType: 'dinner', title: 'Ужин резидентов' },
  { kind: 'mixer', schemaType: 'event', title: 'Микс-нетворкинг сообщества' },
  { kind: 'online', schemaType: 'call', title: 'Разбор договора займа' },
  { kind: 'offline', schemaType: 'deadline', title: 'Дедлайн сбора по проекту' },
  { kind: 'offline', schemaType: 'meeting', title: 'Кофе-поинт с инвестором' },
  { kind: 'online', schemaType: 'call', title: 'Вебинар: KYC за 15 минут' },
  { kind: 'mixer', schemaType: 'event', title: 'Микс: презентация бизнеса' },
  { kind: 'offline', schemaType: 'meeting', title: 'Стратегическая сессия десятки' },
  { kind: 'online', schemaType: 'call', title: 'Созвон десятки: рейтинг недели' },
  { kind: 'offline', schemaType: 'dinner', title: 'Бренд-завтрак партнёров' },
  { kind: 'mixer', schemaType: 'event', title: 'Микс-разбор рисков' },
  { kind: 'online', schemaType: 'event', title: 'Итоги сезона: онлайн-эфир' },
];

const HOURS = [9, 11, 13, 15, 17, 19, 21] as const;
const OFFLINE_PLACES = ['Коворкинг «АномалиЯ», Москва', 'Резиденция десятки, СПб', 'Лофт «Точка сборки»'] as const;
const RESP_CYCLE: SchemaParticipantResponse[] = ['going', 'invited', 'not_going'];
const MY_RSVP_CYCLE: SchemaParticipantResponse[] = ['invited', 'going', 'invited', 'not_going', 'going', 'invited'];

/** Первый день текущего месяца, локальное полночь. */
function startOfMonthMs(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** Число календарных дней в месяце [year, month0]. */
function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate();
}

// Горизонт генерации: весь текущий месяц + весь следующий (≈59–62 дня).
const CUR = new Date(NOW_MS);
const GEN_MONTH_START = startOfMonthMs(NOW_MS);
const GEN_RANGE_DAYS =
  daysInMonth(CUR.getFullYear(), CUR.getMonth()) + daysInMonth(CUR.getFullYear(), CUR.getMonth() + 1);

interface GeneratedSpec {
  row: EventsCalendarRow;
  parts: EventParticipantsRow[];
  kind: CalendarEventKind;
}

const GENERATED: GeneratedSpec[] = EVENT_SPECS.map((spec, i): GeneratedSpec => {
  // Позиция в горизонте: шаг 13 взаимно прост с длиной горизонта → равномерный «разброс» без random().
  const dayIdx = (i * 13 + 5) % GEN_RANGE_DAYS;
  const start = new Date(GEN_MONTH_START + dayIdx * DAY_MS);
  start.setHours(HOURS[i % HOURS.length]!, (i % 2) * 30, 0, 0);
  const allDay = spec.schemaType === 'deadline';
  const startMs = start.getTime();
  const durMin = 60 + (i % 3) * 30;

  const eventId = `evt-${String(i + 1).padStart(2, '0')}`;
  const row: EventsCalendarRow = {
    id: eventId,
    created_at: isoAt(NOW_MS - (EVENT_SPECS.length - i) * DAY_MS),
    updated_at: isoAt(NOW_MS - (EVENT_SPECS.length - i) * DAY_MS),
    is_seed: true,
    owner_id: i % 3 === 0 ? CURRENT_USER_ID : USER_IDS[i % USER_IDS.length]!,
    title: spec.title,
    type: spec.schemaType,
    starts_at: isoAt(startMs),
    ends_at: allDay ? null : isoAt(startMs + durMin * 60_000),
    all_day: allDay,
    is_online: spec.kind !== 'offline',
    location:
      spec.kind === 'offline'
        ? OFFLINE_PLACES[i % OFFLINE_PLACES.length]!
        : spec.kind === 'online'
          ? 'Видеосвязь · ссылка в чате события'
          : 'Лофт «АномалиЯ» + прямая трансляция',
    description: `Демо-событие витрины календаря: ${spec.title.toLowerCase()}. Формат: ${spec.kind}.`,
    project_id: i % 4 === 0 ? 'prj-demo-1' : null,
    business_id: i % 2 === 0 ? 'biz-demo-1' : null,
    visibility: 'public',
    // Одно отменённое событие для проверки состояния «Отменено» на E30.
    cancelled_at: i === 10 ? isoAt(NOW_MS - DAY_MS) : null,
  };

  const myResponse = MY_RSVP_CYCLE[i % MY_RSVP_CYCLE.length]!;
  const parts: EventParticipantsRow[] = [];
  const guestCount = 2 + (i % 4);
  for (let j = 0; j < guestCount; j += 1) {
    const uid = USER_IDS[(i * 3 + j * 5) % USER_IDS.length]!;
    const resp = RESP_CYCLE[(i + j) % RESP_CYCLE.length]!;
    parts.push(participantRow(`ep-${eventId}-${uid}`, eventId, uid, resp));
  }
  parts.push(participantRow(`ep-${eventId}-me`, eventId, CURRENT_USER_ID, myResponse));

  return { row, parts, kind: spec.kind };
});

function participantRow(
  id: string,
  eventId: string,
  userId: string,
  response: SchemaParticipantResponse,
): EventParticipantsRow {
  const stamp = isoAt(NOW_MS - 2 * DAY_MS);
  return {
    id,
    created_at: stamp,
    updated_at: stamp,
    is_seed: true,
    event_id: eventId,
    user_id: userId,
    response,
    responded_at: response === 'invited' ? null : stamp,
  };
}

const ALL_EVENTS: CalendarEvent[] = GENERATED.map((g) => toDomainEvent(g.row, g.parts, g.kind)).sort(
  (a, b) => a.starts_at.localeCompare(b.starts_at),
);

/* ------------------------------------------------------------------ */
/* Публичный API загрузки (мок с имитацией сетевой задержки)           */
/* ------------------------------------------------------------------ */

const wait = (ms: number): Promise<void> =>
  new Promise<void>((resolve) => {
    setTimeout(() => resolve(), ms);
  });

async function net<T>(v: T): Promise<T> {
  await wait(220);
  return v;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Локальный 'YYYY-MM-DD' из Date. */
function toDateISO(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Индекс дня в неделе, Пн=0 … Вс=6. */
function mondayIndex(d: Date): number {
  return (d.getDay() + 6) % 7;
}

export async function getCalendars(): Promise<CalendarMeta[]> {
  return net([...CALENDARS]);
}

/**
 * Сетка месяца + плоский список событий.
 * @param year  полный год (например 2026)
 * @param month 1–12
 */
export async function getCalendarMonth(year: number, month: number): Promise<CalendarMonth> {
  const month0 = month - 1;
  const first = new Date(year, month0, 1);
  const last = new Date(year, month0 + 1, 0);

  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - mondayIndex(first));
  const gridEnd = new Date(last);
  gridEnd.setDate(last.getDate() + (6 - mondayIndex(last)));

  const days: CalendarDay[] = [];
  const dayEvents: CalendarEvent[] = [];
  const cursor = new Date(gridStart);
  while (cursor <= gridEnd) {
    const dateISO = toDateISO(cursor);
    const inMonth = cursor.getFullYear() === year && cursor.getMonth() === month0;
    const events = ALL_EVENTS.filter((e) => toDateISO(new Date(e.starts_at)) === dateISO);
    days.push({ dateISO, inMonth, events });
    if (inMonth) dayEvents.push(...events);
    cursor.setDate(cursor.getDate() + 1);
  }
  dayEvents.sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  return net({ year, month, days, dayEvents });
}

export async function getEventById(id: string): Promise<CalendarEvent | null> {
  const found = ALL_EVENTS.find((e) => e.id === id);
  return net(found !== undefined ? { ...found } : null);
}
