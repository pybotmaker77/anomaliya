import React from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { bg, gold, radius as r, spacing, stroke } from '@anomaliya/tokens';
import { AnAvatar, AnText, type StoryItem } from '@anomaliya/ui-kit';

export interface StoriesTrayProps {
  /** Истории ленты (канон ui-kit `StoryItem`: id + флаг просмотра `seen`). */
  stories: readonly StoryItem[];
  /** Тап по истории: родитель открывает просмотрщик (на R0 — заглушка, ЗМ-05). */
  onPressStory: (id: string) => void;
  /** Тап по первому элементу «+ Ваша история». */
  onAddStory: () => void;
}

/** Диаметр аватара в трее (внешний контур кольца): 56 = слот AnAvatar 48 + кольцо 2×3. */
const AVATAR = 48;
const RING_GAP = 3;
const RING_W = 3;
const SLOT = AVATAR + (RING_GAP + RING_W) * 2;

/**
 * StoriesTray — горизонтальная лента историй для E10.
 *
 * Почему своё кольцо, а не `AnStoriesRing`: у того контракт — статичная строка
 * аватаров по `stories: StoryItem[]` без колбэков (ЗМ-05: плеер вне плана R0), а
 * трею нужны тап по истории и первый элемент «+ Ваша история» (`onAddStory`) —
 * расширяемый интерфейс не влезает в существующий компонент, и менять его нельзя.
 *
 * Визуальный язык — как в `AnPostCard`/`AnAvatar`: кольцо рисуется рамкой View
 * (`borderWidth`, отступ RING_GAP до аватара); непрочитанная история — золотое
 * кольцо (gold.base, как active-состояния карточки), прочитанная — приглушённая
 * hairline-рамка (stroke.hairline), неавторизованная палитра не используется.
 * RN-safe: без alert, горизонтальный FlatList со скрытым скроллбаром.
 */
export function StoriesTray({ stories, onPressStory, onAddStory }: StoriesTrayProps): React.JSX.Element {
  // readonly-массив → копия для FlatList (его data типизирована mutable-массивом).
  const data = React.useMemo(() => Array.from(stories), [stories]);

  const renderItem = ({ item }: { item: StoryItem }): React.JSX.Element => (
    <Pressable
      onPress={() => onPressStory(item.id)}
      accessibilityRole="button"
      accessibilityLabel="История"
      style={({ pressed }) => [styles.slot, pressed ? styles.pressed : null]}
    >
      <View
        style={[
          styles.ring,
          item.seen ? styles.ringSeen : styles.ringUnseen,
        ]}
      >
        <AnAvatar size={AVATAR} />
      </View>
    </Pressable>
  );

  return (
    <FlatList
      horizontal
      data={data}
      keyExtractor={(item) => item.id}
      showsHorizontalScrollIndicator={false}
      ItemSeparatorComponent={() => <View style={styles.gap} />}
      ListHeaderComponent={
        <Pressable
          onPress={onAddStory}
          accessibilityRole="button"
          accessibilityLabel="Добавить историю"
          style={({ pressed }) => [styles.slot, pressed ? styles.pressed : null]}
        >
          <View style={[styles.ring, styles.ringAdd]}>
            <View style={styles.addInner}>
              <AnText variant="h4" color="secondary">
                +
              </AnText>
            </View>
          </View>
          <AnText variant="caption" color="muted" numberOfLines={1} style={styles.addCaption}>
            Ваша история
          </AnText>
        </Pressable>
      }
      renderItem={renderItem}
    />
  );
}

const styles = StyleSheet.create({
  slot: { alignItems: 'center' },
  pressed: { opacity: 0.7 },
  gap: { width: spacing.sp3 },
  ring: {
    width: SLOT,
    height: SLOT,
    borderRadius: r.full,
    borderWidth: RING_W,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: bg.raised2,
  },
  ringUnseen: { borderColor: gold.base },
  ringSeen: { borderColor: stroke.hairline },
  ringAdd: { borderColor: stroke.strong },
  addInner: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: r.full,
    backgroundColor: bg.raised2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCaption: { marginTop: spacing.sp2, maxWidth: SLOT },
});
