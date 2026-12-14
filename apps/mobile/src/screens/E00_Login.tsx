import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import LinearGradient from 'expo-linear-gradient';

import { gradients, spacing, text as t } from '@anomaliya/tokens';
import { AnButton, AnInput, AnText, AnScreen } from '@anomaliya/ui-kit';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

/**
 * E00 «Вход» (ТЗ 3.2.1, Must). Каркас по карточке: бренд-блок (имя комьюнити из
 * community_profile + tagline), буллеты ценности, поле телефона, вход демо-кодом
 * (ТЗ-E00-02; реальный SMS-OTP — Этап 2), плашка G-3b при недоступной сети без блокировки формы.
 */
export function LoginScreen(): React.JSX.Element {
  const port = useAppPort();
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
    if (phone.replace(/\D/g, '').length < 10) {
      setFormError('Введите телефон в формате +7 …');
      return;
    }
    setSubmitting(true);
    try {
      await port.auth.signInWithDemoCode(phone, code || '0000');
      // успех → навигация на табы делает родитель (auth state); R0: возвращаемся к табам.
    } catch (e) {
      const err = e as { message?: string };
      setFormError(err.message ?? 'Не удалось войти');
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
              onChangeText={setPhone}
              accessibilityLabel="Телефон"
            />
            <AnInput
              label="Демо-код"
              placeholder="0000"
              keyboardType="number-pad"
              value={code}
              onChangeText={setCode}
              error={formError}
            />
            <AnButton label="Войти" loading={submitting} onPress={submit} />
            <AnText variant="caption" color="muted">
              Демо-режим: код фиксирован. Реальная SMS-верификация подключается на Этапе 2.
            </AnText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AnScreen>
  );
}

void t;
