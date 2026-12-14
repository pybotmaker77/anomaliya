import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type ViewStyle,
} from 'react-native';
import LinearGradient from 'expo-linear-gradient';

import {
  bg,
  glow,
  gradients,
  layout,
  radius as r,
  spacing,
  stroke,
  text as t,
  gold,
} from '@anomaliya/tokens';
import { AnText } from './AnText';

export type AnButtonVariant = 'ctaPremium' | 'secondary' | 'text';

export interface AnButtonProps extends Omit<PressableProps, 'children'> {
  variant?: AnButtonVariant;
  label: string;
  loading?: boolean;
  /** r.sm в тарифах, r.full по контексту (03 §1.4.8). */
  pill?: boolean;
}

/**
 * Button.CTA-Premium (03 §1.4.8): высота 52, градиент gold-stroke вертикально,
 * glow buttonCta; pressed scale 0.98 + яркость −8%; disabled — серый фон без glow;
 * loading — шейм-полоса (здесь индикатор). Вторичная — контур, текстовая — золото.
 */
export function AnButton({
  variant = 'ctaPremium',
  label,
  loading,
  pill,
  disabled,
  style,
  ...rest
}: AnButtonProps): React.JSX.Element {
  const base: ViewStyle = {
    height: 52,
    borderRadius: pill ? r.full : r.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sp5,
    minWidth: layout.minTouch,
  };

  if (variant === 'ctaPremium' && !disabled) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled, busy: !!loading }}
        disabled={disabled || loading}
        style={({ pressed }) => [
          base,
          shadowStyle(),
          pressed && { transform: [{ scale: 0.98 }], opacity: 0.92 },
          typeof style === 'object' && !Array.isArray(style) ? (style as ViewStyle) : undefined,
        ]}
        {...rest}
      >
        <LinearGradient
          colors={[...gradients.goldStroke]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        {loading ? (
          <ActivityIndicator color={t.onGold} />
        ) : (
          <AnText variant="body" bold color="onGold">
            {label}
          </AnText>
        )}
      </Pressable>
    );
  }

  const secondary: ViewStyle =
    variant === 'secondary'
      ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: stroke.strong }
      : { backgroundColor: 'transparent' };
  const disabledStyle: ViewStyle | undefined = disabled
    ? { backgroundColor: bg.disabled, borderColor: 'transparent' }
    : undefined;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      style={({ pressed }) => [base, secondary, disabledStyle, pressed && { opacity: 0.7 }, style]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'text' ? gold.base : t.primary} />
      ) : (
        <AnText
          variant="body"
          bold={variant !== 'text'}
          color={disabled ? 'muted' : 'primary'}
          // золото для текстовой кнопки — через style-переопределение имени токена
          style={variant === 'text' && !disabled ? { color: gold.base } : undefined}
        >
          {label}
        </AnText>
      )}
    </Pressable>
  );
}

function shadowStyle(): ViewStyle {
  const g = glow.buttonCta;
  return {
    shadowColor: g.color,
    shadowRadius: g.radius,
    shadowOffset: { width: 0, height: g.offsetY },
    shadowOpacity: 1,
    elevation: g.elevation,
    backgroundColor: bg.raised,
  };
}
