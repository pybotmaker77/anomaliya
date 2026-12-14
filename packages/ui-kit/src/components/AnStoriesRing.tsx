import React from 'react';
import { Image, Pressable, View } from 'react-native';

import { bg, gold, radius as r, spacing, stroke } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';

export interface StoryItem {
  id: string;
  avatarUri?: string | null;
  seen?: boolean;
  /** Своя история — пунктирное кольцо «+». */
  mine?: boolean;
}

export interface AnStoriesRingProps {
  stories: StoryItem[];
  onPressStory?: (id: string) => void;
  onPressAdd?: () => void;
}

/**
 * StoriesRing (03 §1.4.9): внешний диаметр 68, аватар 60, кольцо 3px — не просмотрено
 * золото (на R0 плоское gold.base: градиентное кольцо через SVG отложено до D1-09),
 * просмотрено — rgba(255,255,255,0.2); своя — пунктирное кольцо text.muted.
 */
export function AnStoriesRing({ stories, onPressStory, onPressAdd }: AnStoriesRingProps): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sp3, paddingHorizontal: spacing.sp4 }}>
      {stories.map((s) => (
        <Pressable key={s.id} accessibilityRole="button" onPress={() => onPressStory?.(s.id)}>
          <View
            style={{
              width: 68,
              height: 68,
              borderRadius: r.full,
              borderWidth: 3,
              borderStyle: s.mine ? 'dashed' : 'solid',
              borderColor: s.mine ? stroke.strong : s.seen ? stroke.ringSeen : gold.base,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: bg.base,
            }}
          >
            <View style={{ width: 60, height: 60, borderRadius: r.full, overflow: 'hidden', backgroundColor: bg.raised2 }}>
              {s.avatarUri ? (
                <Image source={{ uri: s.avatarUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              ) : null}
              {s.mine ? (
                <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
                  <AnText variant="h4" color="muted">
                    +
                  </AnText>
                </View>
              ) : null}
            </View>
          </View>
        </Pressable>
      ))}
      {onPressAdd ? (
        <Pressable accessibilityRole="button" onPress={onPressAdd}>
          <View
            style={{
              width: 68,
              height: 68,
              borderRadius: r.full,
              borderWidth: 3,
              borderStyle: 'dashed',
              borderColor: stroke.strong,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AnText variant="h3" color="muted">
              +
            </AnText>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}
