import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';

/**
 * RealtimeProvider — канон АРХ-21 (замечание ЗМ-02/РС-01, ответ на ТР-01 «тихий разрыв WS»):
 *  • heartbeat каждые 25 с;
 *  • reconnect экспоненциальным backoff с потолком 30 с + джиттер;
 *  • resume() при возврате приложения в foreground (AppState=active);
 *  • watchdog: нет событий 60 с при активных подписках → реконнект + тост «переподключение»;
 *  • подписки только активного экрана (subscribe/unsubscribe по фокусу навигации);
 *  • тумблер chat_mode=polling из app_settings (АРХ-25) — деградация без сборки (OTA):
 *    поллинг открытых диалогов каждые 3 с, доставка ≤ 6 с (норматив 07 §5.1).
 */

export const HEARTBEAT_MS = 25_000;
export const BACKOFF_BASE_MS = 1_000;
export const BACKOFF_CAP_MS = 30_000;
export const WATCHDOG_MS = 60_000;
export const POLLING_INTERVAL_MS = 3_000;

export interface RealtimeTransport {
  connect(): Promise<void>;
  disconnect(): void;
  /** Отправка heartbeat-события; бросает ошибку при мёртвом канале. */
  ping(): Promise<void>;
}

export type LinkState = 'connected' | 'reconnecting' | 'polling' | 'offline';

interface RealtimeCtx {
  linkState: LinkState;
  attempts: number;
  /** Регистрация активной подписки экрана (только активный экран, АРХ-21). */
  registerSubscription: (key: string, onPoll: () => void) => () => void;
}

const Ctx = React.createContext<RealtimeCtx | null>(null);

export function backoffDelay(attempt: number): number {
  const exp = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** attempt);
  return exp / 2 + Math.random() * (exp / 2); // full jitter
}

export function RealtimeProvider({
  transport,
  chatMode,
  children,
}: {
  transport: RealtimeTransport;
  chatMode: 'realtime' | 'polling';
  children: React.ReactNode;
}): React.JSX.Element {
  const [linkState, setLinkState] = React.useState<LinkState>('connected');
  const [attempts, setAttempts] = React.useState(0);
  const subs = React.useRef(new Map<string, () => void>());
  const lastEventAt = React.useRef(Date.now());
  const timers = React.useRef<{ hb?: ReturnType<typeof setInterval>; wd?: ReturnType<typeof setInterval>; poll?: ReturnType<typeof setInterval>; retry?: ReturnType<typeof setTimeout> }>({});
  const mounted = React.useRef(true);

  const clearAll = React.useCallback(() => {
    for (const t of Object.values(timers.current)) if (t) clearInterval(t as never), clearTimeout(t as never);
    timers.current = {};
  }, []);

  const startRealtime = React.useCallback(() => {
    clearAll();
    setLinkState('connected');
    setAttempts(0);
    // heartbeat: живой канал отвечает; таймаут/ошибка → реконнект.
    timers.current.hb = setInterval(async () => {
      try {
        await transport.ping();
        lastEventAt.current = Date.now();
      } catch {
        scheduleReconnect();
      }
    }, HEARTBEAT_MS);
    // watchdog: канал молчит 60 с при активных подписках → тихий разрыв.
    timers.current.wd = setInterval(() => {
      if (subs.current.size > 0 && Date.now() - lastEventAt.current > WATCHDOG_MS) {
        scheduleReconnect();
      }
    }, WATCHDOG_MS / 2);
    void transport.connect().catch(() => scheduleReconnect());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transport, clearAll]);

  const scheduleReconnect = React.useCallback(() => {
    if (!mounted.current) return;
    clearAll();
    transport.disconnect();
    setLinkState((s) => (s === 'polling' ? s : 'reconnecting'));
    setAttempts((a) => {
      const next = a + 1;
      timers.current.retry = setTimeout(() => {
        if (chatMode === 'polling') return; // в polling реконнект не нужен до переключения
        startRealtime();
      }, backoffDelay(next));
      return next;
    });
    // Тост «переподключение» — показывает слой уведомлений по переходу в 'reconnecting'.
  }, [transport, clearAll, startRealtime, chatMode]);

  const startPolling = React.useCallback(() => {
    clearAll();
    transport.disconnect();
    setLinkState('polling');
    // Поллинг только «открытых диалогов»: опрашиваем зарегистрированные подписки.
    timers.current.poll = setInterval(() => {
      subs.current.forEach((fn) => fn());
    }, POLLING_INTERVAL_MS);
  }, [transport, clearAll]);

  React.useEffect(() => {
    mounted.current = true;
    if (chatMode === 'polling') startPolling();
    else startRealtime();
    return () => {
      mounted.current = false;
      clearAll();
    };
  }, [chatMode, startRealtime, startPolling, clearAll]);

  // resume() на возврате из background (iOS убивает WS молча).
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (s: AppStateStatus) => {
      if (s === 'active' && chatMode === 'realtime') {
        void transport.ping().catch(() => scheduleReconnect());
      }
    });
    return () => sub.remove();
  }, [transport, scheduleReconnect, chatMode]);

  const value = React.useMemo<RealtimeCtx>(
    () => ({
      linkState,
      attempts,
      registerSubscription: (key, onPoll) => {
        subs.current.set(key, onPoll);
        return () => subs.current.delete(key);
      },
    }),
    [linkState, attempts],
  );

  return React.createElement(Ctx.Provider, { value }, children);
}

export function useRealtimeLink(): RealtimeCtx {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error('useRealtimeLink вне <RealtimeProvider>');
  return ctx;
}

/** Оптимистичный примитив АРХ-24: владение откатом у feature-хука, эхо дедупится по client_id. */
export async function optimistic<T>(
  applyLocal: () => void,
  commit: () => Promise<T>,
  rollback: () => void,
): Promise<T> {
  applyLocal();
  try {
    return await commit();
  } catch (e) {
    rollback();
    throw e;
  }
}
