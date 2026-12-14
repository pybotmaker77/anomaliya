import React from 'react';
import { Pressable, View } from 'react-native';

import { bg, radius as r, spacing, stroke } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';
import { AnAvatar } from './AnCard.post';

export interface AnTeammateProps {
  name: string;
  contribution?: string;
  avatarUri?: string | null;
  /** Капитан — золотое кольцо 2px. */
  captain?: boolean;
  onPress?: () => void;
}

/** Card.Teammate (03 §1.4.4): аватар 56 с кольцом у капитана, имя климп 1, вклад Caption. */
export function AnTeammate(p: AnTeammateProps): React.JSX.Element {
  return (
    <Pressable accessibilityRole="button" onPress={p.onPress}>
      <View
        style={{
          backgroundColor: bg.raised,
          borderRadius: r.md,
          padding: spacing.sp2,
          alignItems: 'center',
          borderWidth: 1,
          borderColor: stroke.hairline,
        }}
      >
        <AnAvatar uri={p.avatarUri} size={56} ring={p.captain} />
        <AnText variant="bodySm" numberOfLines={1} style={{ marginTop: spacing.sp2 }}>
          {p.name}
        </AnText>
        <AnText variant="caption" color="muted" numberOfLines={1}>
          {p.contribution ?? ''}
        </AnText>
      </View>
    </Pressable>
  );
}

export interface AnTeammateSlotProps {
  onPressInvite?: () => void;
}

/** Слот пуст → пунктурная рамка «+», тап → приглашение в десятку (E52). */
export function AnTeammateSlot({ onPressInvite }: AnTeammateSlotProps): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPressInvite}
      style={{
        minHeight: 96,
        borderRadius: r.md,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: stroke.strong,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AnText variant="h3" color="muted">
        +
      </AnText>
    </Pressable>
  );
}
