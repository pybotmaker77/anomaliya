import React from 'react';
import { ScrollView, Switch, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import { AnBox, AnButton, AnScreen, AnText } from '@anomaliya/ui-kit';
import {
  getSettings,
  setSetting,
  subscribeSettings,
  type AppUiSettings,
  type SettingKey,
} from '@anomaliya/data-access/src/ext/onboarding';

/**
 * E75 «Настройки» — каркас R0 (домен НАСТРОЙКИ). Секции: Аккаунт (телефон, выход),
 * Уведомления (push / e-mail), Приватность (режим чата + приватность профиля),
 * О приложении (версия сборки). Стиль — как E00/E70: только токены отступов и
 * компоненты ui-kit, hex-цветы не используются.
 *
 * Тумблеры пишут в локальный стор домена (`ext/onboarding`: getSettings/setSetting)
 * и подписаны на него, поэтому состояние синхронно с другими экранами. Серверные
 * ключи (`profiles.notification_prefs`, `app_settings.chat_mode`) подключаются в Ф1.
 * Примечание по ESLint no-restricted-imports: обёртки Switch в ui-kit пока нет —
 * RN-примитив вынесен точечно (заявка в бэклог ui-kit на AnSwitch, волна Ф1).
 */

/** Версия сборки для секции «О приложении» (релизный поезд R0). */
const APP_VERSION = '0.1.0-R0';

export interface SettingsScreenProps {
  /** Телефон текущего пользователя для отображения в секции «Аккаунт». */
  phone?: string;
  /** Колбэк выхода из сессии — навигацию на E00 выполняет родитель. */
  onSignOut?: () => void;
}

const NOTIFICATION_ITEMS: ReadonlyArray<{ key: Extract<SettingKey, 'push' | 'emails'>; title: string; caption: string }> = [
  { key: 'push', title: 'Push-уведомления', caption: 'Отклики по заявкам, сообщения, события десятков' },
  { key: 'emails', title: 'E-mail рассылки', caption: 'Дайджест недели и анонсы разборов' },
];

const PRIVACY_ITEMS: ReadonlyArray<{ key: SettingKey; title: string; caption: string }> = [
  {
    key: 'chat_mode',
    title: 'Экономный режим чата',
    caption: 'Опрос новых сообщений вместо постоянного соединения (слабая сеть)',
  },
];

export function SettingsScreen({ phone, onSignOut }: SettingsScreenProps): React.JSX.Element {
  const [settings, setSettings] = React.useState<AppUiSettings>(() => getSettings());

  React.useEffect(() => subscribeSettings(setSettings), []);

  const toggle = (key: SettingKey, value: boolean): void => {
    setSetting(key, value);
  };

  return (
    <AnScreen phase="ready">
      <ScrollView contentContainerStyle={{ paddingVertical: spacing.sp6, gap: spacing.sp4 }}>
        <AnText variant="h1">Настройки</AnText>

        <Section title="Аккаунт">
          <Row
            title="Телефон"
            caption={phone !== undefined && phone.length > 0 ? phone : '+7 ••• •••-••-••'}
          />
          <View style={{ paddingTop: spacing.sp2 }}>
            <AnButton label="Выйти" onPress={() => onSignOut?.()} />
          </View>
        </Section>

        <Section title="Уведомления">
          {NOTIFICATION_ITEMS.map((item) => (
            <ToggleRow
              key={item.key}
              title={item.title}
              caption={item.caption}
              value={settings[item.key]}
              onChange={(v: boolean) => toggle(item.key, v)}
            />
          ))}
        </Section>

        <Section title="Приватность">
          {PRIVACY_ITEMS.map((item) => (
            <ToggleRow
              key={item.key}
              title={item.title}
              caption={item.caption}
              value={settings[item.key]}
              onChange={(v: boolean) => toggle(item.key, v)}
            />
          ))}
          <Row
            title="Кто видит мой профиль"
            caption="Участники комьюнити (настройка подключается в Ф1)"
          />
          <Row title="Показывать мои проекты" caption="Только подтверждённые записи" />
        </Section>

        <Section title="О приложении">
          <Row title="Версия" caption={APP_VERSION} />
          <Row title="Комьюнити" caption="АномалиЯ — закрытое пространство предпринимателей" />
          <AnText variant="caption" color="muted">
            Демо-сборка R0: платежи, KYC и SMS-верификация имитированы. Реальные интеграции —
            Этап 2.
          </AnText>
        </Section>
      </ScrollView>
    </AnScreen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <View style={{ gap: spacing.sp2 }}>
      <AnText variant="h4">{title}</AnText>
      <AnBox padding={spacing.sp4}>
        <View style={{ gap: spacing.sp3 }}>{children}</View>
      </AnBox>
    </View>
  );
}

function Row({ title, caption }: { title: string; caption: string }): React.JSX.Element {
  return (
    <View style={{ gap: 2 }}>
      <AnText variant="bodySm" bold>
        {title}
      </AnText>
      <AnText variant="caption" color="muted">
        {caption}
      </AnText>
    </View>
  );
}

function ToggleRow({
  title,
  caption,
  value,
  onChange,
}: {
  title: string;
  caption: string;
  value: boolean;
  onChange: (v: boolean) => void;
}): React.JSX.Element {
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sp3 }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <AnText variant="bodySm" bold>
          {title}
        </AnText>
        <AnText variant="caption" color="muted">
          {caption}
        </AnText>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityRole="switch"
        accessibilityLabel={title}
        accessibilityState={{ checked: value }}
      />
    </View>
  );
}
