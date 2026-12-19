import React from 'react';
import { ScrollView, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import {
  AnAvatar,
  AnBox,
  AnGateBadge,
  AnScreen,
  AnText,
} from '@anomaliya/ui-kit';
import { useEntitlement, type Profile } from '@anomaliya/data-access';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

const TABS = ['Блог', 'Проекты', 'Знания', 'Черновики'] as const;
type TabKey = (typeof TABS)[number];

/**
 * E70 «Профиль» — каркас по карточке ТЗ v1.0 3.2.9 / v2 §3.2.x (полную детализацию
 * вносит волна Ф1 D1-11). Состав R0: шапка профиля (аватар 88, имя H1 Playfair, @ник,
 * био, счётчики), сегменты контента, блоки с гейтингом profile_finance_blocks,
 * состояния G-3a/b/c/d через AnScreen + useAsyncResource.
 */
export function ProfileScreen(): React.JSX.Element {
  const port = useAppPort();
  const [tab, setTab] = React.useState<TabKey>('Блог');
  const res = useAsyncResource(port, (p) => p.auth.currentUser().then((u) => (u ? p.profile(u.id) : Promise.reject({ kind: 'network', message: 'Нет сессии' }))));
  const finance = useEntitlement('profile_finance_blocks');

  return (
    <AnScreen
      phase={res.phase === 'ready' ? 'ready' : res.phase}
      skeleton="card"
      serverMessage={res.error?.message}
      onRetry={res.retry}
      emptyTitle="Профиль не заполнен"
      emptyCaption="Заполните профиль, чтобы вас нашли участники комьюнити"
      emptyActionLabel="Заполнить"
    >
      {res.data ? (
        <ScrollView contentContainerStyle={{ paddingBottom: spacing.sp7 }}>
          <Header p={res.data} />
          <Segmented tabs={TABS} active={tab} onChange={setTab} />
          <View style={{ marginTop: spacing.sp4, gap: spacing.sp3 }}>
            <TabBody tab={tab} />
            {/* Финансовые блоки профиля — точка гейтинга profile_finance_blocks (G-4). */}
            {finance.hasAccess ? (
              <AnBox padding={spacing.sp4}>
                <AnText variant="h4">Финансовый профиль</AnText>
                <AnText variant="bodySm" color="secondary">
                  Блоки для подписчиков: обороты, активные контракты.
                </AnText>
              </AnBox>
            ) : (
              <AnGateBadge
                variant="banner"
                title="Финансовый профиль — только для подписчиков"
                onPress={() => {
                  /* navigate:e71?feature=profile_finance_blocks (action_hint ARX-26) */
                }}
              />
            )}
          </View>
        </ScrollView>
      ) : null}
    </AnScreen>
  );
}

function Header({ p }: { p: Profile }): React.JSX.Element {
  return (
    <View style={{ alignItems: 'center', gap: spacing.sp2, paddingVertical: spacing.sp5 }}>
      <AnAvatar uri={p.avatar_url} size={88} ring />
      <AnText variant="h1">{p.display_name}</AnText>
      {p.bio ? (
        <AnText variant="bodySm" color="secondary" style={{ textAlign: 'center' }}>
          {p.bio}
        </AnText>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sp5, marginTop: spacing.sp2 }}>
        <Counter value={128} label="подписчики" />
        <Counter value={64} label="подписки" />
        <Counter value={7} label="десятки" />
      </View>
    </View>
  );
}

function Counter({ value, label }: { value: number; label: string }): React.JSX.Element {
  return (
    <View style={{ alignItems: 'center' }}>
      <AnText variant="h3">{value}</AnText>
      <AnText variant="caption" color="muted">
        {label}
      </AnText>
    </View>
  );
}

function Segmented<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: readonly T[];
  active: T;
  onChange: (t: T) => void;
}): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sp2 }}>
      {tabs.map((tb) => (
        <AnBox
          key={tb}
          level={0}
          goldBorder={tb === active}
          radius={999}
          padding={0}
          accessible
          accessibilityRole="tab"
          onTouchEnd={() => onChange(tb)}
          style={{ paddingHorizontal: spacing.sp3, height: 36, justifyContent: 'center' }}
        >
          <AnText variant="bodySm" bold={tb === active} color={tb === active ? 'primary' : 'muted'}>
            {tb}
          </AnText>
        </AnBox>
      ))}
    </View>
  );
}

function TabBody({ tab }: { tab: TabKey }): React.JSX.Element {
  // Наполнение сегментов — задачи волны Ф1 (D1-11/D1-12); здесь геометрия без обмана пустоты.
  return <AnEmptyish text={`Раздел «${tab}» наполняется контентом сообщества`} />;
}

export function ProfileTabScreen(): React.JSX.Element {
  return <ProfileScreen />;
}

function AnEmptyish({ text }: { text: string }): React.JSX.Element {
  return (
    <AnBox padding={spacing.sp4}>
      <AnText variant="bodySm" color="muted">
        {text}
      </AnText>
    </AnBox>
  );
}
