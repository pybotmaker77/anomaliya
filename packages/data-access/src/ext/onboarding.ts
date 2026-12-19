/**
 * Домен ОНБОРДИНГ + НАСТРОЙКИ (R0, демо) — модуль пакета @anomaliya/data-access.
 *
 * Локальный state-стор уровня модуля (module-level переменные + набор подписчиков):
 * без сети и Supabase, интеграция с `profiles` / `app_settings` подключается в волне Ф1.
 *
 * Соответствие схеме (schema.types.ts):
 *  - `OnboardingData.sphere` коды совпадают с enum `businesses.industry`
 *    (`ho.reca` в DDL записан как `ho_reca` — идентификаторы TS не содержат точек);
 *  - клиентский KYC-статус `pending` на сервер мапится в `profiles.kyc_status='in_progress'`
 *    (персистентный маппинг — Ф1); здесь контракт визарда: none | pending | verified;
 *  - `chat_mode=false` ⇄ `app_settings.chat_mode='realtime'`, `true` ⇄ `'polling'` (АРХ-21).
 *
 * Strict TS: без `any`, публичные чтения отдают копии (внешний код не мутирует стор).
 */

// ─────────────────────────── онбординг: типы ───────────────────────────

/** KYC-статус клиента в визарде (см. шапку файла про маппинг на `profiles.kyc_status`). */
export type OnbKycStatus = 'none' | 'pending' | 'verified';

/** Коды сфер; значение = код `businesses.industry` (DDL), метка — RU-подпись в UI. */
export type SphereCode =
  | 'it'
  | 'retail'
  | 'production'
  | 'construction'
  | 'education'
  | 'services'
  | 'finance'
  | 'logistics'
  | 'ho_reca'
  | 'other';

/** Коды целей участника (multi-select, шаг 3 визарда). */
export type GoalCode = 'invest' | 'raise' | 'loans' | 'partners' | 'learn' | 'networking';

/** Опция выбора: машинный код + человекочитаемая метка. */
export interface OptionItem<C extends string> {
  readonly code: C;
  readonly label: string;
}

/** Справочник сфер шага 2. */
export const SPHERE_OPTIONS: ReadonlyArray<OptionItem<SphereCode>> = [
  { code: 'it', label: 'IT и технологии' },
  { code: 'retail', label: 'Ритейл' },
  { code: 'production', label: 'Производство' },
  { code: 'construction', label: 'Строительство' },
  { code: 'education', label: 'Образование' },
  { code: 'services', label: 'Услуги' },
  { code: 'finance', label: 'Финансы' },
  { code: 'logistics', label: 'Логистика' },
  { code: 'ho_reca', label: 'HoReCa' },
  { code: 'other', label: 'Другое' },
];

/** Справочник целей шага 3. */
export const GOAL_OPTIONS: ReadonlyArray<OptionItem<GoalCode>> = [
  { code: 'invest', label: 'Инвестирую в проекты' },
  { code: 'raise', label: 'Ищу инвестиции' },
  { code: 'loans', label: 'Займы и десятки' },
  { code: 'partners', label: 'Партнёры и команда' },
  { code: 'learn', label: 'Обучение и знания' },
  { code: 'networking', label: 'Нетворкинг' },
];

/** Данные профиля, собираемые визардом. */
export interface OnboardingData {
  displayName: string;
  sphere: SphereCode | null;
  goals: GoalCode[];
  kycStatus: OnbKycStatus;
}

/** Снимок стора онбординга (только для чтения — наружу отдаются копии). */
export interface OnboardingState {
  /** Последний достигнутый шаг 1..ONBOARDING_STEPS. */
  step: number;
  completed: boolean;
  /** ISO-строка отправки KYC (демо-метка времени). */
  kycSubmittedAt: string | null;
  data: OnboardingData;
}

/** Всего шагов визарда E01: имя → сфера → цели → KYC. */
export const ONBOARDING_STEPS = 4;

// ─────────────────────────── стор: примитивы ───────────────────────────

type Listener<T> = (state: T) => void;

