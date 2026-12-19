import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import LinearGradient from 'expo-linear-gradient';

import { gradients, spacing } from '@anomaliya/tokens';
import { AnButton, AnInput, AnScreen, AnText } from '@anomaliya/ui-kit';

import { CODE_LENGTH, formatPhoneMask, isCodeValid, isPhoneValid } from '../screens/E00_Login';
import { useSession } from './useSession';

/**
 * AuthGate — сквозной гейт авторизации для корня приложения (App.tsx).
 *
 * Контракт: <AuthGate>{послеавторизационное дерево}</AuthGate>.
 *  - status='checking'        → AnScreen phase='loading' (сплэш-скелет, без прыжков);
 *  - status='anonymous'       → встроенный простой логин (тот же визуальный язык и
 *                               та же логика валидации/входа, что у E00_Login —
 *                               реюз форматтеров и useSession().signIn);
 *  - status='authenticated'   → children как есть.
 *
 * Тяжёлый <LoginScreen/> из screens/E00 здесь не используется: он тянет
 * communityProfile() через useAsyncResource — на гейте это лишний запрос и ещё один
 * loading-переход перед формой. Простая форма ниже повторяет её маску и валидацию
 * импортами из E00_Login, поэтому правила не разъедутся при правках.
 *
 * Требует <App> (AppContext) — порт берётся из AppContext через useSession/useAppPort.
 */

export function AuthGate({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { status } = useSession();

  if (status === 'checking') {
    // Явный {null}: совместимо и с обязательными, и с опциональными children у AnScreen.
    return <AnScreen phase="loading" skeleton="card">{null}</AnScreen>;
  }
  if (status === 'authenticated') {
    return <>{children}</>;
  }
  return <GateLoginForm />;
}

/** Компактный логин для гостя: телефон (маска +7) + код (6 цифр), ошибки инлайн text.secondary. */
function GateLoginForm(): React.JSX.Element {
  const { signIn } = useSession();
  const [phone, setPhone] = React.useState('');
  const [code, setCode] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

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
      // Успех → стор станет 'authenticated', AuthGate сам перерисует нас в children.
    } catch (e) {
      const err = e as { message?: string };
      setFormError(err.message ?? 'Не удалось войти. Попробуйте ещё раз');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnScreen phase="ready">
      <LinearGradient colors={[...gradients.heroVignette]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 360 }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingVertical: spacing.sp7, gap: spacing.sp5 }}>
          <View style={{ gap: spacing.sp2 }}>
            <AnText variant="h1">АномалиЯ</AnText>
            <AnText variant="bodySm" color="secondary">
              Войдите, чтобы продолжить
            </AnText>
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
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AnScreen>
  );
}
