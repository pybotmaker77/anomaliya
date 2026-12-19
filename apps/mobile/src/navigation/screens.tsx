import React from 'react';
import { View } from 'react-native';

import { AnText } from '@anomaliya/ui-kit';
import { spacing } from '@anomaliya/tokens';

/**
 * Реестр кодов экранов (ТЗ v2). Волна 1 подключает реальные экраны:
 * табы E10/E20/E30/E40/E60/E70 + стек E00/E01/E05/E06/E21/E41/E42/E43/E47/E50/
 * E71/E75/E80/E90; PostDetail и EventDetail остаются на заглушках до своих задач.
 */
export const SCREENS = {
  E00: 'Login',
  E01: 'Onboarding',
  E05: 'Notifications',
  E06: 'Search',
  E10: 'Feed',
  E20: 'Chats',
  E30: 'Calendar',
  E40: 'Subscriptions',
  E41: 'TenDetail',
  E42: 'ProjectsList',
  E60: 'MyBusiness',
  E70: 'Profile',
  E80: 'Rating',
  // стек из табов:
  E13: 'PostDetail',
  E21: 'ChatRoom',
  E43: 'ProjectDetail',
  E47: 'ContractDetail',
  E50: 'LoanFeed',
  E71: 'Tariffs',
  E75: 'Settings',
  E90: 'Library',
} as const;

export type RootStackParamList = {
  Tabs: undefined;
  Login: undefined;
  Onboarding: undefined;
  PostDetail: { postId: string };
  ChatRoom: { chatId: string };
  ProjectDetail: { projectId: string };
  ContractDetail: { contractId: string };
  LoanFeed: undefined;
  Tariffs: { feature?: string };
  Settings: undefined;
  Notifications: undefined;
  Search: undefined;
  Rating: undefined;
  Library: undefined;
  ProjectsList: undefined;
  TenDetail: { tenId: string };
  /** Детали события — реальный экран подключит оркестратор (сейчас ComingSoon). */
  EventDetail: { eventId: string };
};

export type TabParamList = {
  Feed: undefined;
  Chats: undefined;
  Calendar: undefined;
  Subscriptions: undefined;
  MyBusiness: undefined;
  Profile: undefined;
};

/** Заглушка таба/экрана до его задачи из плана (единый паттерн, не «белый экран»). */
export function ComingSoon({ code, title }: { code: string; title: string }): React.JSX.Element {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.sp5 }}>
      <AnText variant="overline" color="secondary">
        {code}
      </AnText>
      <AnText variant="h3">{title}</AnText>
      <AnText variant="bodySm" color="muted">
        Экран в работе — каркас R0
      </AnText>
    </View>
  );
}
