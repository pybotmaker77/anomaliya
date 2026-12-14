import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';

import { text as textColor, typography, type TypographyRole } from '@anomaliya/tokens';

export interface AnTextProps extends TextProps {
  /** Роль из шкалы типографики (03 §1.2). */
  variant?: TypographyRole;
  /** Переопределение цвета именем токена. */
  color?: keyof typeof textColor | (string & {});
  bold?: boolean;
  style?: TextStyle | TextStyle[];
}

/** Текстовый примитив кита: вся типографика — только ролями шкалы. */
export function AnText({ variant = 'body', color, bold, style, ...rest }: AnTextProps): React.JSX.Element {
  const t = typography[variant];
  const resolved: TextStyle = {
    fontSize: t.fontSize,
    lineHeight: t.lineHeight,
    fontWeight: bold ? '700' : t.fontWeight,
    fontFamily: t.fontFamily,
    letterSpacing: t.letterSpacing,
    textTransform: t.textTransform,
    // tabular-nums для сумм: в RN доступно через fontVariant (Inter поддерживает).
    ...(t.tabular ? { fontVariant: ['tabular-nums'] as TextStyle['fontVariant'] } : null),
    color: resolveColor(color),
  };
  return <Text {...rest} style={[resolved, style]} />;
}

function resolveColor(color?: AnTextProps['color']): string {
  if (!color) return textColor.primary;
  if (color in textColor) return textColor[color as keyof typeof textColor];
  // Разрешаем только именованные токены; литералы ловит NO_HEX_COLORS на вызывающей стороне.
  return textColor.primary;
}
