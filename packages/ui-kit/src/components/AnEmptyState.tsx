import React from 'react';
import { View } from 'react-native';

import { bg, gold, radius as r, spacing } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';
import { AnButton } from '../primitives/AnButton';

export interface AnEmptyStateProps {
  /** Монолинейный знак (эмодзи-заглушка до иконочного сета дизайнера). */
  glyph?: string;
  title?: string;
  caption?: string;
  actionLabel?: string;
  onAction?: () => void;
}

/**
 * EmptyState (03 §1.4.15) — один компонент на все списки (поиск, подписки,
 * сертификаты, чаты): знак 64 в круге, H3 «Здесь пока пусто», Body-sm пояснение,
 * опциональная вторичная кнопка. Состояние G-3d.
 */
export function AnEmptyState(p: AnEmptyStateProps): React.JSX.Element {
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.sp7, paddingHorizontal: spacing.sp5, gap: spacing.sp3 }}>
      <View
        style={{
          width: 96,
          height: 96,
          borderRadius: r.full,
          backgroundColor: bg.skeletonCard,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <AnText variant="h1" style={{ color: gold.base }}>
          {p.glyph ?? '◇'}
        </AnText>
      </View>
      <AnText variant="h3">{p.title ?? 'Здесь пока пусто'}</AnText>
      {p.caption ? (
        <AnText variant="bodySm" color="secondary" style={{ textAlign: 'center' }}>
          {p.caption}
        </AnText>
      ) : null}
      {p.actionLabel && p.onAction ? (
        <AnButton variant="secondary" label={p.actionLabel} onPress={p.onAction} />
      ) : null}
    </View>
  );
}
