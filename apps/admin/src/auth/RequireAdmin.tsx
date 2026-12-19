/**
 * Guard защищённых маршрутов админки:
 * - loading → спиннер (первичная проверка сессии ещё идёт);
 * - anon    → <Navigate to="/login"> с сохранением исходного адреса в state.from;
 * - admin   → рендер children (вложенные маршруты Layout через <Outlet/> не нужны —
 *             guard оборачивает элемент <Layout/> целиком).
 */
import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAdminAuth } from './AdminAuth';
import { theme } from '../lib/theme';

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { status } = useAdminAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: theme.bg,
          fontFamily: theme.font,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
        }}
      >
        <div
          aria-label="Загрузка…"
          style={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            border: `3px solid ${theme.border}`,
            borderTopColor: theme.accent,
            animation: 'anomaliya-spin 0.8s linear infinite',
          }}
        />
        {/* keyframes инжектим один раз inline-тегом: админка принципиально без CSS-файлов. */}
        <style>{`@keyframes anomaliya-spin { to { transform: rotate(360deg); } }`}</style>
        <div style={{ color: theme.textMuted, fontSize: 13 }}>Проверяем сессию…</div>
      </div>
    );
  }

  if (status === 'anon') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <>{children}</>;
}
