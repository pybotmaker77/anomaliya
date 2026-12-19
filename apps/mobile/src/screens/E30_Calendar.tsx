/**
 * E30 — Календарь (домен «Календарь / События»).
 *
 * Данные: DataPort через useAppPort (единственная граница UI↔BaaS, 04 §2.5):
 *   • getCalendarMonth(year, month) → CalendarMonthView (сетка + плоский список);
 *   • rsvpEvent(eventId, 'going' | 'not_going') → void (идемпотентный UPSERT).
 * Глубокий импорт ext/calendar удалён: типы View берутся из корня
 * @anomaliya/data-access (CalendarMonthView / CalendarEventView /
 * RsvpStatusView / RsvpDecision — packages/data-access/src/types.ts).
 *
 * Маппинг RSVP: прежние значения ext (invited/accepted/declined) сохранены как
 * RsvpStatusView для отображения; кнопка «Иду» шлёт going → accepted,
 * «Не смогу» — not_going → declined. invited — только исходное состояние
 * (порт его не принимает).
 *
 * RSVP: оптимистичное локальное переключение поверх загруженных данных; при
 * ошибке порта — откат override + inline-ошибка под кнопками события.
 *
 * Состояния G-3 (ТЗ v2 §0.3): loading → ready; ошибка загрузки → errorServer c retry.
 * EMPTY намеренно не используется: пустой месяц остаётся валидным контентом (сетка видна).
 *
 * Контракт AnCalendarCell/AnCalendarDayRow принят по экспортам типов
 * packages/ui-kit/src/index.ts (CalendarCellProps, CalendarDayRowProps, CalendarEventKind);
 * исходники компонентов в этой поставке недоступны — при расхождении сигнатур
 * править ТОЛЬКО места использования ниже (MonthGrid / DayEventRow).
 *
 * Правила: цвета/отступы только из @anomaliya/tokens (без hex-литералов), strict TS,
 * RN-safe (без document/window/alert), стили — StyleSheet.create.
 */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

// SINK(путь): модуль контекста приложения, отдающий DataPort — совпадает с
// использованием useAppPort в остальных экранах волн Ф1 (E10/E14/…). При
// расхождении пути в монорепе править только эту строку.
import { useAppPort } from '../hooks/useAppPort';
import type {
  CalendarEventView,
  CalendarMonthView,
  RsvpDecision,
  RsvpStatusView,
} from '@anomaliya/data-access';
import { bg, gold, radius, semantic, spacing, stroke, text as t } from '@anomaliya/tokens';
import {
  AnBox,
  AnButton,
  AnCalendarCell,
  AnCalendarDayRow,
  AnScreen,
  AnText,
  type CalendarEventKind,
  type ScreenPhase,
} from '@anomaliya/ui-kit';

/** Тип порта выводим из хука контекста — не зависим от реэкспорта DataPort из корня пакета. */
type AppPort = ReturnType<typeof useAppPort>;

/* ------------------------------------------------------------------ */
/* Утилиты RSVP и ошибок                                               */
/* ------------------------------------------------------------------ */

/**
 * Маппинг каноничного решения порта (CHECK event_participants.response:
 * going | not_going) в отображаемый доменный статус RsvpStatusView:
 * going → 'Иду' (accepted), not_going → 'Не смогу' (declined).
 */
const DECISION_TO_STATUS: Record<RsvpDecision, RsvpStatusView> = {
  going: 'accepted',
  not_going: 'declined',
};

/**
 * SINK: локальное зеркало чистого хелпера ext/calendar.withRsvp (порт его не
 * переэкспортирует). Удалять вместе с прочими SINK-зеркалами после реэкспорта
 * утилит из корня @anomaliya/data-access.
 */
function withRsvpView(event: CalendarEventView, status: RsvpStatusView): CalendarEventView {
  return { ...event, my_rsvp: status };
}

/** Сообщение из ошибки порта: Error или нормализованный DataError (АРХ-26, поля message). */
function errMessage(e: unknown, fallback: string): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'object' && e !== null) {
    const m = (e as { message?: unknown }).message;
    if (typeof m === 'string' && m.length > 0) return m;
  }
  return fallback;
}

