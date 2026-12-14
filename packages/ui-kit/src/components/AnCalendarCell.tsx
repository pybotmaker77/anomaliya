import React from 'react';
import { Pressable, View } from 'react-native';

import { bg, gold, radius as r, semantic, spacing, violet } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';

export type CalendarEventKind = 'meeting' | 'project' | 'ten';

export interface CalendarCellProps {
  day: number;
  /** Точки событий максимум 3, цвет по типу (03 §1.4.11). */
  eventKinds?: CalendarEventKind[];
  today?: boolean;
  selected?: boolean;
  outsideMonth?: boolean;
  onPress?: (day: number) => void;
}

const KIND_COLOR: Record<CalendarEventKind, string> = {
  meeting: semantic.info.color,
  project: gold.base,
  ten: violet.base,
};

/** CalendarCell (03 §1.4.11): квадрат min 40; сегодня кольцо золото; выбранная — gold.fill12. */
export function AnCalendarCell(p: CalendarCellProps): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => p.onPress?.(p.day)}
      style={{
        aspectRatio: 1,
        minHeight: 40,
        borderRadius: r.sm,
        backgroundColor: p.selected ? gold.fill12 : 'transparent',
        borderWidth: p.today ? 1.5 : 0,
        borderColor: p.today ? gold.base : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
      }}
    >
      <AnText
        variant="body"
        color={p.outsideMonth ? 'muted' : 'primary'}
        style={[{ opacity: p.outsideMonth ? 0.4 : 1 }]}
      >
        {p.day}
      </AnText>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {(p.eventKinds ?? []).slice(0, 3).map((k, i) => (
          <View
            key={i}
            style={{ width: 4, height: 4, borderRadius: r.full, backgroundColor: KIND_COLOR[k] }}
          />
        ))}
      </View>
    </Pressable>
  );
}

export interface CalendarDayRowProps {
  timeLabel: string;
  title: string;
  kind: CalendarEventKind;
  onPress?: () => void;
}

/** Строка дня в режиме «день»: слева время Caption, справа карточка с левой границей 3px. */
export function AnCalendarDayRow(p: CalendarDayRowProps): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={p.onPress}
      style={{ flexDirection: 'row', gap: spacing.sp3, paddingVertical: spacing.sp2 }}
    >
      <AnText variant="caption" color="muted" style={{ width: 48, paddingTop: 2 }}>
        {p.timeLabel}
      </AnText>
      <View
        style={{
          flex: 1,
          borderRadius: r.sm,
          borderLeftWidth: 3,
          borderLeftColor: KIND_COLOR[p.kind],
          backgroundColor: bg.raised,
          padding: spacing.sp3,
        }}
      >
        <AnText variant="bodySm">{p.title}</AnText>
      </View>
    </Pressable>
  );
}
