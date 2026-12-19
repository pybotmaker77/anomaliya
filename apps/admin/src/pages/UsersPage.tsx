import { useCallback, useEffect, useState } from 'react';
import { Pagination } from '../components/Pagination';
import type { Row } from '../lib/supabase';
import { errText, fromCounted, updateById } from '../lib/supabase';
import { badgeColor, theme, ui } from '../lib/theme';
import type { UserRole } from '@anomaliya/types';

const PAGE_SIZE = 50; // по требованию ТЗ: таблица ровно 50 строк на страницу
const ROLES: readonly UserRole[] = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'];

/**
 * Пользователи: таблица 50 строк на страницу (.range), поиск по phone (ilike-подстрока),
 * смена роли через select → update({ role_set }). Исключаем удалённых (deleted_at is null).
 */
export function UsersPage() {
  const [rows, setRows] = useState<Array<Row<'users'>>>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [phoneQuery, setPhoneQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Debounce поиска, чтобы не дёргать PostgREST на каждый символ.
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(phoneQuery.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [phoneQuery]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let query = fromCounted('users').is('deleted_at', 'null');
      if (debouncedQuery) {
        query = query.ilike('phone', `%${debouncedQuery}%`);
      }
      const { data, count, error: qErr } = await query
        .order('created_at', { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (qErr) throw new Error(qErr.message);
      setRows(data ?? []);
      setTotal(count);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeRole(user: Row<'users'>, role: UserRole) {
    setBusyId(user.id);
    setError(null);
    try {
      // role_set — массив ролей (varchar[] + CHECK role_set <@ ARRAY['R1'..'R6']).
      await updateById('users', user.id, { role_set: [role] });
      setRows((prev) => prev.map((u) => (u.id === user.id ? { ...u, role_set: [role] } : u)));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Пользователи</h1>
      <p style={ui.subtitle}>50 строк на страницу · поиск по телефону · смена роли (role_set)</p>
      {error && <div style={ui.error}>{error}</div>}

      <div style={ui.toolbar}>
        <input
          style={ui.input}
          placeholder="Поиск по phone, напр. +7900"
          value={phoneQuery}
          onChange={(e) => setPhoneQuery(e.target.value)}
        />
        <button type="button" style={ui.btnGhost} onClick={() => void load()} disabled={loading}>
          Обновить
        </button>
        {loading && <span style={ui.muted}>Загрузка…</span>}
      </div>

      <div style={{ ...ui.card, padding: 0, overflowX: 'auto' }}>
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Имя</th>
              <th style={ui.th}>Телефон</th>
              <th style={ui.th}>Статус</th>
              <th style={ui.th}>Роль (role_set)</th>
              <th style={ui.th}>Последний вход</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td style={ui.td}>{u.display_name}</td>
                <td style={{ ...ui.td, whiteSpace: 'nowrap' }}>{u.phone}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, color: badgeColor(u.status) }}>{u.status}</span>
                </td>
                <td style={ui.td}>
                  <select
                    style={ui.select}
                    value={u.role_set[0] ?? 'R1'}
                    disabled={busyId === u.id}
                    onChange={(e) => void changeRole(u, e.target.value as UserRole)}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  {u.role_set.length > 1 && <span style={{ ...ui.muted, marginLeft: 8 }}>+{u.role_set.length - 1}</span>}
                </td>
                <td style={{ ...ui.muted, ...ui.td }}>
                  {u.last_seen_at ? new Date(u.last_seen_at).toLocaleString('ru-RU') : '—'}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td style={{ ...ui.td, color: theme.textMuted }} colSpan={5}>
                  Ничего не найдено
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
