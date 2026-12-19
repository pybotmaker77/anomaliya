import { useCallback, useEffect, useState } from 'react';
import { Pagination } from '../components/Pagination';
import type { Row } from '../lib/supabase';
import { errText, from, fromCounted } from '../lib/supabase';
import { badgeColor, theme, ui } from '../lib/theme';
import type { JsonValue } from '@anomaliya/types';

const PAGE_SIZE = 50; // как в UsersPage: ровно 50 строк на страницу

/**
 * Строка таблицы `tens` + member_count.
 * Локальный интерфейс: колонки member_count нет в TensRow (schema.types.ts) —
 * считается на клиенте как число активных участников (ten_members.left_at is null).
 */
interface TenRowWithMemberCount extends Row<'tens'> {
  /** Не колонка БД: количество записей ten_members с left_at is null. */
  member_count: number;
}

/**
 * Запись ten_members + подтянутый пользователь (join users по user_id).
 * Локальный интерфейс: самого user_id/ten_id в TenMembersRow достаточно, но
 * display_name/phone — поля users, в типе строки ten_members их нет.
 */
interface TenMemberWithUser extends Row<'ten_members'> {
  /** Из join users по user_id. */
  display_name: string | null;
  /** Из join users по user_id. */
  phone: string | null;
}

function isJsonObject(v: JsonValue | undefined): v is { [k: string]: JsonValue } {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Defensive-парсинг target из challenges.rules (JsonValue[]).
 * Правила — массив объектов; ищем первый объект с полем target (строка или число).
 * Ничего подходящего / мусор в jsonb — пустая строка, страница не падает.
 */
function parseChallengeTarget(rules: JsonValue[] | null | undefined): string {
  if (!Array.isArray(rules)) return '';
  for (const rule of rules ?? []) {
    if (!isJsonObject(rule)) continue;
    const t = rule['target'];
    if (typeof t === 'string' && t.trim()) return t;
    if (typeof t === 'number') return String(t);
  }
  return '';
}

/** Простейшая полноэкранная модалка поверх Layout (без порталов и зависимостей). */
function Modal(props: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div
      onClick={props.onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '6vh 16px',
        zIndex: 50,
        fontFamily: theme.font,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          ...ui.card,
          width: 'min(720px, 100%)',
          maxHeight: '84vh',
          overflowY: 'auto',
          background: theme.panel,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 17, color: theme.text }}>{props.title}</h2>
          <button
            type="button"
            style={{ ...ui.btnGhost, marginLeft: 'auto', padding: '4px 10px' }}
            onClick={props.onClose}
          >
            ✕
          </button>
        </div>
        {props.children}
      </div>
    </div>
  );
}

/**
 * Десятки: таблица tens (name, captain, member_count, season_points) с пагинацией .range.
 * Клик по строке → модалка состава ten_members (left_at is null) c join users (ник/телефон).
 * Ниже — блок активных challenges (title + target из rules jsonb, парсинг defensive).
 */
