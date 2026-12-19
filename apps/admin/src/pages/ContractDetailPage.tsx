import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Row } from '../lib/supabase';
import { errText, from } from '../lib/supabase';
import { badgeColor, theme, ui } from '../lib/theme';

/** Детали контракта по клику из списка: /contracts/:id. */
export function ContractDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [contract, setContract] = useState<Row<'contracts'> | null>(null);
  const [events, setEvents] = useState<Array<Row<'contract_events'>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setLoading(true);
    setError(null);
    Promise.all([from('contracts').eq('id', id), from('contract_events').eq('contract_id', id).order('event_date')])
      .then(([cRes, eRes]) => {
        if (!alive) return;
        if (cRes.error) throw new Error(cRes.error.message);
        if (eRes.error) throw new Error(eRes.error.message);
        setContract((cRes.data ?? [])[0] ?? null);
        setEvents(eRes.data ?? []);
      })
      .catch((e) => alive && setError(errText(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id]);

  if (loading) return <div style={ui.page}><p style={ui.muted}>Загрузка контракта…</p></div>;
  if (error) return <div style={ui.page}><div style={ui.error}>{error}</div><Link to="/contracts" style={{ color: theme.accent }}>← К списку контрактов</Link></div>;
  if (!contract) return <div style={ui.page}><p style={ui.muted}>Контракт не найден.</p><Link to="/contracts" style={{ color: theme.accent }}>← К списку</Link></div>;

  const field = (label: string, value: ReactNode) => (
    <div style={{ display: 'flex', gap: 12, padding: '8px 0', borderBottom: `1px solid ${theme.border}` }}>
      <div style={{ width: 220, flexShrink: 0, color: theme.textMuted, fontSize: 13 }}>{label}</div>
      <div style={{ color: theme.text, fontSize: 14 }}>{value ?? '—'}</div>
    </div>
  );

  return (
    <div style={ui.page}>
      <p style={{ margin: '0 0 8px' }}>
        <Link to="/contracts" style={{ color: theme.accent, textDecoration: 'none', fontSize: 13 }}>
          ← Все контракты
        </Link>
      </p>
      <h1 style={ui.h1}>
        Контракт {contract.code}{' '}
        <span style={{ ...ui.badge, color: badgeColor(contract.status), verticalAlign: 'middle' }}>{contract.status}</span>
      </h1>
      <p style={ui.subtitle}>id: {contract.id}</p>
      {error && <div style={ui.error}>{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16 }}>
        <div style={ui.card}>
          <h2 style={{ ...ui.h1, fontSize: 16, marginBottom: 12 }}>Условия займа</h2>
          {field('Сумма', `${contract.amount.toLocaleString('ru-RU')} ₽`)}
          {field('Срок', `${contract.term_days} дн.`)}
          {field('Ставка', `${contract.rate_pct}%`)}
          {field('Переплата', `${contract.overpay.toLocaleString('ru-RU')} ₽`)}
          {field('К выплате', `${contract.total_due.toLocaleString('ru-RU')} ₽`)}
          {field('График', contract.schedule === 'monthly' ? 'ежемесячно' : 'в конце срока')}
          {field('Цель', contract.purpose)}
          {field('Условия', contract.conditions)}
          {field('Обеспечение', `${contract.collateral_type}${contract.collateral_detail ? ` — ${contract.collateral_detail}` : ''}`)}
          {field('Дата возврата', new Date(contract.due_date).toLocaleDateString('ru-RU'))}
          {field('Публичный', contract.is_public ? 'да' : 'нет')}
        </div>

        <div style={ui.card}>
          <h2 style={{ ...ui.h1, fontSize: 16, marginBottom: 12 }}>Стороны и подписание</h2>
          {field('Заемщик (borrower_id)', <code style={{ fontSize: 12 }}>{contract.borrower_id}</code>)}
          {field('Заимодавец (lender_id)', contract.lender_id ? <code style={{ fontSize: 12 }}>{contract.lender_id}</code> : '—')}
          {field('Поручитель (guarantor_id)', contract.guarantor_id ? <code style={{ fontSize: 12 }}>{contract.guarantor_id}</code> : '—')}
          {field('Подписал заемщик', contract.signed_at_borrower ? new Date(contract.signed_at_borrower).toLocaleString('ru-RU') : 'не подписано')}
          {field('Подписал заимодавец', contract.signed_at_lender ? new Date(contract.signed_at_lender).toLocaleString('ru-RU') : 'не подписано')}
          {field('Рейтинг заемщика', contract.borrower_rating ?? '—')}
          {field('Опубликован', contract.published_at ? new Date(contract.published_at).toLocaleString('ru-RU') : '—')}
        </div>
      </div>

      <div style={{ ...ui.card, marginTop: 16 }}>
        <h2 style={{ ...ui.h1, fontSize: 16, marginBottom: 12 }}>История статусов (contract_events)</h2>
        {events.length === 0 && <p style={ui.muted}>Событий нет.</p>}
        {events.map((ev) => (
          <div key={ev.id} style={{ display: 'flex', gap: 12, padding: '6px 0', alignItems: 'baseline' }}>
            <span style={ui.muted}>{new Date(ev.event_date).toLocaleString('ru-RU')}</span>
            <span style={{ ...ui.badge, color: ev.from_status ? badgeColor(ev.from_status) : theme.textMuted }}>
              {ev.from_status ?? '∅'}
            </span>
            <span style={{ color: theme.textMuted }}>→</span>
            <span style={{ ...ui.badge, color: badgeColor(ev.to_status) }}>{ev.to_status}</span>
            {ev.note && <span style={ui.muted}>{ev.note}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
