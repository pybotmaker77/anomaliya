import React from 'react';
import { Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { bg, gold, layout, text as t } from '@anomaliya/tokens';
import { AnText } from '@anomaliya/ui-kit';

import { FeedScreen } from '../screens/E10_Feed';
import { ChatsListScreen } from '../screens/E20_Chats';
import { CalendarScreen } from '../screens/E30_Calendar';
import { E40_Subscriptions } from '../screens/E40_Subscriptions';
import { MyBusinessScreen } from '../screens/E60_MyBusiness';
import { ProfileTabScreen } from '../screens/E70_Profile';
import type { TabParamList } from './screens';

const Tabs = createBottomTabNavigator<TabParamList>();

/** Нижние табы по карте экранов ТЗ v2. Иконки — глифы до иконочного сета дизайнера. */
const TABS: Array<{ name: keyof TabParamList; glyph: string }> = [
  { name: 'Feed', glyph: '✦' },
  { name: 'Chats', glyph: '💬' },
  { name: 'Calendar', glyph: '▦' },
  { name: 'Subscriptions', glyph: '◈' },
  { name: 'MyBusiness', glyph: '◆' },
  { name: 'Profile', glyph: '☰' },
];

export function MainTabs(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <Tabs.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: gold.base,
          tabBarInactiveTintColor: t.muted,
          tabBarStyle: {
            backgroundColor: bg.raised,
            borderTopColor: bg.raised2,
            height: layout.tabBarHeight + (Platform.OS === 'ios' ? 20 : 0),
          },
          tabBarLabelStyle: { fontSize: 11 },
        }}
      >
        <Tabs.Screen name="Feed" component={FeedScreen} options={{ title: 'Лента', tabBarIcon: ({ color }) => <AnText variant="bodySm" style={{ color }}>✦</AnText> }} />
        <Tabs.Screen name="Chats" component={ChatsListScreen} options={{ title: 'Мессенджер', tabBarIcon: () => <AnText variant="bodySm">💬</AnText> }} />
        <Tabs.Screen name="Calendar" component={CalendarScreen} options={{ title: 'Календарь', tabBarIcon: () => <AnText variant="bodySm">▦</AnText> }} />
        <Tabs.Screen name="Subscriptions" component={E40_Subscriptions} options={{ title: 'Подписки', tabBarIcon: () => <AnText variant="bodySm">◈</AnText> }} />
        <Tabs.Screen name="MyBusiness" component={MyBusinessScreen} options={{ title: 'Мой бизнес', tabBarIcon: () => <AnText variant="bodySm">◆</AnText> }} />
        <Tabs.Screen name="Profile" component={ProfileTabScreen} options={{ title: 'Профиль', tabBarIcon: () => <AnText variant="bodySm">☰</AnText> }} />
      </Tabs.Navigator>
    </SafeAreaProvider>
  );
}

void TABS; // реестр для тестов навигации (D1-03)
