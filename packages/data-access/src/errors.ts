import type { DataError } from './port';

/**
 * Нормализация отказов BaaS в канон АРХ-26:
 * Postgres RAISE EXCEPTION ERRCODE='42501', MESSAGE=json {code, reason, feature_key, action_hint}.
 * Клиент по `reason` рисует состояние (баннер KYC / модалка апгрейда / «нет доступа»),
 * а не toast «ошибка».
 */
export function normalizeError(raw: unknown): DataError {
  const err = raw as { message?: string; code?: string; details?: string; hint?: string } | null;
  const message = err?.message ?? 'Неизвестная ошибка';

  if (err?.code === '42501') {
    const payload = tryParseJson(err.message) ?? tryParseJson(err.details);
    return {
      kind: 'rls_denied',
      code: typeof payload?.code === 'string' ? payload.code : 'RLS_DENIED',
      reason: typeof payload?.reason === 'string' ? payload.reason : undefined,
      featureKey: typeof payload?.feature_key === 'string' ? payload.feature_key : undefined,
      actionHint: typeof payload?.action_hint === 'string' ? payload.action_hint : undefined,
      message: 'Недостаточно прав для этого действия',
    };
  }

  // Сетевые сбои supabase-js приходят как TypeError/FetchError без кода.
  if (raw instanceof TypeError || /failed to fetch|network/i.test(message)) {
    return { kind: 'network', message: 'Нет соединения' };
  }

  return { kind: 'server', message: friendlyServerText(message) };
}

/** Без технических деталей пользователю (G-3c). */
function friendlyServerText(message: string): string {
  if (/rate limit/i.test(message)) return 'Слишком много запросов, попробуйте через минуту';
  if (/timeout/i.test(message)) return 'Сервер не успел ответить';
  return 'Сервис временно недоступен';
}

function tryParseJson(s: string | undefined): Record<string, unknown> | null {
  if (!s) return null;
  try {
    const v = JSON.parse(s);
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
