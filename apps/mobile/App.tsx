import React from 'react';
import { NavigationContainer, DarkTheme, type NavigationProp, type RouteProp, type Theme } from '@react-navigation/native';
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
import { AuthGate } from './src/auth/AuthGate';
import { EventDetailScreen } from './src/screens/E31_EventDetail';
import { PostFullScreen } from './src/screens/E13_PostFull';
import { type RootStackParamList } from './src/navigation/screens';
import { LoginScreen } from './src/screens/E00_Login';
import { ProfileScreen } from './src/screens/E70_Profile';

import { OnboardingScreen } from './src/screens/E01_Onboarding';
import { NotificationsScreen } from './src/screens/E05_Notifications';
import { SearchScreen } from './src/screens/E06_Search';
import { E41_TenDetail } from './src/screens/E41_TenDetail';
import { ProjectsListScreen } from './src/screens/E42_ProjectsList';
import { ProjectFullScreen } from './src/screens/E43_ProjectFull';
import { E47ContractFull } from './src/screens/E47_ContractFull';
import { E50LoanFeed } from './src/screens/E50_LoanFeed';
import { E71_TariffsFull } from './src/screens/E71_TariffsFull';
import { SettingsScreen } from './src/screens/E75_Settings';
import { E80_Rating } from './src/screens/E80_Rating';
import { E90_Library } from './src/screens/E90_Library';
// E21 пишет параллельный агент (экспорт ChatRoomScreen({route})); файла может ещё не быть — ожидаемо для этой волны.
import { ChatRoomScreen } from './src/screens/E21_ChatRoom';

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


/* ── Перехватчик ошибок рендера: превращает чёрный экран в читаемый текст ─── */
class RenderErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }
  override componentDidCatch(error: Error): void {
    console.error('[render-crash]', error.message, error.stack);
  }
  override render(): React.ReactNode {
    if (this.state.error === null) return this.props.children;
    return React.createElement(
      require('react-native').ScrollView,
      { style: { flex: 1, backgroundColor: '#0B0B0F', padding: 20 } },
      React.createElement(require('react-native').Text, { style: { color: '#E7C87A', fontSize: 15, fontWeight: '700' } }, 'Экран упал (демо-диагностика)'),
      React.createElement(require('react-native').Text, { style: { color: '#FFFFFF', fontSize: 13, marginTop: 12, fontFamily: 'monospace' } }, String(this.state.error?.message ?? this.state.error)),
      React.createElement(require('react-native').Text, { style: { color: '#9A9AA8', fontSize: 10, marginTop: 12, fontFamily: 'monospace' } }, String(this.state.error?.stack ?? '').slice(0, 1200)),
    );
  }
}

export function App(): React.JSX.Element {
  const port = React.useMemo(() => createDataPort(), []);
  return (
    <AppContext.Provider value={port}>
      <RenderErrorBoundary>
        <EntitlementProvider port={port}>
          <Shell />
        </EntitlementProvider>
      </RenderErrorBoundary>
    </AppContext.Provider>
  );
}

/* ── Адаптеры «навигационный маршрут → ручной контракт пропсов экрана» ───── */

/** E47 принимает contractId/onOpenChat пропсами, а не route — адаптируем стек-пропсы. */
function ContractDetailRoute({
  route,
  navigation,
}: {
  route: RouteProp<RootStackParamList, 'ContractDetail'>;
  navigation: NavigationProp<RootStackParamList>;
}): React.JSX.Element {
  return (
    <E47ContractFull
      contractId={route.params.contractId}
      onOpenChat={(contractId) => navigation.navigate('ChatRoom', { chatId: contractId })}
    />
  );
}

/** E50 — колбэки карточек заявки; роут редактора заявки появится в следующей волне. */
function LoanFeedRoute(): React.JSX.Element {
  return (
    <E50LoanFeed
      onOpenApplication={(_row) => {
        // TODO(волна 2): открыть E47/редактор по заявке — нужен маппинг loan_applications → контракт.
        console.log('[nav][TODO] open loan application');
      }}
      onContinueDraft={(_row) => {
        // TODO(волна 2): продолжить черновик в форме заявки (роут ещё не заведён).
        console.log('[nav][TODO] continue loan draft');
      }}
    />
  );
}

/** E90 требует onUpgrade(featureKey) — ведём на тарифы с параметром фичи. */
function LibraryRoute({
  navigation,
}: {
  navigation: NavigationProp<RootStackParamList>;
}): React.JSX.Element {
  return <E90_Library onUpgrade={(featureKey) => navigation.navigate('Tariffs', { feature: featureKey })} />;
}

/** E75: onSignOut — заглушка до подключения выхода из сессии (E00/auth-волна). */
function SettingsRoute(): React.JSX.Element {
  return (
    <SettingsScreen
      onSignOut={() => {
        // TODO(волна 2): разрыв сессии supabase + navigation.replace('Login').
        console.log('[nav][TODO] sign out');
      }}
    />
  );
}

/** E01: финиш онбординга ведёт в табы. */
function OnboardingRoute({
  navigation,
}: {
  navigation: NavigationProp<RootStackParamList>;
}): React.JSX.Element {
  return <OnboardingScreen onFinish={() => navigation.navigate('Tabs')} />;
}

/** E31 — детальная карточка события (волна Ф1). */
function EventDetailRoute({ route }: { route: RouteProp<RootStackParamList, 'EventDetail'> }): React.JSX.Element {
  return <EventDetailScreen route={{ params: { eventId: route.params.eventId } }} />;
}

function Shell(): React.JSX.Element {
  const { mode } = useChatMode();
  return (
    <AuthGate>
    <RealtimeProvider transport={transport} chatMode={mode}>
      <NavigationContainer theme={anomaliyaTheme}>
        <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: bg.base } }}>
          <Stack.Screen name="Tabs" component={MainTabs} />
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Onboarding" component={OnboardingRoute} />
          <Stack.Screen name="Profile" component={ProfileScreen} />
          <Stack.Screen name="PostDetail" component={PostFullScreen} options={{ headerShown: true }} />
          <Stack.Screen name="ChatRoom" component={ChatRoomScreen} options={{ headerShown: true }} />
          <Stack.Screen name="ProjectDetail" component={ProjectFullScreen} options={{ headerShown: true }} />
          <Stack.Screen name="ProjectsList" component={ProjectsListScreen} options={{ headerShown: true }} />
          <Stack.Screen name="ContractDetail" component={ContractDetailRoute} options={{ headerShown: true }} />
          <Stack.Screen name="LoanFeed" component={LoanFeedRoute} options={{ headerShown: true }} />
          <Stack.Screen name="Tariffs" component={E71_TariffsFull} options={{ headerShown: true }} />
          <Stack.Screen name="Settings" component={SettingsRoute} options={{ headerShown: true }} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ headerShown: true }} />
          <Stack.Screen name="Search" component={SearchScreen} options={{ headerShown: true }} />
          <Stack.Screen name="Rating" component={E80_Rating} options={{ headerShown: true }} />
          <Stack.Screen name="Library" component={LibraryRoute} options={{ headerShown: true }} />
          <Stack.Screen name="TenDetail" component={E41_TenDetail} options={{ headerShown: true }} />
          <Stack.Screen name="EventDetail" component={EventDetailRoute} options={{ headerShown: true }} />
        </Stack.Navigator>
      </NavigationContainer>
    </RealtimeProvider>
    </AuthGate>
  );
}
