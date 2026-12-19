/**
 * E50 — Лента заявок займа (домен «Контракты/Займы»).
 *
 * Состав: карточки AnLoanCard (ui-kit index.ts), фильтр по статусам заявки,
 * черновики закреплены ВВЕРХУ ленты с кнопкой «Продолжить»; отправка черновика
 * — submitLoanApplication() (мок data-access/ext/contracts, draft → submitted).
 *
 * Состояния G-3 обязательны: AnScreen(phase) loading/empty/error/ready + retry.
 * Токены вместо hex; RN-safe (без Web API); strict TS (any нет).
 *
 * ЗАМЕЧАНИЕ: таблица loan_applications отсутствует в каноне схемы (см. шапку
 * ext/contracts.ts) — строки типизированы ext-типом LoanApplicationRow.
 * Контракт пропсов AnLoanCard собран адаптером toLoanCardView в ОДНОМ месте:
 * если волна ui-kit зафиксирует другие имена — правится только он.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import {
  AnBox,
  AnButton,
  AnEmptyState,
  AnLoanCard,
  AnScreen,
  AnText,
  formatMoney,
  type AnLoanCardProps,
  type ScreenPhase,
} from '@anomaliya/ui-kit';
import {
  getLoanApplications,
  submitLoanApplication,
  type LoanApplicationRow,
  type LoanApplicationStatus,
} from '@anomaliya/data-access';

/* ------------------------------------------------------------------ */
/* Статусы заявок                                                      */
/* ------------------------------------------------------------------ */

const STATUS_LABEL_RU: Record<LoanApplicationStatus, string> = {
  draft: 'Черновик',
  submitted: 'Отправлена',
  matching: 'Подбор кредитора',
  approved: 'Одобрена',
  rejected: 'Отклонена',
};

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const STATUS_TONE: Record<LoanApplicationStatus, Tone> = {
  draft: 'neutral',
  submitted: 'info',
  matching: 'info',
  approved: 'success',
  rejected: 'danger',
};

/** Опции фильтра: «все» + все статусы машины заявок. */
type FilterOption = 'all' | LoanApplicationStatus;

const FILTER_OPTIONS: readonly FilterOption[] = [
  'all',
  'draft',
  'submitted',
  'matching',
  'approved',
  'rejected',
];

const FILTER_LABEL_RU: Record<FilterOption, string> = {
  all: 'Все',
  ...STATUS_LABEL_RU,
};

/* ------------------------------------------------------------------ */
/* Адаптер карточки (единственная точка связки с AnLoanCard)           */
/* ------------------------------------------------------------------ */

function toLoanCardView(row: LoanApplicationRow, onPress?: () => void): AnLoanCardProps {
  return {
    id: row.id,
    code: row.code,
    title: row.purpose,
    amount: row.amount,
    termDays: row.term_days,
    statusLabel: STATUS_LABEL_RU[row.status],
    statusTone: STATUS_TONE[row.status],
    isDraft: row.status === 'draft',
    onPress,
  } as AnLoanCardProps;
}

/* ------------------------------------------------------------------ */
/* Подкомпоненты                                                       */
/* ------------------------------------------------------------------ */

function FilterChip(props: {
  label: string;
  active: boolean;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress}>
      <AnBox
        surfaceLevel={props.active ? 'raised' : 'flat'}
        style={{
          paddingHorizontal: spacing.sp3,
          paddingVertical: spacing.sp1,
          borderRadius: 16,
        }}
      >
        <AnText variant="caption" color={props.active ? 'primary' : 'muted'}>
          {props.label}
        </AnText>
      </AnBox>
    </Pressable>
  );
}

function DraftActions(props: {
  row: LoanApplicationRow;
  busyId: string | null;
  onContinue: (row: LoanApplicationRow) => void;
  onSubmit: (row: LoanApplicationRow) => void;
}): React.JSX.Element {
  return (
    <AnBox style={{ flexDirection: 'row', gap: spacing.sp2, marginTop: spacing.sp1 }}>
      <AnButton
        label="Продолжить"
        variant="secondary"
        disabled={props.busyId === props.row.id}
        onPress={() => props.onContinue(props.row)}
      />
      <AnButton
        label={props.busyId === props.row.id ? 'Отправка…' : 'Отправить заявку'}
        variant="primary"
        disabled={props.busyId !== null}
        onPress={() => props.onSubmit(props.row)}
      />
    </AnBox>
  );
}

/* ------------------------------------------------------------------ */
/* Экран                                                               */
/* ------------------------------------------------------------------ */

export interface E50LoanFeedProps {
  /** Тап по карточке: родитель ведёт на E47 (если заявка связана с контрактом) или редактор. */
  onOpenApplication?: (row: LoanApplicationRow) => void;
  /** «Продолжить» черновик: переход в форму заявки (родительский навигатор). */
  onContinueDraft?: (row: LoanApplicationRow) => void;
}

