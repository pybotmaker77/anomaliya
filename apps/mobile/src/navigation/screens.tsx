import React from 'react';
import { View } from 'react-native';

import { AnText } from '@anomaliya/ui-kit';
import { spacing } from '@anomaliya/tokens';

/**
 * Реестр кодов экранов (ТЗ v2). Каркас R0 покрывает табы + E00/E70;
 * остальные — GenericList/GenericDetail с единым паттерном состояний G-3.
 */
export const SCREENS = {
  E00: 'Login',
  E10: 'Feed',
  E20: 'Chats',
  E30: 'Calendar',
  E40: 'Subscriptions',
  E60: 'MyBusiness',
  E70: 'Profile',
  // стек из табов:
  E13: 'PostDetail',
  E21: 'ChatRoom',
  E43: 'ProjectDetail',
  E47: 'ContractDetail',
  E71: 'Tariffs',
} as const;

export type RootStackParamList = {
  Tabs: undefined;
  Login: undefined;
  PostDetail: { postId: string };
  ChatRoom: { chatId: string };
  ProjectDetail: { projectId: string };
  ContractDetail: { contractId: string };
  Tariffs: { feature?: string };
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