export function TensPage() {
  const [rows, setRows] = useState<TenRowWithMemberCount[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [challenges, setChallenges] = useState<Array<Row<'challenges'>>>([]);

  const [selected, setSelected] = useState<TenRowWithMemberCount | null>(null);
  const [members, setMembers] = useState<TenMemberWithUser[]>([]);
  const [captain, setCaptain] = useState<Row<'users'> | null>(null);
  const [membersLoading, setMembersLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, count, error: qErr } = await fromCounted('tens')
        .order('season_points', { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (qErr) throw new Error(qErr.message);
      const tens = data ?? [];
      setTotal(count);

      // member_count: колонки нет в TensRow — считаем активные записи ten_members для страниц.
      const counts = new Map<string, number>();
      if (tens.length > 0) {
        const { data: memberRows, error: mErr } = await from('ten_members')
          .is('left_at', 'null')
          .in('ten_id', tens.map((t) => t.id));
        if (mErr) throw new Error(mErr.message);
        for (const m of memberRows ?? []) {
          counts.set(m.ten_id, (counts.get(m.ten_id) ?? 0) + 1);
        }
      }
      setRows(tens.map((t) => ({ ...t, member_count: counts.get(t.id) ?? 0 })));
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [page]);

  // Активные челленджи — грузятся один раз вместе со страницей.
  const loadChallenges = useCallback(async () => {
    try {
      const { data, error: qErr } = await from('challenges')
        .eq('status', 'active')
        .order('ends_at', { ascending: true });
      if (qErr) throw new Error(qErr.message);
      setChallenges(data ?? []);
    } catch (e) {
      setError(errText(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  async function openTen(ten: TenRowWithMemberCount) {
    setSelected(ten);
    setMembers([]);
    setCaptain(null);
    setMembersLoading(true);
    setError(null);
    try {
      // Состав: активные участники + join users по user_id (ник/телефон).
      const { data, error: mErr } = await from('ten_members')
        .eq('ten_id', ten.id)
        .is('left_at', 'null')
        .order('joined_at', { ascending: true });
      if (mErr) throw new Error(mErr.message);
      const raw = (data ?? []) as Array<Row<'ten_members'>>;
      const userIds = Array.from(new Set(raw.map((m) => m.user_id)));
      let usersById = new Map<string, Row<'users'>>();
      if (userIds.length > 0) {
        const { data: users, error: uErr } = await from('users').in('id', userIds);
        if (uErr) throw new Error(uErr.message);
        usersById = new Map((users ?? []).map((u) => [u.id, u]));
      }
      setMembers(
        raw.map((m) => ({
          ...m,
          display_name: usersById.get(m.user_id)?.display_name ?? null,
          phone: usersById.get(m.user_id)?.phone ?? null,
        })),
      );
      // Капитан десятки — из users по captain_user_id.
      if (ten.captain_user_id) {
        const cap = usersById.get(ten.captain_user_id) ?? null;
        if (cap) {
          setCaptain(cap);
        } else {
          const { data, error: cErr } = await from('users').eq('id', ten.captain_user_id).limit(1);
          if (cErr) throw new Error(cErr.message);
          setCaptain((data ?? [])[0] ?? null);
        }
      }
    } catch (e) {
      setError(errText(e));
    } finally {
      setMembersLoading(false);
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Десятки</h1>
      <p style={ui.subtitle}>
        tens · 50 строк на страницу · клик по строке — состав (ten_members + users)
      </p>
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
              <th style={ui.th}>Название</th>
              <th style={ui.th}>Капитан (captain_user_id)</th>
              <th style={ui.th}>Участников</th>
              <th style={ui.th}>Баллы сезона</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr
                key={t.id}
                onClick={() => void openTen(t)}
                style={{ cursor: 'pointer' }}
                title="Показать состав"
              >
                <td style={ui.td}>{t.name}</td>
                <td style={{ ...ui.td, color: theme.textMuted }}>
                  {t.captain_user_id ? t.captain_user_id.slice(0, 8) + '…' : '—'}
                </td>
                <td style={ui.td}>{t.member_count}</td>
                <td style={ui.td}>{t.season_points}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td style={{ ...ui.td, color: theme.textMuted }} colSpan={4}>
                  Нет данных
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />

      <h2 style={{ ...ui.h1, fontSize: 18, marginTop: 28 }}>Активные челленджи</h2>
      <div style={{ ...ui.card, padding: 0, overflowX: 'auto' }}>
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>Название</th>
              <th style={ui.th}>Цель (rules.target)</th>
              <th style={ui.th}>Статус</th>
              <th style={ui.th}>До</th>
            </tr>
          </thead>
          <tbody>
            {challenges.map((c) => (
              <tr key={c.id}>
                <td style={ui.td}>{c.title}</td>
                <td style={ui.td}>{parseChallengeTarget(c.rules) || '—'}</td>
                <td style={ui.td}>
                  <span style={{ ...ui.badge, color: badgeColor(c.status) }}>{c.status}</span>
                </td>
                <td style={{ ...ui.td, whiteSpace: 'nowrap' }}>
                  {new Date(c.ends_at).toLocaleDateString('ru-RU')}
                </td>
              </tr>
            ))}
            {challenges.length === 0 && (
              <tr>
                <td style={{ ...ui.td, color: theme.textMuted }} colSpan={4}>
                  Активных челленджей нет
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <Modal title={`Состав: ${selected.name}`} onClose={() => setSelected(null)}>
          {captain && (
            <p style={ui.muted}>
              Капитан: {captain.display_name} ({captain.phone})
            </p>
          )}
          {membersLoading && <p style={ui.muted}>Загрузка состава…</p>}
          {!membersLoading && (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>Ник</th>
                  <th style={ui.th}>Телефон</th>
                  <th style={ui.th}>Роль</th>
                  <th style={ui.th}>Баллы</th>
                  <th style={ui.th}>Вступил</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id}>
                    <td style={ui.td}>{m.display_name ?? '(пользователь удалён)'}</td>
                    <td style={{ ...ui.td, whiteSpace: 'nowrap' }}>{m.phone ?? '—'}</td>
                    <td style={ui.td}>
                      <span style={ui.badge}>{m.role}</span>
                    </td>
                    <td style={ui.td}>{m.personal_points}</td>
                    <td style={{ ...ui.td, whiteSpace: 'nowrap' }}>
                      {new Date(m.joined_at).toLocaleDateString('ru-RU')}
                    </td>
                  </tr>
                ))}
                {members.length === 0 && (
                  <tr>
                    <td style={{ ...ui.td, color: theme.textMuted }} colSpan={5}>
                      Активных участников нет
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </Modal>
      )}
    </div>
  );
}
