import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import LinearGradient from 'expo-linear-gradient';

import { challenge, gradients, radius as r, semantic, spacing } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';

export interface AnProgressBarChallengeProps {
  current: number;
  total: number;
  /** Завершён: золото → success-тон (03 §1.4.6). */
  completed?: boolean;
  /** Анимация заполнения 600 мс ease-out (reanimated в боёвом коде; здесь RN Animated). */
  animated?: boolean;
}

/**
 * ProgressBar.Challenge (03 §1.4.6): трек высота 10 r.full challenge.track;
 * заполнение grad.challenge + блик gold.bright; справа «7/10» (H4 tabular).
 */
export function AnProgressBarChallenge({
  current,
  total,
  completed,
  animated = true,
}: AnProgressBarChallengeProps): React.JSX.Element {
  const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : 0;
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animated) {
      anim.setValue(ratio);
      return;
    }
    Animated.timing(anim, {
      toValue: ratio,
      duration: 600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // ширина не поддерживается native driver
    }).start();
  }, [ratio, animated, anim]);

  const width = anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp3 }}>
      <View
        style={{
          flex: 1,
          height: 10,
          borderRadius: r.full,
          backgroundColor: challenge.track,
          overflow: 'hidden',
        }}
      >
        <Animated.View style={{ width, height: '100%' }}>
          <LinearGradient
            colors={completed ? [challenge.fillTo, semantic.success.color] : [...gradients.challenge]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ flex: 1 }}
          />
          {/* блик сверху */}
          <View
            style={{
              position: 'absolute',
              top: 1,
              left: 2,
              right: 2,
              height: 3,
              borderRadius: r.full,
              backgroundColor: challenge.fillTo,
              opacity: 0.5,
            }}
          />
        </Animated.View>
      </View>
      <AnText variant="h4" color="primary">
        {current}/{total}
      </AnText>
    </View>
  );
}