function makeStore<T>(initial: () => T, clone: (s: T) => T): {
  get: () => T;
  set: (updater: (prev: T) => T) => void;
  subscribe: (l: Listener<T>) => () => void;
} {
  let state: T = initial();
  const listeners = new Set<Listener<T>>();
  return {
    get: () => clone(state),
    set: (updater) => {
      state = updater(state);
      const snapshot = clone(state);
      listeners.forEach((l) => {
        l(snapshot);
      });
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

function delay(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

// ─────────────────────────── онбординг: стор ───────────────────────────

function freshOnboarding(): OnboardingState {
  return {
    step: 1,
    completed: false,
    kycSubmittedAt: null,
    data: { displayName: '', sphere: null, goals: [], kycStatus: 'none' },
  };
}

function cloneOnboarding(s: OnboardingState): OnboardingState {
  return { ...s, data: { ...s.data, goals: [...s.data.goals] } };
}

const onboardingStore = makeStore<OnboardingState>(freshOnboarding, cloneOnboarding);

/** Текущий снимок онбординга (копия). */
export function getOnboardingState(): OnboardingState {
  return onboardingStore.get();
}

/** Подписка на изменения онбординга; возвращает функцию отписки (удобно для useEffect). */
export function subscribeOnboarding(listener: Listener<OnboardingState>): () => void {
  return onboardingStore.subscribe(listener);
}

/**
 * Сохранить данные шага `step`: частичное слияние в `data`, монотонный прогресс шага
 * (шаг назад не откатывается), уведомление подписчиков. Возвращает новый снимок.
 */
export function saveStep(step: number, data: Partial<OnboardingData>): OnboardingState {
  const clamped = Math.max(1, Math.min(ONBOARDING_STEPS, Math.trunc(step)));
  onboardingStore.set((prev) => ({
    ...prev,
    step: Math.max(prev.step, clamped),
    data: {
      ...prev.data,
      ...data,
      goals: data.goals !== undefined ? [...data.goals] : prev.data.goals,
    },
  }));
  return onboardingStore.get();
}

/** Валидация шага до перехода «Далее»; null — ок, иначе текст ошибки для UI. */export function validateOnboardingStep(step: number, data: OnboardingData): string | null {
  switch (step) {
    case 1:
      return data.displayName.trim().length >= 2 ? null : 'Введите имя — минимум 2 символа';
    case 2:
      return data.sphere !== null ? null : 'Выберите сферу деятельности';
    case 3:
      return data.goals.length > 0 ? null : 'Выберите хотя бы одну цель';
    case 4:
      return null;
    default:
      return 'Неизвестный шаг онбординга';
  }
}

/**
 * Отправка KYC (демо-R0): статус сразу `pending`, имитация round-trip к провайдеру.
 * Реальная верификация (провайдер, `kyc_verification_steps`) — Этап 2; здесь заявка
 * остаётся «на проверке» и возвращается новый статус.
 */
export async function submitKyc(): Promise<OnbKycStatus> {
  onboardingStore.set((prev) => ({
    ...prev,
    kycSubmittedAt: new Date().toISOString(),
    data: { ...prev.data, kycStatus: 'pending' },
  }));
  await delay(600);
  return onboardingStore.get().data.kycStatus;
}

/** Финализация визарда: completed=true (серверный флаг `profiles.onboarding_completed` — Ф1). */
export function completeOnboarding(): OnboardingState {
  onboardingStore.set((prev) => ({ ...prev, completed: true, step: ONBOARDING_STEPS }));
  return onboardingStore.get();
}

/** Полный сброс онбординга (dev/демо-панель). */
export function resetOnboarding(): void {
  onboardingStore.set(() => freshOnboarding());
}

// ─────────────────────────── настройки: стор ───────────────────────────

/** Ключи UI-настроек R0. Значения — булевы тумблеры. */
export type SettingKey = 'push' | 'emails' | 'chat_mode';

/** Снимок настроек: push-уведомления, e-mail-рассылки, режим чата (false=realtime, true=polling). */
export interface AppUiSettings {
  push: boolean;
  emails: boolean;
  chat_mode: boolean;
}

function cloneSettings(s: AppUiSettings): AppUiSettings {
  return { ...s };
}

const settingsStore = makeStore<AppUiSettings>(
  () => ({ push: true, emails: true, chat_mode: false }),
  cloneSettings,
);

/** Текущие настройки (копия). */
export function getSettings(): AppUiSettings {
  return settingsStore.get();
}

/** Изменить один флаг настроек, уведомить подписчиков; возвращает новый снимок. */
export function setSetting(key: SettingKey, value: boolean): AppUiSettings {
  settingsStore.set((prev) => {
    const next: AppUiSettings = { ...prev };
    next[key] = value;
    return next;
  });
  return settingsStore.get();
}

/** Подписка на изменения настроек; возвращает функцию отписки. */
export function subscribeSettings(listener: Listener<AppUiSettings>): () => void {
  return settingsStore.subscribe(listener);
}
