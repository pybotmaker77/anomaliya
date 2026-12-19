/**
 * E47 — Контракт целиком (домен «Контракты/Займы»).
 *
 * Состав: статус-машина визуально (stepper собран из AnBox по паттерну
 * AnProgressBarChallenge — шаг «пройден/текущий/будущий»), поля условий
 * (сумма/ставки/сроки/обеспечение), график платежей, таймлайн журнала
 * contract_events, кнопки действий по статусу с ЛОКАЛЬНЫМ переходом статуса
 * через transitionContract() (мок data-access/ext/contracts).
 *
 * Статусы канона схемы: draft → proposed → signed → active → completed
 * (+ overdue как ветка active). Продуктовые ярлыки: offered=proposed,
 * executing=active, closed=completed.
 *
 * Токены: только @anomaliya/tokens и семантические цвета AnText/AnBox; hex нет.
 * RN-safe: без DOM/Web API. strict TS: публичные пропсы типизированы, any нет.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import {
  AnBox,
  AnButton,
  AnEmptyState,
  AnScreen,
  AnText,
  formatMoney,
  type ScreenPhase,
} from '@anomaliya/ui-kit';
import type { ContractEventsRow, ContractStatus, ContractsRow } from '@anomaliya/types';
import {
  buildPaymentPlan,
  CONTRACT_TRANSITIONS,
  getContractById,
  transitionContract,
  type ContractDetail,
  type ContractPaymentRow,
} from '@anomaliya/data-access';

/* ------------------------------------------------------------------ */
/* Статус-машина: шаги и подписи                                       */
/* ------------------------------------------------------------------ */

/** Линейная часть машины для stepper (overdue — вне линии, показывается бейджем). */
const STATUS_STEPS: readonly ContractStatus[] = ['draft', 'proposed', 'signed', 'active', 'completed'];

const STATUS_LABEL_RU: Readonly<Record<ContractStatus, string>> = {
  draft: 'Черновик',
  proposed: 'Предложен',
  signed: 'Подписан',
  active: 'Исполняется',
  completed: 'Закрыт',
  overdue: 'Просрочен',
};

const COLLATERAL_LABEL_RU: Record<ContractsRow['collateral_type'], string> = {
    none: 'Без обеспечения',
    surety: 'Поручительство',
    pledge: 'Залог',
    personal: 'Личное поручительство',
  };

const SCHEDULE_LABEL_RU: Record<ContractsRow['schedule'], string> = {
  end_of_term: 'Одним платежом в конце срока',
  monthly: 'Ежемесячно, равными долями',
};

/** Действие по текущему статусу для заёмщика (локальный переход). */
interface NextAction {
  readonly to: ContractStatus;
  readonly label: string;
}

function nextActionFor(status: ContractStatus): NextAction | null {
  const allowed: readonly ContractStatus[] = CONTRACT_TRANSITIONS[status];
  if (allowed.length === 0) return null;
  switch (status) {
    case 'draft':
      return { to: 'proposed', label: 'Предложить контракт' };
    case 'proposed':
      return { to: 'signed', label: 'Подписать со своей стороны' };
    case 'signed':
      return { to: 'active', label: 'Подтвердить получение средств' };
    case 'active':
      return { to: 'completed', label: 'Погасить полностью' };
    case 'overdue':
      return { to: 'completed', label: 'Погасить просрочку' };
    default:
      return null;
  }
}

function formatDate(iso: string): string {
  // ISO-дата/таймстемп → «дд.мм.гггг» без Intl (HERMES-safe).
  const d = iso.slice(0, 10);
  const parts = d.split('-');
  if (parts.length !== 3) return d;
  const [y, m, day] = parts as [string, string, string];
  return `${day}.${m}.${y}`;
}

/* ------------------------------------------------------------------ */
/* Подкомпоненты                                                       */
/* ------------------------------------------------------------------ */

