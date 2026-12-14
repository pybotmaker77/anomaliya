import React from 'react';
import { NavigationContainer, DarkTheme, type Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { bg, gold, text } from '@anomaliya/tokens';
import {
  createDataPort,
  EntitlementProvider,
  RealtimeProvider,
  useChatMode,
  type DataPort,
  type RealtimeTransport,
} from '@anomaliya/data-access';
import { MainTabs } from './src/navigation/MainTabs';
import { LoginScreen } from './src/screens/E00_Login';
import { ProfileScreen } from './src/screens/E70_Profile';
import { PostDetailScreen, ChatRoomScreen, ProjectDetailScreen, ContractDetailScreen, TariffsScreen } from './src/screens/Generic';
import type { RootStackParamList } from './src/navigation/screens';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Тема навигации из канонных токенов (NO_HEX_COLORS: ни одного литерала здесь).
 */
const anomaliyaTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: gold.base,
    background: bg.base,
    card: bg.raised,
    text: text.primary,
    border: bg.raised2,
    notification: gold.base,
  },
};

/**
 * Транспорт realtime для провайдера: в R0 обёртываем supabase-канал; на mock-адаптере
 * ping всегда успешен (реальная деградация chat_mode=polling проверяется на стенде R4).
 */
const transport: RealtimeTransport = {
  async connect() {},
  disconnect() {},
  async ping() {},
};

export const AppContext = React.createContext<DataPort | null>(null);

export function App(): React.JSX.Element {
  const port = React.useMemo(() => createDataPort(), []);
  return (
    <AppContext.Provider value={port}>
      <EntitlementProvider port={port}>
        <Shell port={port} />
      </EntitlementProvider>
    </AppContext.Provider>
  );
}

function Shell({ port }: { port: DataPort }): React.JSX.Element {
  const { mode } = useChatMode();
  return (
    <RealtimeProvider transport={transport} chatMode={mode}>
      <NavigationContainer theme={anomaliyaTheme}>
        <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: bg.base } }}>
          <Stack.Screen name="Tabs" component={MainTabs} />
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Profile" component={ProfileScreen} />
          <Stack.Screen name="PostDetail" component={PostDetailScreen} options={{ headerShown: true }} />
          <Stack.Screen name="ChatRoom" component={ChatRoomScreen} options={{ headerShown: true }} />
          <Stack.Screen name="ProjectDetail" component={ProjectDetailScreen} options={{ headerShown: true }} />
          <Stack.Screen name="ContractDetail" component={ContractDetailScreen} options={{ headerShown: true }} />
          <Stack.Screen name="Tariffs" component={TariffsScreen} options={{ headerShown: true }} />
        </Stack.Navigator>
      </NavigationContainer>
    </RealtimeProvider>
  );
}
