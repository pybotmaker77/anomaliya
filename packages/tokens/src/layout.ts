/** Сетка 4pt, радиусы, свечения, градиент-пресеты — документ 03 §1.3. */

/** Токены отступов (dp). Горизонтальный отступ экрана = sp4 (16). */
export const spacing = {
  sp1: 4,
  sp2: 8,
  sp3: 12,
  sp4: 16,
  sp5: 24,
  sp6: 32,
  sp7: 48,
} as const;

export type SpacingKey = keyof typeof spacing;

export const radius = {
  /** Чипы-метки. */
  xs: 6,
  /** Поля ввода, мелкие кнопки. */
  sm: 10,
  /** Карточки. */
  md: 16,
  /** Hero-карточки, модалки сверху. */
  lg: 20,
  /** Аватары, пилюли, сторис-кольца. */
  full: 999,
  /** R1-additive: алиас пилюли-чипа = full. */
  pill: 999,
} as const;

/** Ключевые высоты каркаса. */
export const layout = {
  tabBarHeight: 64,
  headerHeight: 56,
  minTouch: 44,
  screenPaddingX: spacing.sp4,
  cardGap: spacing.sp3,
  sectionGap: spacing.sp5,
} as const;

export interface GlowToken {
  color: string;
  radius: number;
  offsetY: number;
  /** Android elevation — парная величина для shadow*. */
  elevation: number;
}

/**
 * «Высота» в тёмной теме = слои + волосы + свечение (03 §1.3).
 * Уровень 0 — обычная карточка: bg.raised + border hairline, тени нет.
 * Уровень 1 — premium/featured: glow золота.
 * Уровень 2 — модалка: тяжёлая чёрная тень + scrim с blur.
 */
export const glow = {
  level0: null,
  level1: { color: 'rgba(230,190,90,0.18)', radius: 24, offsetY: 8, elevation: 6 },
  buttonCta: { color: 'rgba(230,190,90,0.25)', radius: 20, offsetY: 6, elevation: 5 },
  level2: { color: 'rgba(0,0,0,0.5)', radius: 32, offsetY: 12, elevation: 24 },
  focusRing: { color: '#E6BE5A', width: 2, offset: 2 },
} as const satisfies Record<string, GlowToken | { color: string; width: number; offset: number } | null>;

/** Три фиксированных градиент-пресета. Больше градиентов в системе НЕТ. */
export const gradients = {
  /** Рамки/иконки статуса «подписан», CTA. */
  goldStroke: ['#F2D488', '#B98A2E'],
  /** Фоны входа/тарифов (radial в макете; в RN — линейная аппроксимация). */
  heroVignette: ['#1A1A24', '#0B0B10'],
  /** Заполнение прогресса челленджа (90°). */
  challenge: ['#B98A2E', '#F2D488'],
  /** Radial-подложка premium-карточки уровня 1 (160°, угасающая). */
  premiumWash: ['rgba(230,190,90,0.07)', 'rgba(230,190,90,0)'],
} as const;
