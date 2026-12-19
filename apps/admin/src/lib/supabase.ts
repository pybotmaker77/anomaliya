/**
 * ADM-EXCEPTION: админка обращается к Supabase напрямую, в обход порта @anomaliya/data-access.
 * Осознанное исключение из правила монорепо «supabase только в packages/data-access»
 * (по правилу единственное место с Supabase — packages/data-access/src/adapters/supabase/client.ts).
 * Причина: MVP-админке нужны прямые count/range/update-запросы по Row-типам схемы без разрастания
 * общего порта; для мобильного приложения (@anomaliya/mobile) правило остаётся в силе.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
// Типы схемы — единственный импорт из packages/types (type-only, рантайм-связи нет).
import type { DatabaseTables, TableName } from '@anomaliya/types';

const url = (process.env.VITE_SUPABASE_URL ?? '').trim();
const anonKey = (process.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

/**
 * Проверка env с понятной ошибкой. Возвращаем строку вместо throw на уровне модуля,
 * чтобы App мог показать человекочитаемый экран настройки вместо белого экрана.
 */
export function getEnvError(): string | null {
  if (!url.startsWith('http')) {
    return (
      'Не задан VITE_SUPABASE_URL: ожидается адрес вида https://<project>.supabase.co. ' +
      'Скопируйте apps/admin/.env.example в apps/admin/.env.local и заполните переменные.'
    );
  }
  if (anonKey.length < 20) {
    return (
      'Не задан VITE_SUPABASE_ANON_KEY (пустой или короче 20 символов). ' +
      'Заполните VITE_SUPABASE_ANON_KEY в apps/admin/.env.local (public anon-ключ проекта).'
    );
  }
  return null;
}

let _client: SupabaseClient | null = null;

function ensureClient(): SupabaseClient {
  const envError = getEnvError();
  if (envError) throw new Error(`[admin] ${envError}`);
  if (!_client) {
    _client = createClient(url, anonKey);
  }
  return _client;
}

export function getSupabase(): SupabaseClient {
  return ensureClient();
}

/**
 * Сырой SupabaseClient именованным экспортом — нужен для авторизации оператора
 * (src/auth/AdminAuth.tsx: supabase.auth.getSession()/onAuthStateChange/signInWithPassword/signOut).
 * Это тот же ленивый синглтон, что и getSupabase(): отложен через Proxy, чтобы при
 * незаполненном env бандл не падал на импорте (main.tsx показывает экран настройки env),
 * а обращение к клиенту бросало человекочитаемую ошибку `[admin] ...`.
 */
export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = ensureClient() as unknown as Record<string | symbol, unknown>;
    const value = Reflect.get(client, prop);
    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(client) : value;
  },
});

export type Row<T extends TableName> = DatabaseTables[T];

export interface QueryError {
  message: string;
  code?: string;
  details?: string | null;
}

export interface QueryResult<T> {
  data: T[] | null;
  error: QueryError | null;
  /** Заполняется при count: 'exact'. */
  count: number | null;
}

/**
 * Минимальный типизированный фасад над PostgrestFilterBuilder: сохраняет тип строки таблицы
 * и позволяет цепочкой писать .eq/.order/.range до await (builder — thenable).
 */
export interface Query<T> extends Promise<QueryResult<T>> {
  eq(column: string, value: string): Query<T>;
  neq(column: string, value: string): Query<T>;
  in(column: string, values: readonly string[]): Query<T>;
  like(column: string, pattern: string): Query<T>;
  ilike(column: string, pattern: string): Query<T>;
  gte(column: string, value: string): Query<T>;
  lte(column: string, value: string): Query<T>;
  /** PostgREST `is.<value>` — точное сравнение с null/true/false. */
  is(column: string, value: 'null' | 'not.null' | 'true' | 'false'): Query<T>;
  or(filter: string): Query<T>;
  order(column: string, opts?: { ascending?: boolean }): Query<T>;
  limit(count: number): Query<T>;
  /** Пагинация окном [from..to] включительно. */
  range(from: number, to: number): Query<T>;
}

/** Точка входа вместо `getSupabase().from(name)`: имя таблицы здесь превращается в тип строки. */
export function from<T extends TableName>(table: T): Query<Row<T>> {
  // select('*') обязателен сразу: дальше навешиваются .eq/.range на этот же builder.
  return getSupabase()
    .from(table as string)
    .select('*') as unknown as Query<Row<T>>;
}

/** То же, что from(), но с точным счётчиком для пагинации: select('*', { count: 'exact' }). */
export function fromCounted<T extends TableName>(table: T): Query<Row<T>> {
  return getSupabase()
    .from(table as string)
    .select('*', { count: 'exact' }) as unknown as Query<Row<T>>;
}

/**
 * Счётчик seeded-строк таблицы (демо-контур): ровно
 * `.select('*', { count: 'exact' }).eq('is_seed', true)` по канону дашборда.
 */
export async function countSeed(table: TableName): Promise<number> {
  const { count, error } = await getSupabase()
    .from(table as string)
    .select('*', { count: 'exact' })
    .eq('is_seed', true);
  if (error) throw new Error(`${table}: ${error.message}`);
  return count ?? 0;
}

/** Точечный update строки по id (все таблицы наследуют RowBase.id). */
export async function updateById<T extends TableName>(
  table: T,
  id: string,
  patch: Partial<Row<T>>,
): Promise<void> {
  const { error } = await getSupabase()
    .from(table as string)
    .update(patch as Record<string, unknown>)
    .eq('id', id);
  if (error) throw new Error(`${table}: ${error.message}`);
}

/**
 * Вставка строки (forms на страницах Events/Knowledge): insert(...).select().single().
 * Значения — Partial<Row<T>>: NOT NULL-колонки без DB-default обязан передать вызывающий.
 */
export async function insertRow<T extends TableName>(
  table: T,
  values: Partial<Row<T>>,
): Promise<Row<T>> {
  const { data, error } = await getSupabase()
    .from(table as string)
    .insert(values as Record<string, unknown>)
    .select()
    .single();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as unknown as Row<T>;
}

/** Приводит ошибку запроса/throw к человекочитаемой строке для баннера на странице. */
export function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}
