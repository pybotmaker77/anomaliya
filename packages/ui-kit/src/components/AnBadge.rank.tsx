import React from 'react';
import { View } from 'react-native';

import { rank as rankColors, radius as r, spacing } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';

export interface AnBadgeRankProps {
  /** Место 1..N; >3 — нейтральный номер (rank.n). */
  place: number;
  /** Версия «медаль» 40×40 для топ-3 лидерборда E50. */
  medal?: boolean;
}

/** Badge.Rank (03 §1.4.7): капсула 28×20 r.full, фон места с прозрачностью, номер цветом места. */
export function AnBadgeRank({ place, medal }: AnBadgeRankProps): React.JSX.Element {
  const color = place === 1 ? rankColors.one : place === 2 ? rankColors.two : place === 3 ? rankColors.three : rankColors.n;
  const surface =
    place === 1
      ? rankColors.oneSurface
      : place === 2
        ? rankColors.twoSurface
        : place === 3
          ? rankColors.threeSurface
          : 'transparent';
  const isTop3 = place >= 1 && place <= 3;
  if (medal && isTop3) {
    return (
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: r.full,
          borderWidth: 2,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <AnText variant="h4" bold style={{ color }}>
          {place}
        </AnText>
      </View>
    );
  }
  return (
    <View
      style={{
        minWidth: 28,
        height: 20,
        paddingHorizontal: spacing.sp2,
        borderRadius: r.full,
        backgroundColor: surface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AnText variant="caption" bold style={{ color: isTop3 ? color : rankColors.n }}>
        {place}
      </AnText>
    </View>
  );
}