/* ------------------------------------------------------------------ */
/* Форматирование дат (без Intl — безопасно для Hermes)                */
/* ------------------------------------------------------------------ */

const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
] as const;
const MONTH_SHORT = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
] as const;
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

const KIND_LABEL: Record<CalendarEventKind, string> = {
  offline: 'Оффлайн',
  online: 'Онлайн',
  mixer: 'Микс',
};

const RSVP_LABEL: Record<RsvpStatusView, string> = {
  invited: 'Приглашение',
  accepted: 'Иду',
  declined: 'Не смогу',
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

function toDateISO(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDateISO(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map((p) => Number.parseInt(p, 10));
  return { y: y ?? 1970, m: m ?? 1, d: d ?? 1 };
}

function formatMonthTitle(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1] ?? ''} ${String(year)}`;
}

function formatDayHeading(dateISO: string): string {
  const { m, d } = parseDateISO(dateISO);
  return `${String(d)} ${MONTH_SHORT[m - 1] ?? ''}`;
}

function formatTime(iso: string): string {
  const dt = new Date(iso);
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

function eventTimeLabel(ev: CalendarEventView): string {
  if (ev.all_day) return 'Весь день';
  const end = ev.ends_at !== null ? ` – ${formatTime(ev.ends_at)}` : '';
  return `${formatTime(ev.starts_at)}${end}`;
}

function rsvpColor(status: RsvpStatusView): string {
  if (status === 'accepted') return semantic.success.color;
  if (status === 'declined') return semantic.error.color;
  return t.muted;
}

const TODAY_ISO = toDateISO(new Date());

/* ------------------------------------------------------------------ */
/* Хук загрузки месяца (G-3: generation-guard поверх порта)            */
/* ------------------------------------------------------------------ */

interface MonthState {
  phase: ScreenPhase;
  data: CalendarMonthView | null;
  error: string | null;
}

function useCalendarMonth(
  port: AppPort,
  year: number,
  month: number,
): MonthState & { retry: () => void } {
  const [state, setState] = React.useState<MonthState>({ phase: 'loading', data: null, error: null });
  const generation = React.useRef(0);

  const retry = React.useCallback(() => {
    const myGen = ++generation.current;
    setState((s) => ({ phase: 'loading', data: s.data, error: null }));
    port
      .getCalendarMonth(year, month)
      .then((data) => {
        if (myGen === generation.current) setState({ phase: 'ready', data, error: null });
      })
      .catch((e: unknown) => {
        if (myGen !== generation.current) return;
        const message = errMessage(e, 'Не удалось загрузить календарь');
        console.error('[E30]', message); // G-3c: локальный лог ошибки
        setState({ phase: 'errorServer', data: null, error: message });
      });
  }, [port, year, month]);

  React.useEffect(() => {
    retry();
  }, [retry]);

  return { ...state, retry };
}

/* ------------------------------------------------------------------ */
/* Сетка месяца                                                        */
/* ------------------------------------------------------------------ */

function MonthGrid(props: {
  days: CalendarMonthView['days'];
  selectedISO: string;
  onSelect: (dateISO: string) => void;
}): React.JSX.Element {
  const weeks: Array<CalendarMonthView['days'][number]> = [];
  for (let i = 0; i < props.days.length; i += 7) {
    weeks.push(props.days.slice(i, i + 7));
  }
  return (
    <View style={styles.grid}>
      {/* Ряд названий дней: обязателен явный row — иначе RN складывает их в колонку. */}
      <View style={styles.weekdayRow}>
        {WEEKDAYS.map((wd) => (
          <AnText key={wd} variant="caption" color="muted" style={styles.weekday}>
            {wd}
          </AnText>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <View key={`w${String(wi)}`} style={styles.weekRow}>
          {week.map((day) => (
            <View key={day.dateISO} style={styles.cellWrap}>
              {/* Контракт см. шапку файла: ячейка knows только дату/флаги/точки событий. */}
              <AnCalendarCell
                day={parseDateISO(day.dateISO).d}
                today={day.dateISO === TODAY_ISO}
                selected={day.dateISO === props.selectedISO}
                outsideMonth={!day.inMonth}
                eventKinds={day.events.map((e) => e.kind as CalendarEventKind)}
                onPress={() => props.onSelect(day.dateISO)}
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Карточка события дня + RSVP                                         */
/* ------------------------------------------------------------------ */

function DayEventRow(props: {
  event: CalendarEventView;
  /** id текущего пользователя (port.auth.currentUser); null — ещё не резолвится. */
  selfId: string | null;
  /** Inline-ошибка последней неудачной RSVP-попытки для этого события. */
  rsvpError: string | null;
  onRsvp: (eventId: string, decision: RsvpDecision) => void;
}): React.JSX.Element {
  const { event } = props;
  // SINK(CURRENT_USER_ID): ext-константа CURRENT_USER_ID удалена вместе с ext-импортом;
  // себя определяем через port.auth.currentUser(). До резолва (selfId === null)
  // участники считаются без исключения себя — временная деградация счётчика.
  const isSelf = (userId: string): boolean => props.selfId !== null && userId === props.selfId;
  const acceptedNames = event.participants
    .filter((p) => !isSelf(p.user_id) && p.response === 'accepted')
    .map((p) => p.display_name);
  const othersCount = event.participants.filter((p) => !isSelf(p.user_id)).length;

  return (
    <AnBox padding={spacing.sp3} style={styles.eventCard}>
      {/* Строка события: время/тип/название — штатный компонент календаря ui-kit. */}
      <AnCalendarDayRow
        timeLabel={eventTimeLabel(event)}
        kind={event.kind as CalendarEventKind}
        title={event.title + (event.cancelled ? ' · отменено' : '')}
      />

      <View style={styles.metaRow}>
        <AnText variant="caption" color="muted">
          {KIND_LABEL[event.kind]}
          {event.location !== null ? ` · ${event.location}` : ''}
        </AnText>
      </View>
      <View style={styles.metaRow}>
        <AnText variant="caption" color="secondary">
          Участников: {String(othersCount)}
          {acceptedNames.length > 0 ? ` · подтвердили: ${acceptedNames.join(', ')}` : ''}
        </AnText>
      </View>

      {event.cancelled ? (
        <AnText variant="bodySm" color="muted" style={styles.cancelledText}>
          Отменено организатором
        </AnText>
      ) : (
        <>
          <View style={styles.rsvpRow}>
            <AnText variant="caption" style={[styles.rsvpStatus, { color: rsvpColor(event.my_rsvp) }]}>
              {RSVP_LABEL[event.my_rsvp]}
            </AnText>
            <View style={styles.rsvpButtons}>
              <AnButton
                title="Иду"
                variant={event.my_rsvp === 'accepted' ? 'primary' : 'ghost'}
                onPress={() => props.onRsvp(event.id, 'going')}
              />
              <AnButton
                title="Не смогу"
                variant={event.my_rsvp === 'declined' ? 'primary' : 'ghost'}
                onPress={() => props.onRsvp(event.id, 'not_going')}
              />
            </View>
          </View>
          {props.rsvpError !== null ? (
            <AnText variant="caption" style={styles.rsvpError}>
              {props.rsvpError}
            </AnText>
          ) : null}
        </>
      )}
    </AnBox>
  );
}

/* ------------------------------------------------------------------ */
/* Экранный контент (оборачивается в AnScreen)                         */
/* ------------------------------------------------------------------ */

function CalendarContent(props: {
  data: CalendarMonthView;
  selectedISO: string;
  selfId: string | null;
  rsvpErrors: Record<string, string>;
  onSelect: (dateISO: string) => void;
  onShiftMonth: (delta: number) => void;
  onRsvp: (eventId: string, decision: RsvpDecision) => void;
}): React.JSX.Element {
  const { data } = props;
  const selectedDay = data.days.find((d) => d.dateISO === props.selectedISO) ?? null;
  const dayEvents = selectedDay !== null ? selectedDay.events : [];

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      {/* Шапка месяца: ◀ Название ▶ */}
      <View style={styles.monthHeader}>
        <Pressable hitSlop={spacing.sp2} onPress={() => props.onShiftMonth(-1)}>
          <AnText variant="h4" style={styles.navArrow}>
            ‹
          </AnText>
        </Pressable>
        <AnText variant="h3">{formatMonthTitle(data.year, data.month)}</AnText>
        <Pressable hitSlop={spacing.sp2} onPress={() => props.onShiftMonth(1)}>
          <AnText variant="h4" style={styles.navArrow}>
            ›
          </AnText>
        </Pressable>
      </View>

      <AnBox padding={spacing.sp3} style={styles.gridCard}>
        <MonthGrid days={data.days} selectedISO={props.selectedISO} onSelect={props.onSelect} />
      </AnBox>

      {/* Список событий выбранного дня */}
      <AnText variant="overline" color="secondary" style={styles.dayHeading}>
        {selectedDay !== null ? formatDayHeading(selectedDay.dateISO) : ''}
      </AnText>
      {dayEvents.length === 0 ? (
        <AnText variant="bodySm" color="muted" style={styles.emptyDay}>
          В этот день событий нет
        </AnText>
      ) : (
        <View style={styles.eventList}>
          {dayEvents.map((ev) => (
            <DayEventRow
              key={`${selectedDay?.dateISO ?? 'x'}-${ev.id}`}
              event={ev}
              selfId={props.selfId}
              rsvpError={props.rsvpErrors[ev.id] ?? null}
              onRsvp={props.onRsvp}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

/* ------------------------------------------------------------------ */
/* E30                                                                 */
/* ------------------------------------------------------------------ */

export function CalendarScreen(): React.JSX.Element {
  const port = useAppPort();
  const initial = new Date();
  const [cursor, setCursor] = React.useState<{ year: number; month: number }>({
    year: initial.getFullYear(),
    month: initial.getMonth() + 1, // 1–12
  });
  const res = useCalendarMonth(port, cursor.year, cursor.month);

  const [selectedISO, setSelectedISO] = React.useState<string>(TODAY_ISO);
  // Оптимистичные локальные RSVP-ответы поверх загруженных данных.
  const [rsvpOverrides, setRsvpOverrides] = React.useState<Record<string, RsvpStatusView>>({});
  // Зеркало состояния для чтения «предыдущего значения» вне цикла рендеров
  // (откат при неудаче порта) и защита от параллельных попыток на одно событие.
  const overridesRef = React.useRef<Record<string, RsvpStatusView>>({});
  const busyRef = React.useRef<Set<string>>(new Set());
  // Inline-ошибки RSVP: eventId → текст последней неудачи (очищается при новой попытке).
  const [rsvpErrors, setRsvpErrors] = React.useState<Record<string, string>>({});

  // Кто «я» в списках участников: id из порта (port.auth.currentUser).
  const [selfId, setSelfId] = React.useState<string | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    port.auth
      .currentUser()
      .then((u) => {
        if (!cancelled) setSelfId(u?.id ?? null);
      })
      .catch((e: unknown) => {
        // Без влияния на рендер: счётчик участников просто посчитается без исключения себя.
        console.error('[E30]', errMessage(e, 'Не удалось определить текущего пользователя'));
      });
    return () => {
      cancelled = true;
    };
  }, [port]);

  // После смены месяца: если выбранный день выпал из месяца — сброс на сегодня или 1-е число.
  React.useEffect(() => {
    const sel = parseDateISO(selectedISO);
    if (sel.y !== cursor.year || sel.m !== cursor.month) {
      const now = new Date();
      setSelectedISO(
        now.getFullYear() === cursor.year && now.getMonth() + 1 === cursor.month
          ? TODAY_ISO
          : `${String(cursor.year)}-${pad2(cursor.month)}-01`,
      );
    }
  }, [cursor, selectedISO]);

  const data = React.useMemo<CalendarMonthView | null>(() => {
    if (res.data === null) return null;
    if (Object.keys(rsvpOverrides).length === 0) return res.data;
    const patch = (ev: CalendarEventView): CalendarEventView => {
      const override = rsvpOverrides[ev.id];
      return override !== undefined ? withRsvpView(ev, override) : ev;
    };
    return {
      ...res.data,
      days: res.data.days.map((d) => ({ ...d, events: d.events.map(patch) })),
      dayEvents: res.data.dayEvents.map(patch),
    };
  }, [res.data, rsvpOverrides]);

  const shiftMonth = React.useCallback((delta: number) => {
    setCursor((c) => {
      const d = new Date(c.year, c.month - 1 + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() + 1 };
    });
  }, []);

  const handleRsvp = React.useCallback(
    (eventId: string, decision: RsvpDecision): void => {
      if (busyRef.current.has(eventId)) return; // одна незавершённая попытка на событие
      busyRef.current.add(eventId);

      const prev = overridesRef.current[eventId]; // undefined — серверный my_rsvp без override
      const apply = (next: Record<string, RsvpStatusView>): void => {
        overridesRef.current = next;
        setRsvpOverrides(next);
      };

      // Оптимистик: сразу показываем ожидаемый ответ.
      apply({ ...overridesRef.current, [eventId]: DECISION_TO_STATUS[decision] });
      setRsvpErrors((errs) => {
        if (!(eventId in errs)) return errs;
        const next = { ...errs };
        delete next[eventId];
        return next;
      });

      void (async () => {
        try {
          await port.rsvpEvent(eventId, decision);
        } catch (e: unknown) {
          // Откат: снимаем override (или возвращаем прежний локальный ответ).
          const rolled = { ...overridesRef.current };
          if (prev === undefined) delete rolled[eventId];
          else rolled[eventId] = prev;
          apply(rolled);
          const message = errMessage(e, 'Не удалось отправить ответ');
          console.error('[E30]', message); // G-3c: локальный лог ошибки
          setRsvpErrors((errs) => ({ ...errs, [eventId]: message }));
        } finally {
          busyRef.current.delete(eventId);
        }
      })();
    },
    [port],
  );

  return (
    <AnScreen phase={res.phase} skeleton="card" serverMessage={res.error ?? undefined} onRetry={res.retry}>
      {data !== null ? (
        <CalendarContent
          data={data}
          selectedISO={selectedISO}
          selfId={selfId}
          rsvpErrors={rsvpErrors}
          onSelect={setSelectedISO}
          onShiftMonth={shiftMonth}
          onRsvp={handleRsvp}
        />
      ) : null}
    </AnScreen>
  );
}

/* ------------------------------------------------------------------ */
/* Стили: значения исключительно из @anomaliya/tokens                  */
/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: spacing.sp5,
    gap: spacing.sp3,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sp1,
  },
  navArrow: {
    color: gold.base,
    paddingHorizontal: spacing.sp3,
  },
  gridCard: {
    backgroundColor: bg.raised,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: stroke.hairline,
  },
  grid: {
    gap: spacing.sp1,
  },
  weekdayRow: {
    flexDirection: 'row',
    gap: spacing.sp1 / 2,
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
    marginBottom: spacing.sp1,
  },
  weekRow: {
    flexDirection: 'row',
  },
  cellWrap: {
    flex: 1,
    marginHorizontal: spacing.sp1 / 4,
  },
  dayHeading: {
    marginTop: spacing.sp1,
    paddingHorizontal: spacing.sp1,
  },
  emptyDay: {
    paddingHorizontal: spacing.sp1,
  },
  eventList: {
    gap: spacing.sp2,
  },
  eventCard: {
    backgroundColor: bg.raised,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: stroke.hairline,
    gap: spacing.sp2,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cancelledText: {
    textDecorationLine: 'line-through',
  },
  rsvpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sp2,
  },
  rsvpStatus: {
    flexShrink: 1,
  },
  rsvpButtons: {
    flexDirection: 'row',
    gap: spacing.sp2,
  },
  rsvpError: {
    color: semantic.error.color,
  },
});
