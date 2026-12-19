import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pagination } from '../components/Pagination';
import type { Row } from '../lib/supabase';
import { errText, fromCounted } from '../lib/supabase';
import { badgeColor, theme, ui } from '../lib/theme';

const PAGE_SIZE = 25;

function fmtMoney(n: number): string {
  return n.toLocaleString('ru-RU');
}

/** Контракты: список с пагинацией .range; клик по строке → детали /contracts/:id. */
export function ContractsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Array<Row<'contracts'>>>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, count, error: qErr } = await fromCounted('contracts')
        .order('due_date', { ascending: true })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (qErr) throw new Error(qErr.message);
      setRows(data ?? []);
      setTotal(count);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Контракты</h1>
      <p style={ui.subtitle}>Клик по строке — детали контракта</p>
      {error && <div style={ui.error}>{error}</div>}

      <div style={ui.toolbar}>
        <button type="button" style={ui.btnGhost} onClick={() => void load()} disabled={loading}>
          Обновить
        </button>
        {loading && <span style={ui.muted}>Загрузка…</span>}
      </div>

      <div style={{ ...ui.card, padding: 0, overflowX: 'auto' }}>
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Код</th>
              <th style={ui.th}>Сумма</th>
              <th style={ui.th}>Срок</th>
              <th style={ui.th}>Ставка</th>
              <th style={ui.th}>К выплате</th>
              <th style={ui.th}>Due</th>
              <th style={ui.th}>Статус</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr
                key={c.id}
                onClick={() => navigate(`/contracts/${c.id}`)}
                style={{ cursor: 'pointer' }}
                title="Открыть детали"
              >
                <td style={{ ...ui.td, fontWeight: 600 }}>{c.code}</td>
                <td style={ui.td}>{fmtMoney(c.amount)} ₽</td>
                <td style={ui.td}>{c.term_days} дн.</td>
                <td style={ui.td}>{c.rate_pct}%</td>
                <td style={ui.td}>{fmtMoney(c.total_due)} ₽</td>
                <td style={ui.td}>{new Date(c.due_date).toLocaleDateString('ru-RU')}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, color: badgeColor(c.status) }}>{c.status}</span>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td style={{ ...ui.td, color: '#9A9AAE' }} colSpan={7}>
                  Нет контрактов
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
