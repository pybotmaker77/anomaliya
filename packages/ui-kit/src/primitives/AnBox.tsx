import React from 'react';
import { View, type ViewProps, type ViewStyle } from 'react-native';

import { bg, glow, gold, radius as r, stroke, type GlowToken } from '@anomaliya/tokens';

export type AnSurfaceLevel = 0 | 1 | 2;

export interface AnBoxProps extends ViewProps {
  /** Уровень «высоты» тёмной темы: 0 карточка, 1 premium/glow, 2 модалка (03 §1.3). */
  level?: AnSurfaceLevel;
  radius?: number;
  padding?: number;
  /** Принудительная золотая рамка без glow (например, «сбор закрыт» у Card.Project). */
  goldBorder?: boolean;
}

/**
 * Контейнер-поверхность. Высота = слои + волосы + свечение, а не классические тени.
 * Внутри виртуализированных списков уровень 1 не применять — glow роняет fps (ТР-06);
 * для лент используется статичная PNG-подложка (эталон D1-24).
 */
export function AnBox({
  level = 0,
  radius = r.md,
  padding,
  goldBorder,
  style,
  ...rest
}: AnBoxProps): React.JSX.Element {
  const surface: ViewStyle = { borderRadius: radius };
  if (level === 2) {
    surface.backgroundColor = bg.raised2;
    Object.assign(surface, toShadow(glow.level2));
  } else if (level === 1) {
    surface.backgroundColor = bg.raised;
    surface.borderWidth = 1;
    surface.borderColor = gold.line30;
    Object.assign(surface, toShadow(glow.level1));
  } else {
    surface.backgroundColor = bg.raised;
    surface.borderWidth = 1;
    surface.borderColor = goldBorder ? gold.line30 : stroke.hairline;
  }

  return <View {...rest} style={[{ borderRadius: radius, padding }, surface, style]} />;
}

function toShadow(g: GlowToken | null): ViewStyle {
  if (!g) return {};
  return {
    shadowColor: g.color,
    shadowRadius: g.radius,
    shadowOffset: { width: 0, height: g.offsetY },
    shadowOpacity: 1,
    elevation: g.elevation,
  };
}
