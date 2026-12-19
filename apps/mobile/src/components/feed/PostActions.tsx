import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { gold, layout, spacing } from '@anomaliya/tokens';
import { AnText } from '@anomaliya/ui-kit';

/**
 * PostActions — панель действий поста для интерактивной ленты E10.
 *
 * Визуальный язык унаследован от футера `AnPostCard` (03 §1.4.1): ряд caption-кнопок
 * с gap sp5, hitSlop 8; активная «лайк» подсвечивается золотом (gold.base), как ♥
 * в карточке. Компонент презентационный: состояние likesCount/likedByMe приходит
 * снаружи (BlogPost.likes_count / liked_by_me), мутации — через порт на экране.
 *
 * РЕШЕНИЕ ПО ШЕРИНГУ (зафиксировано): `Share.share` из react-native ЗДЕСЬ НЕ
 * вызывается. Причины: (1) компонент обязан оставаться чистым и тестируемым без
 * нативных side-effects; (2) контент шаринга (URL поста, текст, utm-разметка)
 * знает только экран/роутер; (3) результат Share.share (успех/отмена) обрабатывает
 * вызывающая сторона. Компонент лишь сообщает о нажатии через `onShare`; там
 * родитель вызывает `Share.share({ message })` сам.
 */
export interface PostActionsProps {
  /** Текущий пользователь лайкнул пост (канон BlogPost.liked_by_me). */
  likedByMe: boolean;
  /** Счётчик лайков (BlogPost.likes_count). */
  likesCount: number;
  /** Тап по сердцу: родитель шлёт port.toggleLike(postId, next). */
  onToggleLike: () => void;
  /** Тап «Поделиться»: родитель вызывает Share.share (см. JSDoc компонента). */
  onShare: () => void;
  /** Тап «Пожаловаться»: родитель открывает ReportSheet. */
  onReport: () => void;
}

export function PostActions({
  likedByMe,
  likesCount,
  onToggleLike,
  onShare,
  onReport,
}: PostActionsProps): React.JSX.Element {
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onToggleLike}
        accessibilityRole="button"
        accessibilityLabel={likedByMe ? 'Убрать лайк' : 'Лайкнуть'}
        accessibilityState={{ selected: likedByMe }}
        hitSlop={8}
        style={styles.action}
      >
        <AnText variant="caption" color="muted" style={likedByMe ? styles.likeActive : undefined}>
          {likedByMe ? '♥' : '♡'} {likesCount}
        </AnText>
      </Pressable>

      <Pressable
        onPress={onShare}
        accessibilityRole="button"
        accessibilityLabel="Поделиться"
        hitSlop={8}
        style={styles.action}
      >
        <AnText variant="caption" color="muted">
          ↗ Поделиться
        </AnText>
      </Pressable>

      <Pressable
        onPress={onReport}
        accessibilityRole="button"
        accessibilityLabel="Пожаловаться"
        hitSlop={8}
        style={styles.action}
      >
        <AnText variant="caption" color="muted">
          ⚑ Пожаловаться
        </AnText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sp5 },
  // Жёсткая зона касания ≥ половины minTouch — как action в AnPostCard.
  action: { minWidth: layout.minTouch / 2, alignItems: 'flex-start', justifyContent: 'center' },
  likeActive: { color: gold.base },
});