/** Stepper: точки-шаги из AnBox (паттерн AnProgressBarChallenge: заливка пройденных). */
function StatusMachineStepper(props: { status: ContractStatus }): React.JSX.Element {
  const currentIndex = STATUS_STEPS.indexOf(props.status);
  const overdue = props.status === 'overdue';
  return (
    <AnBox padding={spacing.sp4} style={{ gap: spacing.sp3 }}>
      <AnText variant="overline" color="secondary">
        СТАТУС-МАШИНА КОНТРАКТА
      </AnText>
      <AnBox style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        {STATUS_STEPS.map((step, i) => {
          const done = !overdue && currentIndex >= 0 && i <= currentIndex;
          const isCurrent = !overdue && i === currentIndex;
          return (
            <AnBox key={step} style={{ flex: 1, alignItems: 'center', gap: spacing.sp1 }}>
              <AnBox
                surfaceLevel={isCurrent ? 'raised' : 'flat'}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AnText variant="caption" color={done ? 'primary' : 'muted'}>
                  {done ? '✓' : '●'}
                </AnText>
              </AnBox>
              <AnText variant="caption" color={isCurrent ? 'primary' : 'muted'}>
                {STATUS_LABEL_RU[step]}
              </AnText>
            </AnBox>
          );
        })}
      </AnBox>
      {overdue ? (
        <AnBox surfaceLevel="raised" style={{ alignSelf: 'flex-start', paddingHorizontal: spacing.sp3, paddingVertical: spacing.sp1 }}>
          <AnText variant="caption" color="danger">
            ⚠ Просрочка исполнения — см. журнал
          </AnText>
        </AnBox>
      ) : null}
    </AnBox>
  );
}

/** Строка «параметр → значение» (поля условий контракта). */
function FieldRow(props: { label: string; value: string; muted?: boolean }): React.JSX.Element {
  return (
    <AnBox style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sp3 }}>
      <AnText variant="bodySm" color="secondary">
        {props.label}
      </AnText>
      <AnText variant="bodySm" color={props.muted ? 'muted' : undefined} style={{ flex: 1, textAlign: 'right' }}>
        {props.value}
      </AnText>
    </AnBox>
  );
}

function PaymentRowItem(props: { row: ContractPaymentRow }): React.JSX.Element {
  return (
    <AnBox style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 }}>
      <AnText variant="bodySm" color={props.row.paid ? 'success' : 'muted'} style={{ width: 22 }}>
        {props.row.paid ? '✓' : `${props.row.index}.`}
      </AnText>
      <AnText variant="bodySm">{formatDate(props.row.due_date)}</AnText>
      <AnText variant="bodySm" style={{ marginLeft: 'auto' }}>
        {formatMoney(props.row.amount)}
      </AnText>
    </AnBox>
  );
}

function EventTimelineItem(props: { event: ContractEventsRow; isLast: boolean }): React.JSX.Element {
  const arrow = props.event.from_status
    ? `${STATUS_LABEL_RU[props.event.from_status]} → ${STATUS_LABEL_RU[props.event.to_status]}`
    : `Создан: ${STATUS_LABEL_RU[props.event.to_status]}`;
  return (
    <AnBox style={{ flexDirection: 'row', gap: spacing.sp2 }}>
      <AnBox style={{ alignItems: 'center', width: 16 }}>
        <AnText variant="caption" color="secondary">
          ●
        </AnText>
        {!props.isLast ? (
          <AnBox surfaceLevel="flat" style={{ width: 2, flex: 1, minHeight: 26 }} />
        ) : null}
      </AnBox>
      <AnBox style={{ flex: 1, gap: spacing.sp1, paddingBottom: spacing.sp3 }}>
        <AnText variant="bodySm">{arrow}</AnText>
        {props.event.note ? (
          <AnText variant="caption" color="secondary">
            {props.event.note}
          </AnText>
        ) : null}
        <AnText variant="caption" color="muted">
          {formatDate(props.event.event_date)}
          {props.event.actor_id === null ? ' · система' : ''}
        </AnText>
      </AnBox>
    </AnBox>
  );
}

/* ------------------------------------------------------------------ */
/* Экран                                                               */
/* ------------------------------------------------------------------ */

export interface E47ContractFullProps {
  /** id контракта (Route-параметр ContractDetail / прямой проп от навигатора). */
  contractId: string;
  /** Навигация на чат контракта — опциональный хук родителя (E21). */
  onOpenChat?: (contractId: string) => void;
}

