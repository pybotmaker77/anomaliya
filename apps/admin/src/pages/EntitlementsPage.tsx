import { useCallback, useEffect, useState } from 'react';
import { Pagination } from '../components/Pagination';
import type { Row } from '../lib/supabase';
import { errText, fromCounted, updateById } from '../lib/supabase';
import { badgeColor, theme, ui } from '../lib/theme';

const PAGE_SIZE = 25;

/** yyyy-mm-dd для input[type=date] из ISO-строки или от текущей даты. */
function toDateInputValue(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  return d.toISOString().slice(0, 10);
}

/** Прибавить 30 дней к дате yyyy-mm-dd → ISO-строка с временем конца суток UTC. */
function plus30Days(dateValue: string): string {
  const d = new Date(`${dateValue}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 30);
  return d.toISOString();
}

/**
 * Тарифы / подписки: таблица entitlements.
 * Продление: input[type=date] + кнопка «+30 дней» → update({ expires_at }).
 */
export function EntitlementsPage() {
  const [rows, setRows] = useState<Array<Row<'entitlements'>>>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired' | 'revoked'>('active');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dates, setDates] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let query = fromCounted('entitlements');
      if (statusFilter !== 'all') query = query.eq('status', statusFilter);
      const { data, count, error: qErr } = await query
        .order('expires_at', { ascending: true })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (qErr) throw new Error(qErr.message);
      setRows(data ?? []);
      setTotal(count);
      setDates(Object.fromEntries((data ?? []).map((r) => [r.id, toDateInputValue(r.expires_at)])));
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function extend(ent: Row<'entitlements'>, mode: 'picked' | 'plus30') {
    setBusyId(ent.id);
    setError(null);
    try {
      const base = dates[ent.id] ?? toDateInputValue(ent.expires_at);
      const newExpiresAt = mode === 'plus30' ? plus30Days(base) : `${base}T23:59:59Z`;
      await updateById('entitlements', ent.id, {
        expires_at: newExpiresAt,
        // Продление админкой возвращает запись в активный статус.
        status: 'active',
      });
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Тарифы / подписки</h1>
      <p style={ui.subtitle}>Entitlements · продление expires_at датой из input или +30 дней</p>
      {error && <div style={ui.error}>{error}</div>}

      <div style={ui.toolbar}>
        <select style={ui.select} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as typeof statusFilter); setPage(0); }}>
          <option value="active">status: active</option>
          <option value="expired">status: expired</option>
          <option value="revoked">status: revoked</option>
          <option value="all">status: все</option>
        </select>
        <button type="button" style={ui.btnGhost} onClick={() => void load()} disabled={loading}>
          Обновить
        </button>
        {loading && <span style={ui.muted}>Загрузка…</span>}
      </div>

      <div style={{ ...ui.card, padding: 0, overflowX: 'auto' }}>
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>user_id</th>
              <th style={ui.th}>kind</th>
              <th style={ui.th}>статус</th>
              <th style={ui.th}>feature_keys</th>
              <th style={ui.th}>expires_at</th>
              <th style={ui.th}>продление</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={{ ...ui.td, fontFamily: 'monospace', fontSize: 12 }}>{r.user_id.slice(0, 8)}…</td>
                <td style={ui.td}>{r.kind}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, color: badgeColor(r.status) }}>{r.status}</span>
                </td>
                <td style={{ ...ui.muted, ...ui.td }}>{r.feature_keys.join(', ') || '—'}</td>
                <td style={{ ...ui.td, whiteSpace: 'nowrap' }}>
                  {r.expires_at ? new Date(r.expires_at).toLocaleDateString('ru-RU') : 'бессрочно'}
                </td>
                <td style={ui.td}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="date"
                      style={ui.input}
                      value={dates[r.id] ?? ''}
                      onChange={(e) => setDates((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    />
                    <button type="button" style={ui.btn} disabled={busyId === r.id} onClick={() => void extend(r, 'picked')}>
                      Применить
                    </button>
                    <button
                      type="button"
                      style={ui.btnGhost}
                      disabled={busyId === r.id}
                      onClick={() => void extend(r, 'plus30')}
                    >
                      +30 дней
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td style={{ ...ui.td, color: theme.textMuted }} colSpan={6}>
                  Нет записей
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
    </div>
  );
}
