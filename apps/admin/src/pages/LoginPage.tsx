/**
 * Экран входа оператора админки: email + password через Supabase Auth
 * (signInWithPassword в AdminAuth). Ошибка — инлайн-баннер над кнопкой, без алертов.
 * Стиль — только цвета/стили из lib/theme.
 */
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAdminAuth } from '../auth/AdminAuth';
import { theme, ui } from '../lib/theme';

export function LoginPage() {
  const { signIn, status } = useAdminAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    const err = await signIn(email, password);
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    // Успешный вход: статус станет admin и ниже сработает Navigate на исходный адрес.
  }

  // Уже авторизован (или только что вошёл) — уходим на страницу, откуда пришли, либо на дашборд.
  if (status === 'admin') {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from} replace />;
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: theme.bg,
        fontFamily: theme.font,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <form
        onSubmit={onSubmit}
        style={{ ...ui.card, width: 380, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: theme.text }}>АномалиЯ</div>
          <div style={{ fontSize: 13, color: theme.textMuted, marginBottom: 8 }}>
            вход оператора админки
          </div>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: theme.textMuted }}>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            required
            style={{ ...ui.input, minWidth: 0, width: '100%', boxSizing: 'border-box' }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: theme.textMuted }}>
          Пароль
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            style={{ ...ui.input, minWidth: 0, width: '100%', boxSizing: 'border-box' }}
          />
        </label>

        {error && (
          <div role="alert" style={{ ...ui.error, margin: 0 }}>
            {error}
          </div>
        )}

        <button type="submit" style={{ ...ui.btn, opacity: busy ? 0.7 : 1 }} disabled={busy}>
          {busy ? 'Входим…' : 'Войти'}
        </button>
      </form>
    </div>
  );
}
