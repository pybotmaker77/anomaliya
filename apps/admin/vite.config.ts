import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Каталог пакета (apps/admin), а не process.cwd(): pnpm --filter может стартовать из корня репо.
  const appDir = fileURLToPath(new URL('.', import.meta.url));
  const env = loadEnv(mode, appDir, 'VITE_');
  return {
    plugins: [react()],
    server: { port: 5175 },
    // packages/types пока без package.json: типы схемы берём прямым алиасом на исходник.
    resolve: {
      alias: {
        '@anomaliya/types': fileURLToPath(new URL('../../packages/types/src/schema.types.ts', import.meta.url)),
      },
    },
    // Код админки читает env через process.env.VITE_* (как в data-access через EXPO_PUBLIC_*),
    // поэтому собираем значения в браузерный объект process.env на этапе сборки.
    define: {
      'process.env.VITE_SUPABASE_URL': JSON.stringify(env.VITE_SUPABASE_URL ?? ''),
      'process.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(env.VITE_SUPABASE_ANON_KEY ?? ''),
    },
  };
});
