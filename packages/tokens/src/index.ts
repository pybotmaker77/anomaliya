/**
 * @anomaliya/tokens — канон дизайн-системы «АномалиЯ».
 * Основание: документ 03 §1 (дизайн-груминг), вердикт АРХ-04.
 * Правится только здесь; экраны и компоненты читают исключительно эти значения.
 */
import { amber, bg, gold, stroke, text, violet } from './colors';
import { challenge, loanStatus, rank, semantic } from './semantic';
import { gradients, glow, layout, radius, spacing } from './layout';
import { fontFamily, typography } from './typography';

export * from './colors';
export * from './semantic';
export * from './layout';
export * from './typography';

/** Плоская карта цветов для Tamagui-theme (см. packages/ui-kit/src/tamagui.config.ts). */
export const colors = {
  // --- R1-additive: алиасы для экранов волн Ф1 (значения из существующей палитры) ---
  accent: violet.base,
  accentSoft: gold.fill12,
  border: stroke.strong,
  onAccent: bg.paper,
  successSoft: semantic.success.surface,
  surfaceMuted: bg.raised2,
  scrim: bg.scrim,
  surface: bg.raised,
  text: text.primary,
  bgBase: bg.base,
  bgRaised: bg.raised,
  bgRaised2: bg.raised2,
  bgInput: bg.input,
  bgScrim: bg.scrim,
  bgPaper: bg.paper,
  strokeHairline: stroke.hairline,
  strokeStrong: stroke.strong,
  textPrimary: text.primary,
  textSecondary: text.secondary,
  textMuted: text.muted,
  textOnGold: text.onGold,
  goldBase: gold.base,
  goldBright: gold.bright,
  goldDeep: gold.deep,
  goldFill12: gold.fill12,
  goldLine30: gold.line30,
  amberBase: amber.base,
  violetBase: violet.base,
  success: semantic.success.color,
  successSurface: semantic.success.surface,
  warning: semantic.warning.color,
  warningSurface: semantic.warning.surface,
  error: semantic.error.color,
  errorSurface: semantic.error.surface,
  info: semantic.info.color,
  infoSurface: semantic.info.surface,
  rank1: rank.one,
  rank2: rank.two,
  rank3: rank.three,
  rankN: rank.n,
  challengeTrack: challenge.track,
} as const;

export const tokens = {
  colors,
  bg,
  stroke,
  text,
  gold,
  amber,
  violet,
  semantic,
  loanStatus,
  rank,
  challenge,
  typography,
  fontFamily,
  spacing,
  radius,
  layout,
  glow,
  gradients,
} as const;

export type Tokens = typeof tokens;
export default tokens;
