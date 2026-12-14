import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { bg, gold, radius as r, spacing } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';

export type GateBadgeVariant = 'inline' | 'banner' | 'lockCard' | 'blurFeed' | 'empty';

export interface AnGateBadgeProps {
  /** Вариант плашки E73. blurFeed — бесблюровый фолбэк (АРХ-22: BlurView в списке запрещён). */
  variant?: GateBadgeVariant;
  featureKey?: string;
  title?: string;
  caption?: string;
  ctaLabel?: string;
  onPressCta?: () => void;
  /** Тап по плашке → E71?feature=<key> (G-4). */
  onPress?: () => void;
}

const LOCK = '🔒';

/**
 * AnGateBadge «🔒 Только для подписчиков» — единая точка гейтинга всех 14 точек
 * (ФТ-79, Р-07, АРХ-07/22). Рендерится только когда useEntitlement(feature_key) вернул
 * hasAccess=false; состояние реактивно к v_user_access + app_settings.demo_premium_mode.
 */
export function AnGateBadge({
  variant = 'inline',
  title = 'Только для подписчиков',
  caption,
  ctaLabel = 'Оформить подписку',
  onPressCta,
  onPress,
}: AnGateBadgeProps): React.JSX.Element | null {
  if (variant === 'inline') {
    return (
      <Pressable accessibilityRole="button" onPress={onPress}>
        <View style={pill}>
          <AnText variant="overline" style={{ color: gold.base }}>
            {LOCK} {title.toUpperCase()}
          </AnText>
        </View>
      </Pressable>
    );
  }

  if (variant === 'banner') {
    return (
      <Pressable accessibilityRole="button" onPress={onPress}>
        <View style={[fullBox, { padding: spacing.sp4 }]}>
          <AnText variant="h4" bold style={{ color: gold.base }}>
            {LOCK} {title}
          </AnText>
          {caption ? (
            <AnText variant="bodySm" color="secondary" style={{ marginTop: spacing.sp1 }}>
              {caption}
            </AnText>
          ) : null}
        </View>
      </Pressable>
    );
  }

  // lockCard / blurFeed / empty — полноэкранный или карточный оверлей с CTA.
  const isBlurFeed = variant === 'blurFeed';
  const overlay: ViewStyle = isBlurFeed
    ? // Бесблюровый фолбэк: плотная подложка вместо BlurView (запрет ESLint внутри FlashList).
      { backgroundColor: bg.raised2 }
    : { backgroundColor: 'transparent' };

  return (
    <View style={[styles.wrap, overlay]}>
      <View style={styles.center}>
        <AnText variant="h1" style={{ color: gold.base }}>
          {LOCK}
        </AnText>
        <AnText variant="h4" bold style={{ color: gold.base, marginTop: spacing.sp2 }}>
          {variant === 'empty' ? 'Здесь пока пусто' : title}
        </AnText>
        <AnText variant="bodySm" color="secondary" style={{ marginTop: spacing.sp1, textAlign: 'center' }}>
          {caption ?? 'Откройте подписку, чтобы получить доступ к этому разделу'}
        </AnText>
        {onPressCta ? (
          <Pressable accessibilityRole="button" onPress={onPressCta} style={styles.cta}>
            <AnText variant="bodySm" bold style={{ color: gold.base }}>
              {ctaLabel}
            </AnText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const pill: ViewStyle = {
  height: 36,
  borderRadius: r.full,
  paddingHorizontal: spacing.sp3,
  backgroundColor: gold.fill12,
  borderWidth: 1,
  borderColor: gold.line30,
  alignItems: 'center',
  justifyContent: 'center',
};

const fullBox: ViewStyle = {
  borderRadius: r.md,
  backgroundColor: gold.fill12,
  borderWidth: 1,
  borderColor: gold.line30,
};

const styles = StyleSheet.create({
  wrap: {
    minHeight: 180,
    borderRadius: r.lg,
    borderWidth: 1,
    borderColor: gold.line30,
    backgroundColor: bg.raised,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sp5,
  },
  center: { alignItems: 'center' },
  cta: {
    marginTop: spacing.sp4,
    height: 44,
    minWidth: 200,
    borderRadius: r.sm,
    borderWidth: 1,
    borderColor: gold.line30,
    backgroundColor: gold.fill12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// violet импортирован для семантической связности модуля гейтинга (челлендж-точки);
// при отсутствии использования tree-shake уберёт его.
void violet;
void stroke;
