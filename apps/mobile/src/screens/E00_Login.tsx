import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import LinearGradient from 'expo-linear-gradient';

import { gradients, spacing } from '@anomaliya/tokens';
import { AnButton, AnInput, AnText, AnScreen } from '@anomaliya/ui-kit';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';
import { useSession } from '../auth/useSession';

/**
 * E00 «Вход» (ТЗ 3.2.1, Must). Каркас по карточке: бренд-блок (имя комьюнити из
 * community_profile + tagline), буллеты ценности, поле телефона с маской +7,
 * вход демо-кодом (ТЗ-E00-02; реальный SMS-OTP — Этап 2), плашка G-3b при
 * недоступной сети без блокировки формы.
 *
 * Сквозной демо-вход: вход идёт через useSession().signIn (под капотом —
 * port.auth.signInWithDemoCode), поэтому после успеха module-level стор становится
 * 'authenticated' и AuthGate сам переключается на children; опциональный onSuccess
 * нужен внешнему экрану (например, модалке «войдите, чтобы продолжить»).
 * Ошибки — только инлайн текст цвета text.secondary (hex в экранах запрещён, G-дизайн).
 */

/** Максимум цифр российского номера вместе с кодом страны: +7 XXX XXX-XX-XX. */
const PHONE_DIGITS_MAX = 11;
export const CODE_LENGTH = 6;

/**
 * Маска телефона: оставляем цифры, нормализуем 8→7 на первом разряде, форматируем
 * '+7 900 000-00-01'. Возвращаемая строка всегда префикс корректного числа, поэтому
 * курсорная логика не ломается при удалении (удаляется последний символ маски).
 */
export function formatPhoneMask(input: string): string {
  let digits = input.replace(/\D/g, '');
  if (digits.length === 0) return '';
  if (digits[0] === '8') digits = `7${digits.slice(1)}`;
  if (digits[0] !== '7') digits = `7${digits}`;
  digits = digits.slice(0, PHONE_DIGITS_MAX);
  const rest = digits.slice(1); // до 10 цифр после «7»
  let out = '+7';
  if (rest.length > 0) out += ` ${rest.slice(0, 3)}`;
  if (rest.length >= 4) out += ` ${rest.slice(3, 6)}`;
  if (rest.length >= 7) out += `-${rest.slice(6, 8)}`;
  if (rest.length >= 9) out += `-${rest.slice(8, 10)}`;
  return out;
}

/** Валиден ли телефон: ровно 11 цифр и начинается с 7 (после нормализации маской). */
export function isPhoneValid(masked: string): boolean {
  return masked.replace(/\D/g, '').length === PHONE_DIGITS_MAX && masked.startsWith('+7');
}

/** Код доступа демо: любые ровно 6 цифр. */
export function isCodeValid(code: string): boolean {
  return /^\d{6}$/.test(code);
}

export interface LoginScreenProps {
  /** Вызывается после успешного входа (стор уже 'authenticated'). Не обязателен. */
  onSuccess?: () => void;
}

export function LoginScreen({ onSuccess }: LoginScreenProps): React.JSX.Element {
  const port = useAppPort();
  const { signIn } = useSession();
  const [phone, setPhone] = React.useState('');
  const [code, setCode] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const brand = useAsyncResource(port, (p) => p.communityProfile(), { deps: [] });

  const bullets = [
    'Проверенные предприниматели и закрытые разборы',
    'Проекты, займы и десятки — с документами и статусами',
    'Календарь встреч и база знаний комьюнити',
  ];

  const submit = async () => {
    setFormError(null);
    if (!isPhoneValid(phone)) {
      setFormError('Введите телефон полностью: 11 цифр, формат +7 900 000-00-00');
      return;
    }
    if (!isCodeValid(code)) {
      setFormError(`Введите код — любые ${CODE_LENGTH} цифр`);
      return;
    }
    setSubmitting(true);
    try {
      await signIn(phone, code);
      onSuccess?.();
      // Навигацию делает родитель: AuthGate увидит 'authenticated' и смонит children.
    } catch (e) {
      const err = e as { message?: string };
      setFormError(err.message ?? 'Не удалось войти. Попробуйте ещё раз');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnScreen phase={brand.phase === 'ready' ? 'ready' : 'loading'} skeleton="card" onRetry={brand.retry}>
      <LinearGradient colors={[...gradients.heroVignette]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 360 }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingVertical: spacing.sp7, gap: spacing.sp5 }}>
          <View style={{ gap: spacing.sp2 }}>
            <AnText variant="h1">{brand.data?.name ?? 'АномалиЯ'}</AnText>
            <AnText variant="bodySm" color="secondary">
              {brand.data?.tagline ?? 'Эксклюзивное пространство для участников'}
            </AnText>
          </View>

          <View style={{ gap: spacing.sp2 }}>
            {bullets.map((b) => (
              <AnText key={b} variant="bodySm" color="secondary">
                • {b}
              </AnText>
            ))}
          </View>

          <View style={{ gap: spacing.sp3 }}>
            <AnInput
              label="Телефон"
              placeholder="+7 900 000-00-00"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={(v: string) => setPhone(formatPhoneMask(v))}
              accessibilityLabel="Телефон"
            />
            <AnText variant="caption" color="secondary">
              Демо-номера: +7 900 000-00-01 … +7 900 000-00-60
            </AnText>
            <AnInput
              label="Код доступа"
              placeholder="123456"
              keyboardType="number-pad"
              value={code}
              onChangeText={(v: string) => setCode(v.replace(/\D/g, '').slice(0, CODE_LENGTH))}
              accessibilityLabel="Код доступа"
            />
            {formError ? (
              <AnText variant="bodySm" color="secondary">
                {formError}
              </AnText>
            ) : null}
            <AnButton label="Войти" variant="ctaPremium" loading={submitting} onPress={submit} />
            <AnText variant="caption" color="muted">
              Демо-режим: подойдёт любой код из {CODE_LENGTH} цифр. Реальная SMS-верификация подключается на Этапе 2.
            </AnText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AnScreen>
  );
}