export function E50LoanFeed({
  onOpenApplication,
  onContinueDraft,
}: E50LoanFeedProps): React.JSX.Element {
  const [rows, setRows] = useState<LoanApplicationRow[]>([]);
  const [phase, setPhase] = useState<ScreenPhase>('loading');
  const [serverMessage, setServerMessage] = useState<string | undefined>(undefined);
  const [filter, setFilter] = useState<FilterOption>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setPhase('loading');
    setServerMessage(undefined);
    try {
      const data = await getLoanApplications();
      setRows(data);
      setPhase(data.length === 0 ? 'empty' : 'ready');
    } catch (e) {
      setServerMessage(e instanceof Error ? e.message : 'Не удалось загрузить заявки');
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = useCallback(
    async (row: LoanApplicationRow): Promise<void> => {
      if (busyId !== null) return;
      setBusyId(row.id);
      try {
        const updated = await submitLoanApplication(row);
        // Обновляем строку локально и пересортировываем: черновики всегда сверху.
        setRows((prev) =>
          prev
            .map((r) => (r.id === updated.id ? updated : r))
            .sort((a, b) => Number(b.status === 'draft') - Number(a.status === 'draft')),
        );
      } catch (e) {
        setServerMessage(e instanceof Error ? e.message : 'Не удалось отправить заявку');
      } finally {
        setBusyId(null);
      }
    },
    [busyId],
  );

  const handleContinue = useCallback(
    (row: LoanApplicationRow): void => {
      if (onContinueDraft) {
        onContinueDraft(row);
        return;
      }
      // Нет родителя-навигатора — остаёмся на экране: действие видимое, без no-op тапа.
      setServerMessage(`Возобновление черновика ${row.code}: форма заявки подключается навигатором`);
    },
    [onContinueDraft],
  );

  const { drafts, rest } = useMemo(() => {
    const visible = filter === 'all' ? rows : rows.filter((r) => r.status === filter);
    const sorted = visible.slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return {
      drafts: sorted.filter((r) => r.status === 'draft'),
      rest: sorted.filter((r) => r.status !== 'draft'),
    };
  }, [rows, filter]);

  const totalAmount = useMemo(() => rows.reduce((acc, r) => acc + r.amount, 0), [rows]);

  return (
    <AnScreen
      phase={phase}
      skeleton="list"
      serverMessage={serverMessage}
      onRetry={() => void load()}
      emptyTitle="Заявок пока нет"
      emptyCaption="Создайте первую заявку на заём — она появится здесь"
    >
      <AnBox style={{ gap: spacing.sp3 }}>
        <AnBox style={{ gap: spacing.sp1 }}>
          <AnText variant="overline" color="secondary">
            E50 · ЗАЙМЫ
          </AnText>
          <AnText variant="h2">Мои заявки займа</AnText>
          <AnText variant="bodySm" color="secondary">
            {`${String(rows.length)} заявок · суммарно ${formatMoney(totalAmount)}`}
          </AnText>
        </AnBox>

        {/* Фильтр статусов */}
        <AnBox style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sp2 }}>
          {FILTER_OPTIONS.map((opt) => (
            <FilterChip
              key={opt}
              label={FILTER_LABEL_RU[opt]}
              active={filter === opt}
              onPress={() => setFilter(opt)}
            />
          ))}
        </AnBox>

        {/* Черновики — всегда сверху ленты, с кнопкой «Продолжить» */}
        {drafts.length > 0 ? (
          <AnBox style={{ gap: spacing.sp2 }}>
            <AnText variant="overline" color="secondary">
              ЧЕРНОВИКИ — ПРОДОЛЖИТЕ ОТПРАВКУ
            </AnText>
            {drafts.map((d) => (
              <AnBox key={d.id} style={{ gap: spacing.sp1 }}>
                <AnLoanCard
                  {...toLoanCardView(d, onOpenApplication ? () => onOpenApplication(d) : undefined)}
                />
                <DraftActions
                  row={d}
                  busyId={busyId}
                  onContinue={handleContinue}
                  onSubmit={(r) => void handleSubmit(r)}
                />
              </AnBox>
            ))}
          </AnBox>
        ) : null}

        {/* Остальные заявки */}
        {rest.length > 0 ? (
          <AnBox style={{ gap: spacing.sp2 }}>
            <AnText variant="overline" color="secondary">
              ОСТАЛЬНЫЕ ЗАЯВКИ
            </AnText>
            {rest.map((r) => (
              <AnLoanCard
                key={r.id}
                {...toLoanCardView(r, onOpenApplication ? () => onOpenApplication(r) : undefined)}
              />
            ))}
          </AnBox>
        ) : null}

        {/* Пусто по фильтру (лента при этом не пуста) */}
        {drafts.length === 0 && rest.length === 0 && rows.length > 0 ? (
          <AnEmptyState glyph="🧾" caption="По фильтру пусто — выберите «Все»" />
        ) : null}
      </AnBox>
    </AnScreen>
  );
}
