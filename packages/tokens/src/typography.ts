/**
 * Типографика — документ 03 §1.2. Пара: Playfair Display (дисплей) + Inter (текст/UI).
 * Обязательное требование НФТ-Д09: полная кириллица; субсеты задаём явно при подключении
 * шрифтов в apps/mobile (expo-font), здесь — имена начертаний и шкала.
 */

export const fontFamily = {
  display: 'PlayfairDisplay_600SemiBold',
  displayBold: 'PlayfairDisplay_700Bold',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
} as const;

export type TypographyRole =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'money'
  | 'body'
  | 'bodySm'
  | 'caption'
  | 'overline';

export interface TypographyToken {
  fontSize: number;
  lineHeight: number;
  fontWeight: '400' | '500' | '600' | '700';
  fontFamily: string;
  letterSpacing?: number;
  textTransform?: 'uppercase';
  /** Интер с fontVariant tabular-nums для сумм/процентов. */
  tabular?: boolean;
}

const t = (
  fontSize: number,
  lineHeight: number,
  fontWeight: TypographyToken['fontWeight'],
  fontFamily: string,
  extra: Partial<TypographyToken> = {},
): TypographyToken => ({ fontSize, lineHeight, fontWeight, fontFamily, ...extra });

export const typography = {
  /** Заголовок hero-экрана (вход, имя в профиле). */
  h1: t(32, 38, '600', fontFamily.display),
  /** Заголовок экрана/секции. */
  h2: t(24, 30, '600', fontFamily.display),
  /** Заголовок карточки. */
  h3: t(20, 26, '600', fontFamily.semibold),
  /** Подзаголовок, имя автора в атрибутации. */
  h4: t(17, 24, '500', fontFamily.medium),
  /** Сумма проекта/займа, цена тарифа — деньги как визуальный якорь. */
  money: t(28, 34, '600', fontFamily.display, { tabular: true }),
  body: t(16, 24, '400', fontFamily.regular),
  bodySm: t(14, 20, '400', fontFamily.regular),
  caption: t(12, 16, '400', fontFamily.regular),
  overline: t(11, 14, '600', fontFamily.semibold, {
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  }),
} as const satisfies Record<TypographyRole, TypographyToken>;
