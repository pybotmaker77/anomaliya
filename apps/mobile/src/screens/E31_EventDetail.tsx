/**
 * E31 — Детали события (домен «Календарь / События»).
 *
 * Данные: DataPort через useAppPort (единственная граница UI↔BaaS, 04 §2.5).
 * Глубокий импорт ext/calendar удалён; типы View — из корня @anomaliya/data-access
 * (CalendarEventView / RsvpStatusView / RsvpDecision — packages/data-access/src/types.ts).
 *
 * ОГРАНИЧЕНИЕ ПОРТА: у DataPort нет метода getEventById (см. port.ts: из календаря
 * только getCalendarMonth и rsvpEvent). Загрузка события реализована поиском по
 * port.getCalendarMonth(...).dayEvents в окне трёх месяцев вокруг сегодня
 * (предыдущий, текущий, следующий) с generation-guard; первое совпадение по id —
 * данные экрана. Пустой результат → штатный EMPTY «Событие не найдено».
 * // TODO-DELIVERY: при появлении port.eventById(id) заменить окно поиска на один вызов.
 *
 * Маппинг RSVP: отображаемый статус — RsvpStatusView (invited/accepted/declined);
 * кнопка «Иду» шлёт port.rsvpEvent(id, 'going') → accepted, «Не смогу» — 'not_going'
 * → declined. Оптимистичная локальная смена состояния чистым зеркалом withRsvpView();
 * при ошибке порта — откат override + inline-ошибка под кнопками.
 *
 * Контракты компонентов вне зоны чтения этой поставки (AnAvatar, AnEmptyState) приняты
 * минимальными по экспортам packages/ui-kit/src/index.ts; при расхождении сигнатур
 * править ТОЛЬКО места использования ниже. Аналогично предполагается полный набор
 * semantic-токенов { success, warning, error, info } c полем .color (E30 демонстрирует
 * success/error в том же доступе).
 *
 * Правила: цвета/отступы только из @anomaliya/tokens (без hex-литералов), strict TS,
 * RN-safe (без document/window/alert/Intl — даты форматируются вручную), StyleSheet.create.
 */

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

// SINK(путь): модуль контекста приложения, отдающий DataPort — совпадает с
// использованием useAppPort в остальных экранах волн Ф1 (E10/E14/…). При
// расхождении пути в монорепе править только эту строку.
import { useAppPort } from '../providers/AppProviders';
import type {
  CalendarEventView,
  RsvpDecision,
  RsvpStatusView,
} from '@anomaliya/data-access';
import { bg, gold, radius, semantic, spacing, stroke, text as t } from '@anomaliya/tokens';
import {
  AnAvatar,
  AnBox,
  AnButton,
  AnEmptyState,
  AnScreen,
  AnText,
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
/* Форматирование дат (RU, без Intl — безопасно для Hermes)            */
/* ------------------------------------------------------------------ */

/** Родительный падеж месяцев: «19 декабря 2026». */
const MONTH_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
] as const;

/** Индекс — Date.getDay() (0 = воскресенье). */
const WEEKDAY_FULL = [
  'воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота',
] as const;

const KIND_LABEL: Record<CalendarEventView['kind'], string> = {
  offline: 'Оффлайн',
  online: 'Онлайн',
  mixer: 'Микс',
};

/** Тип-чип: цвет из semantic-палитры токенов. */
const KIND_COLOR: Record<CalendarEventView['kind'], string> = {
  offline: semantic.success.color,
  online: semantic.info.color,
  mixer: semantic.warning.color,
};

const RSVP_LABEL: Record<RsvpStatusView, string> = {
  invited: 'Приглашение — ответ не дан',
  accepted: 'Вы подтвердили участие',
  declined: 'Вы отказались от участия',
};

const MAX_AVATARS = 8;

const pad2 = (n: number): string => String(n).padStart(2, '0');

