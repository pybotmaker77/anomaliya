import React from 'react';

import type { DataPort } from '@anomaliya/data-access';

/**
 * Порт данных из корня приложения (App.tsx → AppContext).
 * require() ленивый намеренно: разрывает цикл App→screens→hooks→App в Metro.
 */
export function useAppPort(): DataPort {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require('../../App') as { AppContext: React.Context<DataPort | null> };
  const port = React.useContext(mod.AppContext);
  if (!port) throw new Error('useAppPort вне <App>');
  return port;
}
