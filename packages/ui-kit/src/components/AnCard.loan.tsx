import React from 'react';
import { View } from 'react-native';

import { gold, spacing } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';
import { AnBox } from '../primitives/AnBox';
import { AnGateBadge } from './AnGateBadge';
import { AnStatusChip, type CardStatusTone } from './AnCard.post';
import { formatMoney } from './AnCard.project';

export interface AnLoanCardProps {
  title: string;
  /** Обязательная четвёрка (03 §1.4.3): сумма, срок, ставка %, обеспечение. */
  amountRub: number;
  termMonths: number;
  ratePercent: number;
  collateral: string;
  statusLabel: string;
  statusTone: CardStatusTone;
  locked?: boolean;
  onPress?: () => void;
  onPressUnlock?: () => void;
}

/**
 * Card.Loan (03 §1.4.3) — карточка короткого контракта: как Card.Project, но вместо
 * показателей обязательная четвёрка; чип статуса займа по карте статусов ФТ-46
 * всегда в правом верхнем углу (сканируемость списка).
 */
export function AnLoanCard(p: AnLoanCardProps): React.JSX.Element {
  return (
    <AnBox level={p.locked ? 0 : 1} padding={spacing.sp5} style={{ minHeight: 180 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sp3 }}>
        <View style={{ flex: 1 }}>
          <AnText variant="h3">{p.title}</AnText>
        </View>
        {/* Правый верх — статус всегда на месте. */}
        <AnStatusChip label={p.statusLabel} tone={p.statusTone} />
      </View>

      <AnText variant="money" color="primary" style={{ marginTop: spacing.sp3 }}>
        {formatMoney(p.amountRub)}
      </AnText>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.sp4 }}>
        <Cell value={`${p.termMonths} мес.`} label="срок" />
        <Cell value={`${p.ratePercent}%`} label="годовых" accent />
        <Cell value={p.collateral} label="обеспечение" wide />
      </View>

      {p.locked ? (
        <View style={{ marginTop: spacing.sp3 }}>
          <AnGateBadge variant="inline" onPress={p.onPressUnlock} />
        </View>
      ) : null}
    </AnBox>
  );
}

function Cell({
  value,
  label,
  accent,
  wide,
}: {
  value: string;
  label: string;
  accent?: boolean;
  wide?: boolean;
}): React.JSX.Element {
  return (
    <View style={{ width: wide ? '100%' : '50%', marginBottom: spacing.sp3 }}>
      <AnText variant="bodySm" color="primary" style={accent ? { color: gold.base } : undefined}>
        {value}
      </AnText>
      <AnText variant="caption" color="muted">
        {label}
      </AnText>
    </View>
  );
}
