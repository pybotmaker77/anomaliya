import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import {
  bg,
  gold,
  layout,
  radius as r,
  semantic,
  spacing,
  stroke,
  text,
} from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';
import { AnBox } from '../primitives/AnBox';
import { AnGateBadge } from './AnGateBadge';

/** Аватар-хелпер (03 §1.4.16): 28/36/48/56/88, r.full, опц. золотое кольцо. */
export function AnAvatar({
  uri,
  size = 36,
  ring,
}: {
  uri?: string | null;
  size?: 28 | 36 | 48 | 56 | 88;
  ring?: boolean;
}): React.JSX.Element {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: r.full,
        borderWidth: ring ? 2 : 1,
        borderColor: ring ? gold.base : stroke.hairline,
        backgroundColor: bg.raised2,
        overflow: 'hidden',
      }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <AnText variant="bodySm" color="muted">
            ?
          </AnText>
        </View>
      )}
    </View>
  );
}

export interface AnPostCardProps {
  authorName: string;
  authorAvatarUri?: string | null;
  metaLine: string;
  text?: string;
  imageUri?: string | null;
  likesCount: number;
  commentsCount: number;
  liked?: boolean;
  /** Рекомендовано алгоритмом — overline-метка (КП-02). */
  recommended?: boolean;
  /** post_locked(p): контент залочен → GateBadge поверх (G-4). */
  locked?: boolean;
  featureKey?: string;
  onPressAuthor?: () => void;
  onPress?: () => void;
  onPressLike?: () => void;
  onPressComments?: () => void;
  onPressUnlock?: () => void;
}

/**
 * Card.Post (03 §1.4.1): контейнер bg.raised, r.md, hairline, padding 16; шапка тапается
 * целиком → E70 (ФТ-12); медиа на всю ширину, max-height 360; текст климп 4 строки;
 * футер реакции/комментарии. Состояние locked — плашка GateBadge поверх контента
 * (в ленте — blurFeed-вариант без BlurView, АРХ-22).
 */
export function AnPostCard(props: AnPostCardProps): React.JSX.Element {
  const {
    authorName,
    authorAvatarUri,
    metaLine,
    text,
    imageUri,
    likesCount,
    commentsCount,
    liked,
    recommended,
    locked,
    onPressAuthor,
    onPress,
    onPressLike,
    onPressComments,
    onPressUnlock,
  } = props;

  return (
    <AnBox level={0} padding={spacing.sp4}>
      {recommended ? (
        <AnText variant="overline" color="secondary" style={{ marginBottom: spacing.sp2 }}>
          РЕКОМЕНДОВАНО
        </AnText>
      ) : null}

      <Pressable onPress={onPressAuthor} accessibilityRole="button" style={styles.header}>
        <AnAvatar uri={authorAvatarUri} size={36} />
        <View style={{ flex: 1 }}>
          <AnText variant="h4">{authorName}</AnText>
          <AnText variant="caption" color="muted">
            {metaLine}
          </AnText>
        </View>
        <AnText variant="h4" color="muted">
          ⋯
        </AnText>
      </Pressable>

      <Pressable onPress={locked ? onPressUnlock : onPress} accessibilityRole="button">
        {imageUri && !locked ? (
          <Image
            source={{ uri: imageUri }}
            style={{ width: '100%', maxHeight: 360, borderRadius: r.sm, marginTop: spacing.sp3 }}
            resizeMode="cover"
          />
        ) : null}
        {text ? (
          <AnText variant="body" numberOfLines={locked ? 1 : 4} style={{ marginTop: spacing.sp3 }}>
            {locked ? 'Контент доступен подписчикам' : text}
          </AnText>
        ) : null}
      </Pressable>

      {locked ? (
        <View style={{ marginTop: spacing.sp3 }}>
          <AnGateBadge variant="blurFeed" onPressCta={onPressUnlock} />
        </View>
      ) : (
        <View style={styles.footer}>
          <Pressable
            onPress={onPressLike}
            accessibilityRole="button"
            hitSlop={8}
            style={styles.action}
          >
            <AnText variant="caption" color="muted" style={liked ? { color: gold.base } : undefined}>
              {liked ? '♥' : '♡'} {likesCount}
            </AnText>
          </Pressable>
          <Pressable onPress={onPressComments} accessibilityRole="button" hitSlop={8} style={styles.action}>
            <AnText variant="caption" color="muted">
              💬 {commentsCount}
            </AnText>
          </Pressable>
        </View>
      )}
    </AnBox>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sp3 },
  footer: { flexDirection: 'row', gap: spacing.sp5, marginTop: spacing.sp3 },
  action: { minWidth: layout.minTouch / 2 },
});

export type CardStatusTone = 'neutral' | 'info' | 'gold' | 'success' | 'error';

/** Чип статуса (Chip.Status по карте статусов 03 §1.1) — цвета только из токенов. */
export function AnStatusChip({ label, tone }: { label: string; tone: CardStatusTone }): React.JSX.Element {
  const map: Record<CardStatusTone, { color: string; surface: string; border: string }> = {
    neutral: { color: text.secondary, surface: 'transparent', border: stroke.strong },
    info: { color: semantic.info.color, surface: semantic.info.surface, border: semantic.info.surface },
    gold: { color: gold.base, surface: gold.fill12, border: gold.line30 },
    success: {
      color: semantic.success.color,
      surface: semantic.success.surface,
      border: semantic.success.surface,
    },
    error: {
      color: semantic.error.color,
      surface: semantic.error.surface,
      border: semantic.error.surface,
    },
  };
  const s = map[tone];
  return (
    <View
      style={{
        height: 24,
        paddingHorizontal: spacing.sp2,
        borderRadius: r.xs,
        borderWidth: 1,
        borderColor: s.border,
        backgroundColor: s.surface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AnText variant="overline" style={{ color: s.color }}>
        {label}
      </AnText>
    </View>
  );
}
