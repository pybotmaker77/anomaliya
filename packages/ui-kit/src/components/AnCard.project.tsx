import React from 'react';
import { View } from 'react-native';

import { challenge, gold, radius as r, spacing } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';
import { AnBox } from '../primitives/AnBox';
import { AnGateBadge } from './AnGateBadge';
import { AnStatusChip, type CardStatusTone } from './AnCard.post';

/** Форматтер денег ru-RU + tabular (03 §1.4.16 Money formatter). */
/** Сумма «12 345 ₽» без Intl: Hermes-сборки RN не гарантируют ICU (как даты в ext/subscriptions). */
export function formatMoney(valueRub: number): string {
  const rounded = Math.round(valueRub);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return `${sign}${grouped} \u20BD`;
}

export interface MetricCell {
  value: string;
  label: string;
}

export interface AnProjectCardProps {
  genreOverline: string;
  title: string;
  /** Объём финансирования — токен Money (Playfair, табличные цифры). */
  raiseAmountRub: number;
  metrics: MetricCell[];
  statusLabel: string;
  statusTone: CardStatusTone;
  /** Прогресс сбора 0..1. */
  progress?: number;
  /** Сбор закрыт: glow убран, рамка hairline (03 §1.4.2 состояния). */
  closed?: boolean;
  locked?: boolean;
  onPress?: () => void;
  onPressUnlock?: () => void;
}

/**
 * Card.Project (03 §1.4.2) — витринная карточка проекта уровня 1 (gold-рамка + glow).
 * Внутри: overline-жанр, H3 название, Money-сумма, сетка мини-показателей,
 * футер с чипом статуса и прогрессом сбора (высота 6, r.full). min-height 180, padding 20.
 */
export function AnProjectCard(p: AnProjectCardProps): React.JSX.Element {
  const level = p.closed || p.locked ? 0 : 1;
  return (
    <AnBox level={level} goldBorder={p.closed} padding={spacing.sp5} style={{ minHeight: 180 }}>
      <AnText variant="overline" color="secondary">
        {p.genreOverline}
      </AnText>
      <AnText variant="h3" style={{ marginTop: spacing.sp2 }}>
        {p.title}
      </AnText>
      <AnText variant="money" style={{ marginTop: spacing.sp3 }} color="primary">
        {formatMoney(p.raiseAmountRub)}
      </AnText>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.sp4 }}>
        {p.metrics.slice(0, 4).map((m) => (
          <View key={m.label} style={{ width: '50%', marginBottom: spacing.sp3 }}>
            <AnText variant="h3" color="primary">
              {m.value}
            </AnText>
            <AnText variant="caption" color="muted">
              {m.label}
            </AnText>
          </View>
        ))}
      </View>

      {p.locked ? (
        <AnGateBadge variant="inline" onPress={p.onPressUnlock} />
      ) : (
        <>
          <ProgressBarThin value={p.progress ?? 0} />
          <View style={{ marginTop: spacing.sp3 }}>
            <AnStatusChip label={p.statusLabel} tone={p.statusTone} />
          </View>
        </>
      )}
    </AnBox>
  );
}

/** Тонкий прогресс сбора (трек challenge.track, заполнение золото). */
export function ProgressBarThin({ value }: { value: number }): React.JSX.Element {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <View
      style={{
        height: 6,
        borderRadius: r.full,
        backgroundColor: challenge.track,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${clamped * 100}%`,
          height: '100%',
          borderRadius: r.full,
          backgroundColor: gold.base,
        }}
      />
    </View>
  );
}
