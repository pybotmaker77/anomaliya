import { NavLink, Outlet } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuth';
import { theme, ui } from '../lib/theme';

const NAV_ITEMS: Array<{ to: string; label: string }> = [
  { to: '/', label: 'Дашборд' },
  { to: '/users', label: 'Пользователи' },
  { to: '/moderation', label: 'Модерация постов' },
  { to: '/entitlements', label: 'Тарифы / подписки' },
  { to: '/contracts', label: 'Контракты' },
  { to: '/tens', label: 'Десятки' },
  { to: '/events', label: 'События' },
  { to: '/knowledge', label: 'База знаний' },
];

/** Общий каркас админки: боковое меню слева + контент справа. Тёмная тема — только цвета из theme. */
export function Layout() {
  const { email, signOut } = useAdminAuth();

  async function onSignOut() {
    await signOut();
    // Смена статуса на anon → RequireAdmin сам редиректит на /login.
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: theme.bg, fontFamily: theme.font }}>
      <aside
        style={{
          width: 240,
          flexShrink: 0,
          borderRight: `1px solid ${theme.border}`,
          background: theme.panel,
          padding: '20px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        <div style={{ padding: '0 12px 16px' }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: theme.text }}>АномалиЯ</div>
          <div style={{ fontSize: 12, color: theme.textMuted }}>админка · MVP</div>
        </div>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            style={({ isActive }) => ({
              display: 'block',
              padding: '10px 12px',
              borderRadius: 8,
              textDecoration: 'none',
              fontSize: 14,
              color: isActive ? theme.accentText : theme.textMuted,
              background: isActive ? theme.accent : 'transparent',
            })}
          >
            {item.label}
          </NavLink>
        ))}
        <div style={{ marginTop: 'auto' }}>
          {email && (
            <div
              title={email}
              style={{
                padding: '0 12px 8px',
                fontSize: 12,
                color: theme.textMuted,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {email}
            </div>
          )}
          <button
            type="button"
            onClick={onSignOut}
            style={{ ...ui.btnGhost, width: 'calc(100% - 24px)', margin: '0 12px' }}
          >
            Выйти
          </button>
          <div style={{ padding: '12px', fontSize: 11, color: theme.textMuted }}>
            ADM-EXCEPTION: supabase-js напрямую (см. src/lib/supabase.ts)
          </div>
        </div>
      </aside>
      <main style={{ flex: 1, minWidth: 0 }}>
        <Outlet />
      </main>
    </div>
  );
}
