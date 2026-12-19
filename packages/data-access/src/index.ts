/**
 * @anomaliya/data-access — порт доступа к данным и единственная точка контакта с BaaS.
 * Выше этого слоя Supabase не существует (ESLint no-restricted-imports, документ 04 §2.5).
 */
export type {
  DataPort,
  AuthPort,
  Page,
  DataError,
} from './port';
export { isRlsDenied } from './port';
export { normalizeError } from './errors';
export { FEATURE_KEYS, type FeatureKey, type ChatMode } from './types';
// Р1: все доменные и View-типы слоя данных одним флагом (ListingView, CalendarEventView, …)
export * from './types';
export type {
  AppSettings,
  BlogPost,
  ChatMessage,
  ChatSummary,
  CommunityProfile,
  IsoDateTime,
  Profile,
  UUID,
  UserAccessRow,
} from './types';

export { EntitlementProvider, useEntitlement, useChatMode, type EntitlementState } from './useEntitlement';
export {
  RealtimeProvider,
  useRealtimeLink,
  optimistic,
  backoffDelay,
  HEARTBEAT_MS,
  BACKOFF_CAP_MS,
  WATCHDOG_MS,
  POLLING_INTERVAL_MS,
  type LinkState,
  type RealtimeTransport,
} from './RealtimeProvider';

import type { DataPort } from './port';
import { createMockDataPort, setMockOnline } from './adapters/mock';
import { createSupabaseDataPort, isSupabaseConfigured } from './adapters/supabase/adapter';

export { createMockDataPort, setMockOnline };

let _port: DataPort | null = null;

/**
 * Фабрика порта: env задан → supabase-адаптер; пустой env → mock (запуск R0 без стенда).
 * Один экземпляр на приложение; провайдеры UI принимают его как пропс.
 */
export function createDataPort(): DataPort {
  _port ??= isSupabaseConfigured() ? createSupabaseDataPort() : createMockDataPort();
  return _port;
}

// --- Р1: доменные ext-модули волн Ф1 (моки вне канонического DataPort) ---
// Полный детерминированный barrel: одна группа, все ext-модули волн Ф1.
export * from './ext/calendar';
export * from './ext/subscriptions';
export * from './ext/business';
export * from './ext/projects';
export * from './ext/contracts';
export * from './ext/tens';
export * from './ext/knowledge';
export * from './ext/notifications';
export * from './ext/onboarding';
// Файл создаётся параллельно (владелец волны Ф1-storage); строку не удалять до его появления.
export * from './storage';
