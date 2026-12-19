import { useCallback, useEffect, useState } from 'react';
import type { Row } from '../lib/supabase';
import { errText, fromCounted, insertRow, updateById } from '../lib/supabase';
import { badgeColor, theme, ui } from '../lib/theme';
import type { EventsCalendarRow } from '@anomaliya/types';

type EventType = EventsCalendarRow['type'];
const EVENT_TYPES: readonly EventType[] = ['meeting', 'call', 'dinner', 'event', 'deadline', 'challenge'];

/** Фильтр статуса: обычное событие — cancelled_at is null, отменённое — not.null. */
type StatusFilter = 'all' | 'active' | 'cancelled';

/** datetime-local → ISO для колонки timestamptz; пустая строка → null. */
function toIso(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Календарь событий (events_calendar): список с фильтром по типу и статусу,
 * создание формы (title, starts_at/ends_at datetime-local, type, location) → insert,
 * отмена — update cancelled_at = now (с window.confirm).
 */
export function EventsPage() {
  const [rows, setRows] = useState<Array<Row<'events_calendar'>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<'all' | EventType>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Форма создания. owner_id обязателен схемой (EventsCalendarRow.owner_id: string, NOT NULL,
  // FK на users) — в задании поля формы не перечислены для него, но без него insert
  // отклоняется БД, поэтому поле добавлено отдельным инпутом.
  const [fTitle, setFTitle] = useState('');
  const [fStartsAt, setFStartsAt] = useState('');
  const [fEndsAt, setFEndsAt] = useState('');
  const [fType, setFType] = useState<EventType>('meeting');
  const [fLocation, setFLocation] = useState('');
  const [fOwnerId, setFOwnerId] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let query = fromCounted('events_calendar');
      if (typeFilter !== 'all') query = query.eq('type', typeFilter);
      if (statusFilter === 'active') query = query.is('cancelled_at', 'null');
      if (statusFilter === 'cancelled') query = query.is('cancelled_at', 'not.null');
      const { data, error: qErr } = await query
        .order('starts_at', { ascending: false })
        .limit(200);
      if (qErr) throw new Error(qErr.message);
      setRows(data ?? []);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createEvent() {
    setError(null);
    const startsAt = toIso(fStartsAt);
    if (!fTitle.trim() || !startsAt || !fOwnerId.trim()) {
      setError('Заполните title, starts_at и owner_id (обязательны схемой)');
      return;
    }
    setSaving(true);
    try {
      await insertRow('events_calendar', {
        owner_id: fOwnerId.trim(),
        title: fTitle.trim(),
        type: fType,
        starts_at: startsAt,
        ends_at: toIso(fEndsAt),
        location: fLocation.trim() || null,
      });
      setFTitle('');
      setFStartsAt('');
      setFEndsAt('');
      setFLocation('');
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  }

  async function cancelEvent(ev: Row<'events_calendar'>) {
    if (!window.confirm(`Отменить событие «${ev.title}»?`)) return;
    setError(null);
    try {
      await updateById('events_calendar', ev.id, { cancelled_at: new Date().toISOString() });
      setRows((prev) =>
        prev.map((r) => (r.id === ev.id ? { ...r, cancelled_at: new Date().toISOString() } : r)),
      );
    } catch (e) {
      setError(errText(e));
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>События</h1>
      <p style={ui.subtitle}>
        events_calendar · фильтр по типу и статусу · отмена = cancelled_at (подтверждение)
      </p>
      {error && <div style={ui.error}>{error}</div>}

      <div style={ui.toolbar}>
        <select
          style={ui.select}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | EventType)}
        >
          <option value="all">Все типы</option>
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          style={ui.select}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
        >
          <option value="all">Все статусы</option>
          <option value="active">Обычные</option>
          <option value="cancelled">Отменённые</option>
        </select>
        <button type="button" style={ui.btnGhost} onClick={() => void load()} disabled={loading}>
          Обновить
        </button>
        {loading && <span style={ui.muted}>Загрузка…</span>}
      </div>

      <div style={{ ...ui.card, marginBottom: 20 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 16, color: theme.text }}>Новое событие</h2>
        <div style={{ ...ui.toolbar, marginBottom: 0 }}>
          <input
            style={ui.input}
            placeholder="title"
            value={fTitle}
            onChange={(e) => setFTitle(e.target.value)}
          />
          <label style={ui.muted}>
            начало{' '}
            <input
              style={ui.input}
              type="datetime-local"
              value={fStartsAt}
              onChange={(e) => setFStartsAt(e.target.value)}
            />
          </label>
          <label style={ui.muted}>
            конец{' '}
            <input
              style={ui.input}
              type="datetime-local"
              value={fEndsAt}
              onChange={(e) => setFEndsAt(e.target.value)}
            />
          </label>
          <select style={ui.select} value={fType} onChange={(e) => setFType(e.target.value as EventType)}>
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            style={ui.input}
            placeholder="location"
            value={fLocation}
            onChange={(e) => setFLocation(e.target.value)}
          />
          <input
            style={ui.input}
            placeholder="owner_id (uuid пользователя)"
            value={fOwnerId}
            onChange={(e) => setFOwnerId(e.target.value)}
          />
          <button type="button" style={ui.btn} onClick={() => void createEvent()} disabled={saving}>
            {saving ? 'Создание…' : 'Создать'}
          </button>
        </div>
      </div>

      <div style={{ ...ui.card, padding: 0, overflowX: 'auto' }}>
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Название</th>
              <th style={ui.th}>Тип</th>
              <th style={ui.th}>Начало</th>
              <th style={ui.th}>Конец</th>
              <th style={ui.th}>Место</th>
              <th style={ui.th}>Статус</th>
              <th style={ui.th}>Действия</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((ev) => {
              const cancelled = ev.cancelled_at !== null;
              return (
                <tr key={ev.id}>
                  <td style={ui.td}>{ev.title}</td>
                  <td style={ui.td}>
                    <span style={ui.badge}>{ev.type}</span>
                  </td>
                  <td style={{ ...ui.td, whiteSpace: 'nowrap' }}>
                    {new Date(ev.starts_at).toLocaleString('ru-RU')}
                  </td>
                  <td style={{ ...ui.td, whiteSpace: 'nowrap' }}>
                    {ev.ends_at ? new Date(ev.ends_at).toLocaleString('ru-RU') : '—'}
                  </td>
                  <td style={ui.td}>{ev.location ?? '—'}</td>
                  <td style={ui.td}>
                    <span style={{ ...ui.badge, color: badgeColor(cancelled ? 'removed' : 'active') }}>
                      {cancelled ? 'отменено' : 'обычное'}
                    </span>
                  </td>
                  <td style={ui.td}>
                    {!cancelled && (
                      <button type="button" style={ui.btnDanger} onClick={() => void cancelEvent(ev)}>
                        Отменить
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {!loading && rows.length === 0 && (
              <tr>
                <td style={{ ...ui.td, color: theme.textMuted }} colSpan={7}>
                  Событий нет
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
