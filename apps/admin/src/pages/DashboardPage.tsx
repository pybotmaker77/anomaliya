import { useEffect, useState } from 'react';
import { countSeed, errText } from '../lib/supabase';
import { theme, ui } from '../lib/theme';

interface Counter {
  label: string;
  value: number | null;
}

/**
 * Дашборд MVP: счётчики seeded-данных демо-контура.
 * Канон запроса: .select('*', { count: 'exact' }).eq('is_seed', true) — см. countSeed().
 */
export function DashboardPage() {
  const [counters, setCounters] = useState<Counter[]>([
    { label: 'Пользователи (users)', value: null },
    { label: 'Посты (blog_posts)', value: null },
    { label: 'Контракты (contracts)', value: null },
    { label: 'События (events_calendar)', value: null },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    Promise.all([countSeed('users'), countSeed('blog_posts'), countSeed('contracts'), countSeed('events_calendar')])
      .then((values) => {
        if (!alive) return;
        setCounters((prev) => prev.map((c, i) => ({ ...c, value: values[i] ?? null })));
      })
      .catch((e) => alive && setError(errText(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Дашборд</h1>
      <p style={ui.subtitle}>Счётчики по demo-сиду (is_seed = true)</p>
      {error && <div style={ui.error}>{error}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        {counters.map((c) => (
          <div key={c.label} style={ui.card}>
            <div style={{ fontSize: 13, color: theme.textMuted, marginBottom: 8 }}>{c.label}</div>
            <div style={{ fontSize: 32, fontWeight: 700, color: theme.text }}>
              {loading ? '…' : c.value == null ? '—' : c.value.toLocaleString('ru-RU')}
            </div>
          </div>
        ))}
      </div>
      {loading && <p style={{ ...ui.muted, marginTop: 16 }}>Загрузка счётчиков…</p>}
    </div>
  );
}
