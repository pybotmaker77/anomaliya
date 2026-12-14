import React from 'react';
import { View, type ViewStyle } from 'react-native';

import { bg, radius as r, spacing, stroke } from '@anomaliya/tokens';

export type SkeletonVariant = 'row' | 'card' | 'list' | 'avatar' | 'line';

export interface AnSkeletonProps {
  variant?: SkeletonVariant;
  /** Количество полос для card/list (G-3a: skeleton повторяет геометрию контента). */
  count?: number;
  width?: number | `${number}%`;
  height?: number;
}

/**
 * Skeleton-примитив: три формы на всё приложение (03 §4.1 «экономия на скелетонах»).
 * Полосы rgba(255,255,255,0.05) — тонкая пульсация без reanimated на R0.
 */
export function AnSkeleton({
  variant = 'card',
  count,
  width,
  height,
}: AnSkeletonProps): React.JSX.Element {
  const bar: ViewStyle = {
    backgroundColor: stroke.skeleton,
    borderRadius: r.xs,
  };
  switch (variant) {
    case 'avatar':
      return <View style={[bar, { width: height ?? 36, height: height ?? 36, borderRadius: r.full }]} />;
    case 'line':
      return <View style={[bar, { height: height ?? 14, width: width ?? '100%', marginBottom: 8 }]} />;
    case 'row':
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
          <View style={[bar, { width: 28, height: 28, borderRadius: r.full }]} />
          <View style={{ flex: 1 }}>
            <View style={[bar, { height: 14, width: '60%', marginBottom: 6 }]} />
            <View style={[bar, { height: 10, width: '35%' }]} />
          </View>
        </View>
      );
    case 'list':
      return (
        <View style={{ gap: 4 }}>
          {Array.from({ length: count ?? 5 }).map((_, i) => (
            <AnSkeleton key={i} variant="row" />
          ))}
        </View>
      );
    case 'card':
    default:
      return (
        <View
          style={{
            borderRadius: r.md,
            padding: 16,
            borderWidth: 1,
            borderColor: stroke.hairline,
            backgroundColor: bg.skeletonCard,
            gap: 10,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[bar, { width: 36, height: 36, borderRadius: r.full }]} />
            <View style={{ flex: 1 }}>
              <View style={[bar, { height: 12, width: '45%', marginBottom: 6 }]} />
              <View style={[bar, { height: 10, width: '25%' }]} />
            </View>
          </View>
          {Array.from({ length: count ?? 3 }).map((_, i) => (
            <View key={i} style={[bar, { height: 12, width: `${90 - i * 18}%` }]} />
          ))}
        </View>
      );
  }
}