function formatTime(iso: string): string {
  const dt = new Date(iso);
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

/** «19 декабря 2026, суббота» — дата старта, человекочитаемо по-русски. */
function formatDateLine(iso: string): string {
  const dt = new Date(iso);
  return `${String(dt.getDate())} ${MONTH_GEN[dt.getMonth()] ?? ''} ${String(dt.getFullYear())}, ${WEEKDAY_FULL[dt.getDay()] ?? ''}`;
}

/** «15:00 – 16:30» / «15:00» / «Весь день». */
function formatTimeLine(ev: CalendarEventView): string {
  if (ev.all_day) return 'Весь день';
  const end = ev.ends_at !== null ? ` – ${formatTime(ev.ends_at)}` : '';
  return `${formatTime(ev.starts_at)}${end}`;
}

function rsvpColor(status: RsvpStatusView): string {
  if (status === 'accepted') return semantic.success.color;
  if (status === 'declined') return semantic.error.color;
  return t.muted;
}

/* ------------------------------------------------------------------ */
/* Хук загрузки события (G-3 поверх порта; поиск окном месяцев)        */
/* ------------------------------------------------------------------ */

interface EventState {
  phase: ScreenPhase;
  data: CalendarEventView | null;
  error: string | null;
}

/** Окно поиска события: [-1, 0, +1] месяц относительно текущего. */
const SEARCH_MONTH_OFFSETS = [-1, 0, 1] as const;

function useEventById(port: AppPort, id: string): EventState & { retry: () => void } {
  const [state, setState] = React.useState<EventState>({ phase: 'loading', data: null, error: null });
  const generation = React.useRef(0);

  const retry = React.useCallback(() => {
    const myGen = ++generation.current;
    setState((s) => ({ phase: 'loading', data: s.data, error: null }));

    const now = new Date();
    // Кандидаты: предыдущий / текущий / следующий месяц (человекочисленная нумерация).
    const months: Array<{ year: number; month: number }> = SEARCH_MONTH_OFFSETS.map((delta) => {
      const d = new Date(now.getFullYear(), now.getMonth() + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() + 1 };
    });

    void (async () => {
      try {
        for (const { year, month } of months) {
          if (myGen !== generation.current) return; // экран перемонтирован / сменился id
          const view = await port.getCalendarMonth(year, month);
          const found = view.dayEvents.find((ev) => ev.id === id) ?? null;
          if (myGen !== generation.current) return;
          if (found !== null) {
            setState({ phase: 'ready', data: found, error: null });
            return;
          }
        }
        // Ни в одном месяце окна: READY без данных → штатный EMPTY экрана.
        if (myGen === generation.current) setState({ phase: 'ready', data: null, error: null });
      } catch (e: unknown) {
        if (myGen !== generation.current) return;
        const message = errMessage(e, 'Не удалось загрузить событие');
        console.error('[E31]', message); // G-3c: локальный лог ошибки
        setState({ phase: 'errorServer', data: null, error: message });
      }
    })();
  }, [port, id]);

  React.useEffect(() => {
    retry();
  }, [retry]);

  return { ...state, retry };
}

/* ------------------------------------------------------------------ */
/* Участники: стек аватаров до 8 + «+N»                                */
/* ------------------------------------------------------------------ */

function ParticipantStack(props: { event: CalendarEventView }): React.JSX.Element {
  const shown = props.event.participants.slice(0, MAX_AVATARS);
  const hidden = props.event.participants.length - shown.length;
  return (
    <View style={styles.avatarRow}>
      {shown.map((p) => (
        // Контракт AnAvatar принят минимальным (см. шапки файла): достаточно имени.
        <AnAvatar key={p.user_id} name={p.display_name} />
      ))}
      {hidden > 0 ? (
        <View style={styles.moreBubble}>
          <AnText variant="caption" color="secondary">
            {`+${String(hidden)}`}
          </AnText>
        </View>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Экранный контент (оборачивается в AnScreen)                         */
/* ------------------------------------------------------------------ */

function EventDetailContent(props: {
  event: CalendarEventView;
  /** Inline-ошибка последней неудачной RSVP-попытки (null — ошибок нет). */
  rsvpError: string | null;
  onRsvp: (decision: RsvpDecision) => void;
}): React.JSX.Element {
  const { event } = props;
  const [calendarHintVisible, setCalendarHintVisible] = React.useState(false);

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      {/* Отменённое событие: warning-баннер сверху. */}
      {event.cancelled ? (
        <View style={styles.cancelledBanner}>
          <AnText variant="bodySm" style={styles.cancelledBannerText}>
            Событие отменено организатором
          </AnText>
        </View>
      ) : null}

      {/* Hero: название, дата+время, тип-чип, место. */}
      <AnText variant="h2">{event.title}</AnText>
      <AnText variant="bodySm" color="secondary">
        {formatDateLine(event.starts_at)}
      </AnText>
      <AnText variant="bodySm" color="secondary">
        {formatTimeLine(event)}
      </AnText>
      <View style={styles.heroMetaRow}>
        <View style={[styles.kindChip, { borderColor: KIND_COLOR[event.kind] }]}>
          <AnText variant="caption" style={{ color: KIND_COLOR[event.kind] }}>
            {KIND_LABEL[event.kind]}
          </AnText>
        </View>
      </View>
      {event.location !== null ? (
        <AnText variant="bodySm" color="muted">
          {`Место: ${event.location}`}
        </AnText>
      ) : null}

      {/* Описание. */}
      {event.description !== null ? (
        <AnBox padding={spacing.sp3} style={styles.card}>
          <AnText variant="overline" color="secondary">
            Описание
          </AnText>
          <AnText variant="bodySm">{event.description}</AnText>
        </AnBox>
      ) : null}

      {/* Участники. */}
      <AnBox padding={spacing.sp3} style={styles.card}>
        <AnText variant="overline" color="secondary">
          {`Участники (${String(event.participants.length)})`}
        </AnText>
        <ParticipantStack event={event} />
      </AnBox>

      {/* Моё участие: RSVP-кнопки (disabled у отменённого события). */}
      <AnBox padding={spacing.sp3} style={styles.card}>
        <AnText variant="overline" color="secondary">
          Моё участие
        </AnText>
        <AnText variant="caption" style={{ color: rsvpColor(event.my_rsvp) }}>
          {RSVP_LABEL[event.my_rsvp]}
        </AnText>
        <View style={styles.rsvpButtons}>
          <AnButton
            title="Иду"
            variant={event.my_rsvp === 'accepted' ? 'primary' : 'ghost'}
            disabled={event.cancelled}
            onPress={() => props.onRsvp('going')}
          />
          <AnButton
            title="Не смогу"
            variant={event.my_rsvp === 'declined' ? 'primary' : 'ghost'}
            disabled={event.cancelled}
            onPress={() => props.onRsvp('not_going')}
          />
        </View>
        {props.rsvpError !== null ? (
          <AnText variant="caption" style={styles.rsvpError}>
            {props.rsvpError}
          </AnText>
        ) : null}
      </AnBox>

      {/* Экспорт в системный календарь: заглушка до подключения нативного API. */}
      <AnButton
        title="Добавить в календарь"
        variant="ghost"
        onPress={() => setCalendarHintVisible(true)}
      />
      {calendarHintVisible ? (
        <AnText variant="caption" color="muted">
          TODO: экспорт в календарь устройства появится после подключения нативного API
          (без реального вызова на мок-этапе).
        </AnText>
      ) : null}
    </ScrollView>
  );
}

/* ------------------------------------------------------------------ */
/* E31                                                                 */
/* ------------------------------------------------------------------ */

export function EventDetailScreen({
  route,
}: {
  route: { params: { eventId: string } };
}): React.JSX.Element {
  const port = useAppPort();
  const res = useEventById(port, route.params.eventId);

  // Оптимистичный локальный RSVP поверх загруженного события (чистое зеркало withRsvpView).
  const [rsvpOverride, setRsvpOverride] = React.useState<RsvpStatusView | null>(null);
  // Зеркало для чтения предыдущего значения при откате + защита от параллельных попыток.
  const overrideRef = React.useRef<RsvpStatusView | null>(null);
  const busyRef = React.useRef(false);
  // Inline-ошибка последней неудачной попытки (очищается при новой попытке).
  const [rsvpError, setRsvpError] = React.useState<string | null>(null);

  React.useEffect(() => {
    // Новый id — сброс локального ответа и ошибки.
    overrideRef.current = null;
    setRsvpOverride(null);
    setRsvpError(null);
    busyRef.current = false;
  }, [route.params.eventId]);

  const event = React.useMemo<CalendarEventView | null>(() => {
    if (res.data === null) return null;
    return rsvpOverride !== null ? withRsvpView(res.data, rsvpOverride) : res.data;
  }, [res.data, rsvpOverride]);

  const handleRsvp = React.useCallback(
    (decision: RsvpDecision): void => {
      if (busyRef.current || res.data === null) return; // одна незавершённая попытка на экран
      busyRef.current = true;
      const eventId = res.data.id; // фиксируем id до асинхронной части (sужение TS вне замыкания)

      const prev = overrideRef.current; // null — серверный my_rsvp без override
      const apply = (next: RsvpStatusView | null): void => {
        overrideRef.current = next;
        setRsvpOverride(next);
      };

      // Оптимистик: сразу показываем ожидаемый ответ.
      apply(DECISION_TO_STATUS[decision]);
      setRsvpError(null);

      void (async () => {
        try {
          await port.rsvpEvent(eventId, decision);
        } catch (e: unknown) {
          apply(prev); // откат к прежнему состоянию
          const message = errMessage(e, 'Не удалось отправить ответ');
          console.error('[E31]', message); // G-3c: локальный лог ошибки
          setRsvpError(message);
        } finally {
          busyRef.current = false;
        }
      })();
    },
    [port, res.data],
  );

  return (
    <AnScreen phase={res.phase} skeleton="card" serverMessage={res.error ?? undefined} onRetry={res.retry}>
      {res.phase === 'ready' && event === null ? (
        <AnEmptyState
          title="Событие не найдено"
          description="Возможно, оно было удалено или ссылка устарела."
        />
      ) : null}
      {event !== null ? <EventDetailContent event={event} rsvpError={rsvpError} onRsvp={handleRsvp} /> : null}
    </AnScreen>
  );
}

/* ------------------------------------------------------------------ */
/* Стили: значения исключительно из @anomaliya/tokens                  */
/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: spacing.sp5,
    gap: spacing.sp2,
  },
  cancelledBanner: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: semantic.warning.color,
    borderRadius: radius.lg,
    paddingVertical: spacing.sp2,
    paddingHorizontal: spacing.sp3,
  },
  cancelledBannerText: {
    color: semantic.warning.color,
  },
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sp2,
  },
  kindChip: {
    alignSelf: 'flex-start',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingVertical: spacing.sp1 / 2,
    paddingHorizontal: spacing.sp2,
  },
  card: {
    backgroundColor: bg.raised,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: stroke.hairline,
    gap: spacing.sp2,
    marginTop: spacing.sp1,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sp1,
  },
  moreBubble: {
    minWidth: spacing.sp4,
    minHeight: spacing.sp4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: stroke.hairline,
    backgroundColor: bg.raised,
    paddingHorizontal: spacing.sp1,
  },
  rsvpButtons: {
    flexDirection: 'row',
    gap: spacing.sp2,
  },
  rsvpError: {
    color: semantic.error.color,
  },
});
