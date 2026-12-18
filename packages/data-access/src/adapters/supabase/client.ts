import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Единственное место в монорепе, где существует Supabase (ESLint no-restricted-imports):
 * env читается здесь; выше слоя ключей BaaS не видно (порт под замену, документ 04 §2.5).
 *
 * ЗАГЛУШКА R0: URL/anon key могут быть пустыми — тогда приложение работает на mock-адаптере
 * (см. index.ts → createDataPort). Реальные значения даёт EXPO_PUBLIC_SUPABASE_URL/ANON_KEY.
 */
const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
const SUPABASE_ANON_KEY = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

export const isSupabaseConfigured = (): boolean =>
  // Демо-режим R0: EXPO_PUBLIC_FORCE_MOCK=1 включает встроенные демо-данные (офлайн-витрина).
  (process.env.EXPO_PUBLIC_FORCE_MOCK ?? '').trim() !== '1' &&
  SUPABASE_URL.startsWith('http') && SUPABASE_ANON_KEY.length > 20;

let _client: SupabaseClient | null = null;

/** Экспорт только для внутренностей data-access: наружу отдаём DataPort, не клиент. */
export function supabase(): SupabaseClient {
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      realtime: { params: { eventsPerSecond: 10 } },
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return _client;
}
