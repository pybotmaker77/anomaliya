import React from 'react';

import type { DataPort } from './port';
import type { AppSettings, FeatureKey, UserAccessRow } from './types';

/**
 * useEntitlement — канон гейтинга (АРХ-07, подтверждён АРХ-22).
 * Реализация по ЗМ-04: НЕ 14 realtime-подписок, а ОДНА подписка на v_user_access +
 * app_settings в корне приложения (DataProvider); хук читает кеш этой единственной
 * строки и реактивно перерисовывает потребителей. Все 14 точек гейтинга — потребители.
 *
 * has_feature(key) = isPremium ИЛИ key ∈ feature_keys (предикат 02b §0.2);
 * demo_premium_mode (E76) сервер уже учёл во вью — клиент не дублирует правило.
 */

interface AccessCache {
  row: UserAccessRow | null;
  settings: AppSettings | null;
  loading: boolean;
  error: unknown;
}

const CacheContext = React.createContext<{
  cache: React.MutableRefObject<AccessCache>;
  subscribe: (fn: () => void) => () => void;
  refresh: () => Promise<void>;
} | null>(null);

export function EntitlementProvider({
  port,
  children,
}: {
  port: DataPort;
  children: React.ReactNode;
}): React.JSX.Element {
  const cache = React.useRef<AccessCache>({ row: null, settings: null, loading: true, error: null });
  const listeners = React.useRef(new Set<() => void>());
  const notify = React.useCallback(() => listeners.current.forEach((f) => f()), []);

  const refresh = React.useCallback(async () => {
    try {
      const [row, settings] = await Promise.all([port.userAccess(), port.appSettings()]);
      cache.current = { row, settings, loading: false, error: null };
    } catch (e) {
      // RLS_DENIED при отсутствии сессии — штатно: гость без прав.
      cache.current = { ...cache.current, loading: false, error: e };
    } finally {
      notify();
    }
  }, [port, notify]);

  React.useEffect(() => {
    void refresh();
    // ЕДИНСТВЕННЫЕ две realtime-подписки слоя доступа (АРХ-22).
    const un1 = port.subscribeUserAccess(() => void refresh());
    const un2 = port.subscribeAppSettings(() => void refresh());
    return () => {
      un1();
      un2();
    };
  }, [port, refresh]);

  const value = React.useMemo(
    () => ({
      cache,
      subscribe: (fn: () => void) => {
        listeners.current.add(fn);
        return () => listeners.current.delete(fn);
      },
      refresh,
    }),
    [refresh],
  );

  return React.createElement(CacheContext.Provider, { value }, children);
}

function useAccessSnapshot(): AccessCache & { refresh: () => Promise<void> } {
  const ctx = React.useContext(CacheContext);
  if (!ctx) throw new Error('useEntitlement вне <EntitlementProvider>');
  const [, force] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => ctx.subscribe(force), [ctx]);
  return { ...ctx.cache.current, refresh: ctx.refresh };
}

export interface EntitlementState {
  /** feature_key из словаря 14 ключей; undefined => только isPremium. */
  hasAccess: boolean;
  isPremium: boolean;
  loading: boolean;
  error: unknown;
  /** Для модалки апгрейда: navigate:e71?feature=<key> (ARX-26 action_hint). */
  gateHref: string;
}

export function useEntitlement(featureKey?: FeatureKey): EntitlementState {
  const { row, loading, error, refresh } = useAccessSnapshot();
  const hasAccess = !!row && (row.is_premium || (featureKey ? row.features.includes(featureKey) : false));
  return {
    hasAccess,
    isPremium: !!row?.is_premium,
    loading,
    error,
    gateHref: `e71?feature=${featureKey ?? 'premium_content'}`,
    refresh,
  } as EntitlementState;
}

/** Тумблер режима чата (АРХ-25): chat_mode из app_settings, переключение OTA без сборки. */
export function useChatMode(): { mode: 'realtime' | 'polling'; loading: boolean } {
  const { loading } = useAccessSnapshot();
  // REZ-09: колонки chat_mode в схеме R0 нет; режим задаётся сборкой (polling для демо-показа).
  return { mode: 'polling', loading };
}
