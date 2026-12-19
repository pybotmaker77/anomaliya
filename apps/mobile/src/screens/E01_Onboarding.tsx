import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import LinearGradient from 'expo-linear-gradient';

import { gradients, spacing } from '@anomaliya/tokens';
import { AnBox, AnButton, AnInput, AnScreen, AnText } from '@anomaliya/ui-kit';
import {
  GOAL_OPTIONS,
  ONBOARDING_STEPS,
  SPHERE_OPTIONS,
  completeOnboarding,
  getOnboardingState,
  saveStep,
  submitKyc,
  subscribeOnboarding,
  validateOnboardingStep,
  type GoalCode,
  type OnbKycStatus,
  type OnboardingState,
  type SphereCode,
} from '@anomaliya/data-access/src/ext/onboarding';

/**
 * E01 «Онбординг» — пошаговый визард профиля (4 шага: имя → сфера → цели → KYC).
 * Стиль-образец — E00_Login: AnScreen + LinearGradient heroVignette, токены отступов,
 * AnButton/AnInput/AnText/AnBox из ui-kit, hex-цветы не используются.
 *
 * Состояние живёт в локальном сторе домена (`ext/onboarding`): экран подписан на стор,
 * каждый «Далее» пишет шаг через `saveStep`, валидация — `validateOnboardingStep`.
 * Персистентность в `profiles` (onboarding_step / onboarding_completed / kyc_status) — волна Ф1.
 */

export interface OnboardingScreenProps {
  /** Вызывается на финальном экране («Перейти в ленту») — родитель ставит навигацию на табы. */
  onFinish?: () => void;
}

const STEP_TITLES: ReadonlyArray<string> = [
  'Как к вам обращаться?',
  'Ваша сфера деятельности',
  'Ваши цели в комьюнити',
  'Подтверждение личности',
];

export function OnboardingScreen({ onFinish }: OnboardingScreenProps): React.JSX.Element {
  const [snap, setSnap] = React.useState<OnboardingState>(() => getOnboardingState());
  const [name, setName] = React.useState<string>(() => getOnboardingState().data.displayName);
  const [error, setError] = React.useState<string | null>(null);
  const [kycSubmitting, setKycSubmitting] = React.useState<boolean>(false);

  React.useEffect(() => subscribeOnboarding(setSnap), []);

  const step = snap.step;
  const data = snap.data;

  const goNext = async (): Promise<void> => {
    setError(null);
    const draft = step === 1 ? { ...data, displayName: name } : data;
    if (step === 1) saveStep(1, { displayName: name.trim() });
    const problem = validateOnboardingStep(step, draft);
    if (problem !== null) {
      setError(problem);
      return;
    }
    if (step < ONBOARDING_STEPS) {
      saveStep(step + 1, {});
      return;
    }
    completeOnboarding();
  };

  const goBack = (): void => {
    setError(null);
    if (step > 1) saveStep(step - 1, {});
  };

  const toggleGoal = (code: GoalCode): void => {
    setError(null);
    const goals = data.goals.includes(code) ? data.goals.filter((g) => g !== code) : [...data.goals, code];
    saveStep(3, { goals });
  };

  const runKyc = async (): Promise<void> => {
    setKycSubmitting(true);
    try {
      await submitKyc();
    } finally {
      setKycSubmitting(false);
    }
  };

  if (snap.completed) {
    return <ReadyScreen onFinish={onFinish} name={data.displayName} kycStatus={data.kycStatus} />;
  }

  return (
    <AnScreen phase="ready">
      <LinearGradient
        colors={[...gradients.heroVignette]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 320 }}
      />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingVertical: spacing.sp6, gap: spacing.sp5 }}>
          <View style={{ gap: spacing.sp2 }}>
            <AnText variant="caption" color="muted">
              Шаг {step} из {ONBOARDING_STEPS}
            </AnText>
            <ProgressBar step={step} />
            <AnText variant="h1">{STEP_TITLES[step - 1]}</AnText>
          </View>

          {step === 1 ? (
            <View style={{ gap: spacing.sp3 }}>
              <AnInput
                label="Имя"
                placeholder="Например, Алексей"
                value={name}
                onChangeText={(v: string) => {
                  setName(v);
                  setError(null);
                }}
                error={error}
                accessibilityLabel="Имя участника"
              />
              <AnText variant="bodySm" color="secondary">
                Имя видно участникам комьюнити в блоге, проектах и чатах.
              </AnText>
            </View>
          ) : null}

          {step === 2 ? (
            <View style={{ gap: spacing.sp3 }}>
              <ChipGrid
                options={SPHERE_OPTIONS.map((o) => ({ code: o.code, label: o.label }))}
                selected={data.sphere !== null ? [data.sphere] : []}
                onToggleCode={(code: string) => {
                  setError(null);
                  saveStep(2, { sphere: code as SphereCode });
                }}
              />
              {error !== null ? <FieldError text={error} /> : null}
            </View>
          ) : null}

          {step === 3 ? (
            <View style={{ gap: spacing.sp3 }}>
              <ChipGrid
                options={GOAL_OPTIONS.map((o) => ({ code: o.code, label: o.label }))}
                selected={data.goals}
                onToggleCode={(code: string) => toggleGoal(code as GoalCode)}
              />
              {error !== null ? <FieldError text={error} /> : null}
              <AnText variant="caption" color="muted">
                Можно выбрать несколько — подборка ленты и рекомендации учитывают цели.
              </AnText>
            </View>
          ) : null}

          {step === 4 ? (
            <KycStep
              status={data.kycStatus}
              submittedAt={snap.kycSubmittedAt}
              submitting={kycSubmitting}
              onSubmit={runKyc}
            />
          ) : null}

          <View style={{ gap: spacing.sp2 }}>
            <AnButton
              label={step === ONBOARDING_STEPS ? 'Завершить' : 'Далее'}
              onPress={() => {
                void goNext();
              }}
            />
            {step > 1 ? <AnButton label="Назад" onPress={goBack} /> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AnScreen>
  );
}

