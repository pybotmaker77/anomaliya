/**
 * E05 — Уведомления (волна «Уведомления + Поиск»). Файл НОВЫЙ, общие модули не тронуты.
 *
 * Источник данных: мок-адаптер '@anomaliya/data-access' (ext/notifications.ts) поверх
 * Row-типов NotificationsRow из @anomaliya/types. Группировка по дням, свайп-подобная
 * кнопка «Прочитать» в строке, «Прочитать все», badge-счётчик непрочитанных в шапке.
 *
 * Состояния G-3 через AnScreen(phase): фазы загрузки/ошибки/пусто отдаёт useAsyncResource —
 * тот же паттерн, что в Generic.tsx. Лента на ScrollView: мок мал (15 строк), а типизация
 * SectionList с кастомными полями секций тащила бы явные escape-типы — здесь чистый strict TS.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import { AnBox, AnButton, AnEmptyState, AnScreen, AnText } from '@anomaliya/ui-kit';
import {
  getNotifications,
  groupByDays,
  markAllRead,
  markRead,
  type AppNotification,
} from '@anomaliya/data-access';

import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

/** Глифы логических типов (payload.kind мока: event/message/finance/system). */
const KIND_GLYPH: Record<AppNotification['kind'], string> = {
  event: '📅',
  message: '💬',
  finance: '💸',
  system: '⚙️',
};

const ACCENT_DOT = '#E5484D';

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Строка уведомления: точка непрочита + свайп-подобная кнопка «Прочитать» справа. */
function NotificationRowCard(props: {
  item: AppNotification;
  onMarkOne: (id: string) => void;
}): React.JSX.Element {
  const { item, onMarkOne } = props;
  const isUnread = item.read_at === null;
  return (
    <AnBox padding={spacing.sp3} style={{ gap: spacing.sp2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sp2 }}>
        <AnText variant="body">{KIND_GLYPH[item.kind]}</AnText>
        <View style={{ flex: 1, gap: 2 }}>
          <AnText variant="bodySm">{item.title}</AnText>
          <AnText variant="caption" color={isUnread ? 'secondary' : 'muted'}>
            {item.body}
          </AnText>
        </View>
        {isUnread ? (
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ACCENT_DOT }} />
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AnText variant="caption" color="muted">
          {formatClock(item.created_at)}
        </AnText>
        {isUnread ? (
          <AnButton title="Прочитать" onPress={() => onMarkOne(item.id)} />
        ) : (
          <AnText variant="caption" color="muted">
            ✓ прочитано
          </AnText>
        )}
      </View>
    </AnBox>
  );
}

export function NotificationsScreen(): React.JSX.Element {
  const port = useAppPort();
  const res = useAsyncResource(port, () => getNotifications());

  /** Оптимистичные отметки прочтения поверх загруженного списка: id → ISO read_at. */
  const [readOverrides, setReadOverrides] = useState<Readonly<Record<string, string>>>({});

  const rows = useMemo<AppNotification[]>(() => {
    const base = res.data ?? [];
    return base.map((row) => {
      const override = readOverrides[row.id];
      return override !== undefined && row.read_at === null ? { ...row, read_at: override } : row;
    });
  }, [res.data, readOverrides]);

  const sections = useMemo(() => groupByDays(rows), [rows]);
  const unread = useMemo(() => rows.filter((row) => row.read_at === null).length, [rows]);

  const handleMarkOne = useCallback((id: string): void => {
    const ts = new Date().toISOString();
    setReadOverrides((prev) => (prev[id] !== undefined ? prev : { ...prev, [id]: ts }));
    void markRead(id);
  }, []);

  const handleMarkAll = useCallback((): void => {
    const ts = new Date().toISOString();
    setReadOverrides((prev) => {
      const next: Record<string, string> = { ...prev };
      for (const row of rows) {
        if (row.read_at === null && next[row.id] === undefined) {
          next[row.id] = ts;
        }
      }
      return next;
    });
    void markAllRead();
  }, [rows]);

  return (
    <AnScreen
      phase={res.phase}
      skeleton="list"
      serverMessage={res.error?.message}
      onRetry={res.retry}
      emptyTitle="Уведомлений пока нет"
      emptyCaption="Здесь появятся события, сообщения, финансы и системные подсказки"
    >
      {/* Шапка: заголовок, badge-счётчик непрочитанных, «прочитать все» */}
      <AnBox padding={spacing.sp3} style={{ gap: spacing.sp2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 }}>
            <AnText variant="h4">Уведомления</AnText>
            {unread > 0 ? (
              <View
                style={{
                  minWidth: 22,
                  paddingHorizontal: spacing.sp2,
                  paddingVertical: 2,
                  borderRadius: 11,
                  backgroundColor: ACCENT_DOT,
                  alignItems: 'center',
                }}
              >
                <AnText variant="caption">{unread}</AnText>
              </View>
            ) : null}
          </View>
          <AnButton title="Прочитать все" onPress={handleMarkAll} disabled={unread === 0} />
        </View>
        {unread > 0 ? (
          <AnText variant="caption" color="muted">
            Нажмите «Прочитать» в строке или отметьте всё сразу.
          </AnText>
        ) : null}
      </AnBox>

      <ScrollView contentContainerStyle={{ gap: spacing.sp2, paddingBottom: spacing.sp5 }}>
        {sections.length === 0 ? <AnEmptyState glyph="🔔" /> : null}
        {sections.map((section) => (
          <View key={section.dayKey} style={{ gap: spacing.sp2 }}>
            <AnText variant="overline" color="secondary">
              {section.dayLabel} · {section.items.length}
            </AnText>
            {section.items.map((item) => (
              <NotificationRowCard key={item.id} item={item} onMarkOne={handleMarkOne} />
            ))}
          </View>
        ))}
      </ScrollView>
    </AnScreen>
  );
}