export function E47ContractFull({ contractId, onOpenChat }: E47ContractFullProps): React.JSX.Element {
  const [detail, setDetail] = useState<ContractDetail | null>(null);
  const [phase, setPhase] = useState<ScreenPhase>('loading');
  const [serverMessage, setServerMessage] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState<boolean>(false);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    setServerMessage(undefined);
    try {
      const d = await getContractById(contractId);
      setDetail(d);
      setPhase('ready');
    } catch (e) {
      setServerMessage(e instanceof Error ? e.message : 'Не удалось загрузить контракт');
      setPhase('error');
    }
  }, [contractId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runTransition = useCallback(
    async (to: ContractStatus): Promise<void> => {
      if (!detail || busy) return;
      setBusy(true);
      try {
        const next = await transitionContract(detail.contract.id, to);
        setDetail(next);
      } catch (e) {
        // FORBIDDEN_TRANSITION и пр. — остаёмся на экране, сообщение в шапке ошибки не нужны:
        // показываем soft-баннер через serverMessage при фазе error только для загрузки.
        setServerMessage(e instanceof Error ? e.message : 'Переход недоступен');
      } finally {
        setBusy(false);
      }
    },
    [detail, busy],
  );

  const payments = useMemo<ContractPaymentRow[]>(
    () => (detail ? detail.payments : []),
    [detail],
  );

  const action = detail ? nextActionFor(detail.contract.status) : null;
  const contract: ContractsRow | null = detail ? detail.contract : null;

  return (
    <AnScreen
      phase={phase}
      skeleton="card"
      serverMessage={phase === 'error' ? serverMessage : undefined}
      onRetry={() => void load()}
      emptyTitle="Контракт не найден"
      emptyCaption="Возможно, он был удалён или ссылка устарела"
    >
      {contract ? (
        <AnBox style={{ gap: spacing.sp3 }}>
          {/* Шапка: код + текущий статус */}
          <AnBox style={{ gap: spacing.sp1 }}>
            <AnText variant="overline" color="secondary">
              E47 · КОНТРАКТ
            </AnText>
            <AnText variant="h2">{contract.code}</AnText>
            <AnText variant="body" color="secondary">
              {contract.purpose}
            </AnText>
          </AnBox>

          {/* Статус-машина */}
          <StatusMachineStepper status={contract.status} />

          {/* Условия: сумма / сроки / обеспечение */}
          <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
            <AnText variant="h4">Условия</AnText>
            <FieldRow label="Сумма займа" value={formatMoney(contract.amount)} />
            <FieldRow label="Ставка" value={`${String(contract.rate_pct)}% годовых`} />
            <FieldRow label="Переплата" value={formatMoney(contract.overpay)} />
            <FieldRow label="К возврату" value={formatMoney(contract.total_due)} />
            <FieldRow label="Срок" value={`${String(contract.term_days)} дн.`} />
            <FieldRow label="Дата возврата" value={formatDate(contract.due_date)} />
            <FieldRow label="График" value={SCHEDULE_LABEL_RU[contract.schedule]} muted />
            <FieldRow label="Обеспечение" value={COLLATERAL_LABEL_RU[contract.collateral_type]} />
            {contract.collateral_detail ? (
              <AnText variant="caption" color="muted">
                {contract.collateral_detail}
              </AnText>
            ) : null}
            {contract.conditions ? (
              <AnText variant="caption" color="secondary">
                {contract.conditions}
              </AnText>
            ) : null}
          </AnBox>

          {/* График платежей */}
          <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
            <AnText variant="h4">График платежей</AnText>
            {payments.map((p) => (
              <PaymentRowItem key={p.index} row={p} />
            ))}
          </AnBox>

          {/* Журнал событий */}
          <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
            <AnText variant="h4">Журнал контракта</AnText>
            {detail.events.length === 0 ? (
              <AnEmptyState glyph="🗒" caption="Событий пока нет" />
            ) : (
              detail.events.map((ev, i) => (
                <EventTimelineItem
                  key={ev.id}
                  event={ev}
                  isLast={i === detail.events.length - 1}
                />
              ))
            )}
          </AnBox>

          {/* Soft-сообщение об отказе перехода (загрузка уже обработана фазой error) */}
          {busy || (serverMessage && phase === 'ready') ? (
            <AnText variant="caption" color="danger">
              {busy ? 'Выполняется переход…' : serverMessage}
            </AnText>
          ) : null}

          {/* Действия по статусу (локальный переход статуса-машины) */}
          <AnBox style={{ gap: spacing.sp2 }}>
            {action ? (
              <AnButton
                label={busy ? '…' : action.label}
                variant="primary"
                disabled={busy}
                onPress={() => void runTransition(action.to)}
              />
            ) : null}
            {onOpenChat ? (
              <AnButton
                label="Обсудить в чате контракта"
                variant="secondary"
                onPress={() => onOpenChat(contract.id)}
              />
            ) : null}
          </AnBox>
        </AnBox>
      ) : (
        <Pressable onPress={() => void load()}>
          <AnBox padding={spacing.sp4}>
            <AnText variant="bodySm" color="muted">
              Нажмите, чтобы повторить загрузку
            </AnText>
          </AnBox>
        </Pressable>
      )}
    </AnScreen>
  );
}

// Переиспользование билдера плана в тестах/родительских экранах без второго импорта deep-пути.
export { buildPaymentPlan };