/** Прогресс-бар: сегменты по числу шагов, пройденные — с золотой рамкой (без hex-цветов). */
function ProgressBar({ step }: { step: number }): React.JSX.Element {
  const cells: number[] = [];
  for (let i = 1; i <= ONBOARDING_STEPS; i += 1) cells.push(i);
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sp1 }} accessibilityRole="progressbar">
      {cells.map((i) => (
        <AnBox
          key={i}
          level={0}
          goldBorder={i <= step}
          radius={999}
          padding={0}
          style={{ flex: 1, height: 6 }}
        />
      ))}
    </View>
  );
}

function FieldError({ text }: { text: string }): React.JSX.Element {
  return (
    <AnText variant="caption" color="muted" accessibilityLiveRegion="polite">
      {text}
    </AnText>
  );
}

/** Сетка чипов-опций (одиночный или множественный выбор), геометрия как Segmented в E70. */
function ChipGrid({
  options,
  selected,
  onToggleCode,
}: {
  options: ReadonlyArray<{ code: string; label: string }>;
  selected: ReadonlyArray<string>;
  onToggleCode: (code: string) => void;
}): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sp2 }}>
      {options.map((o) => {
        const active = selected.indexOf(o.code) !== -1;
        return (
          <AnBox
            key={o.code}
            level={0}
            goldBorder={active}
            radius={999}
            padding={0}
            accessible
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onTouchEnd={() => onToggleCode(o.code)}
            style={{ paddingHorizontal: spacing.sp3, minHeight: 40, justifyContent: 'center' }}
          >
            <AnText variant="bodySm" bold={active} color={active ? 'primary' : 'muted'}>
              {o.label}
            </AnText>
          </AnBox>
        );
      })}
    </View>
  );
}

const KYC_LABEL: Record<OnbKycStatus, string> = {
  none: 'Не подтверждён',
  pending: 'На проверке',
  verified: 'Подтверждён',
};

function KycStep({
  status,
  submittedAt,
  submitting,
  onSubmit,
}: {
  status: OnbKycStatus;
  submittedAt: string | null;
  submitting: boolean;
  onSubmit: () => void;
}): React.JSX.Element {
  return (
    <View style={{ gap: spacing.sp3 }}>
      <AnBox padding={spacing.sp4}>
        <View style={{ gap: spacing.sp2 }}>
          <AnText variant="h4">KYC-статус: {KYC_LABEL[status]}</AnText>
          <AnText variant="bodySm" color="secondary">
            Верификация открывает участие в проектах и займах. Данные проверяет внешний
            провайдер — в демо-режиме заявка остаётся «на проверке».
          </AnText>
          {submittedAt !== null ? (
            <AnText variant="caption" color="muted">
              Заявка отправлена: {submittedAt.slice(0, 16).replace('T', ' ')}
            </AnText>
          ) : null}
        </View>
      </AnBox>
      {status === 'none' ? (
        <AnButton
          label="Отправить заявку на верификацию"
          loading={submitting}
          onPress={onSubmit}
        />
      ) : (
        <AnText variant="caption" color="muted">
          Статус обновится после проверки; продолжить можно сейчас — это не блокирует ленту.
        </AnText>
      )}
    </View>
  );
}

function ReadyScreen({
  onFinish,
  name,
  kycStatus,
}: {
  onFinish?: () => void;
  name: string;
  kycStatus: OnbKycStatus;
}): React.JSX.Element {
  return (
    <AnScreen phase="ready">
      <LinearGradient
        colors={[...gradients.heroVignette]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 320 }}
      />
      <ScrollView contentContainerStyle={{ paddingVertical: spacing.sp7, gap: spacing.sp4 }}>
        <View style={{ gap: spacing.sp2 }}>
          <AnText variant="h1">Готово</AnText>
          <AnText variant="bodySm" color="secondary">
            {name.length > 0 ? `${name}, профиль настроен.` : 'Профиль настроен.'} Профиль
            настроен: лента, проекты и встречи доступны.
          </AnText>
          <AnText variant="caption" color="muted">
            KYC: {KYC_LABEL[kycStatus]}
          </AnText>
        </View>
        <AnButton label="Перейти в ленту" onPress={() => onFinish?.()} />
      </ScrollView>
    </AnScreen>
  );
}
