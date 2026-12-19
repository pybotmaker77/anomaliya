import React from 'react';

import type { DataError, DataPort } from '@anomaliya/data-access';
import type { ScreenPhase } from '@anomaliya/ui-kit';

/**
 * useAsyncResource — канон состояний загрузки экрана G-3 (ТЗ v2 логика A §0.3):
 * приоритет blocked > LOADING > ERROR_NETWORK > ERROR_SERVER > EMPTY > контент.
 * net_ok по 02b §0.2: probe сети + правило «запрос >15 с = неудачный».
 */
export interface AsyncResource<T> {
  phase: ScreenPhase;
  data: T | null;
  error: DataError | null;
  reload: () => void;
  /** Фоновое обновление: НЕ показывает LOADING поверх контента (для поллинга). */
  silentRefresh: () => void;
  /** Повтор последнего неудачного запроса без пересоздания экрана (G-3b). */
  retry: () => void;
}

export function useAsyncResource<T>(
  port: DataPort,
  load: (p: DataPort) => Promise<T>,
  opts: { emptyWhen?: (d: T) => boolean; deps?: unknown[] } = {},
): AsyncResource<T> {
  const [state, setState] = React.useState<{ phase: ScreenPhase; data: T | null; error: DataError | null }>({
    phase: 'loading',
    data: null,
    error: null,
  });
  const lastLoad = React.useRef(load);
  lastLoad.current = load;
  const generation = React.useRef(0);

  const run = React.useCallback((optsRun?: { silent?: boolean }) => {
    const silent = optsRun?.silent === true;
    const myGen = ++generation.current;
    setState((s) => ({ phase: silent && s.data !== null ? s.phase : 'loading', data: s.data, error: null }));
    (async () => {
      // net_ok: при недоступной сети сразу G-3b, не дожидаясь таймаута запроса.
      const online = await port.networkProbe().catch(() => false);
      if (!online) {
        if (myGen === generation.current)
          setState({ phase: 'errorNetwork', data: null, error: { kind: 'network', message: 'Нет соединения' } });
        return;
      }
      try {
        const data = await withTimeout(lastLoad.current(port), 15_000);
        if (myGen !== generation.current) return;
        const empty = opts.emptyWhen ? opts.emptyWhen(data) : false;
        setState({ phase: empty ? 'empty' : 'ready', data, error: null });
      } catch (e) {
        if (myGen !== generation.current) return;
        if (silent) return; // фоновый тик молчит: старый контент остаётся на экране
        const err = e as DataError;
        const phase: ScreenPhase = err.kind === 'network' ? 'errorNetwork' : 'errorServer';
        console.error('[screen]', err.message); // G-3c требует локальный лог
        setState({ phase, data: null, error: err });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [port]);

  React.useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, ...(opts.deps ?? [])]);

  return { ...state, reload: run, silentRefresh: () => run({ silent: true }), retry: run };
}

/** Запрос >15 с без ответа приравнивается к неудачному (предикат net_ok, 02b §0.2). */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject({ kind: 'network', message: 'Превышено время ожидания' } satisfies DataError), ms);
    p.then((v) => (clearTimeout(id), resolve(v))).catch((e) => (clearTimeout(id), reject(e)));
  });
}
