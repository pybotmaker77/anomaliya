/**
 * Tamagui-конфиг на канонных токенах (АРХ-03/АРХ-04).
 *
 * Решение слоя (фиксирую явно, кандидат в docs/TECH_DEBT.md):
 * конфигурация темы Tamagui собирается из @anomaliya/tokens — это источник истины
 * для бренда; при этом сами компоненты An* реализованы на RN-примитивах, потому что
 * (а) сборка R0 обязана проходить в managed Expo без нативных модулей,
 * (б) АРХ-03 требует лишь ИЗОЛЯЦИЮ кита слоем An*: экраны не знают, чем стилизован
 *     компонент, и перевод примитивов An* на Tamagui Stack/YStack — правка одного
 *     файла внутри ui-kit, а не 48 экранов.
 * ESLint запрещает импорт `tamagui` вне packages/ui-kit — правило действует и после
 * перевода.
 */
import { createTamagui } from 'tamagui';

import { colors, fontFamily, gradients, radius, spacing, typography } from '@anomaliya/tokens';

export const tamaguiConfig = createTamagui({
  settings: {
    /** Компиляция стилей снижает runtime-стоимость (НФТ-Д03, средний Android). */
    themeShallow: true,
    confusableProps: true,
  },
  defaultTheme: 'dark',
  themes: {
    dark: {
      name: 'dark',
      color: colors.textPrimary,
      background: colors.bgBase,
      backgroundFocus: colors.bgRaised,
      panel: colors.bgRaised,
      panel1: colors.bgRaised2,
      panel2: colors.bgInput,
      borderColor: colors.strokeHairline,
      borderColorFocus: colors.goldBase,
      gold: colors.goldBase,
      goldBright: colors.goldBright,
      goldDeep: colors.goldDeep,
    },
  },
  tokens: {
    color: Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, v])),
    space: { ...spacing },
    radius: { xs: radius.xs, sm: radius.sm, md: radius.md, lg: radius.lg, full: radius.full },
    fontSize: Object.fromEntries(
      Object.entries(typography).map(([role, t]) => [role, t.fontSize]),
    ),
    fontWeight: { regular: '400', medium: '500', semibold: '600', bold: '700' },
    /** 3 фиксированных градиента — «больше градиентов в системе нет» (03 §1.3). */
    linearGradient: {
      goldStroke: gradients.goldStroke.join(','),
      heroVignette: gradients.heroVignette.join(','),
      challenge: gradients.challenge.join(','),
    },
  },
  fonts: {
    display: { family: fontFamily.display },
    body: { family: fontFamily.regular },
    bodyMedium: { family: fontFamily.medium },
    bodySemiBold: { family: fontFamily.semibold },
  },
});

export type TamaguiTheme = typeof tamaguiConfig extends { themes: infer T } ? keyof T : 'dark';
export default tamaguiConfig;
