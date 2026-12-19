import React from 'react';
import { ScrollView, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import {
  AnBox,
  AnButton,
  AnGateBadge,
  AnScreen,
  AnStatusChip,
  AnText,
  formatMoney,
  type GateBadgeVariant,
} from '@anomaliya/ui-kit';
import type {
  FeatureKey,
  TariffPlanView,
} from '@anomaliya/data-access/src/types';

import { useAppPort } from '../hooks/useAppPort';
import { useAsyncResource } from '../hooks/useAsyncResource';

/**
 * E71 «Тарифы» (полная страница): планы каталога (сортировка sort_order),
 * цены в рублях через `formatMoney`, CTA `AnButton variant="ctaPremium"` и
 * матрица доступности по словарю гейтинга с бейджами `AnGateBadge`.
 *
 * Данные — DataPort (`useAppPort()`): `tariffPlans()`, состояния G-3 через
 * `AnScreen(phase)` по паттерну Generic.tsx. Прямой импорт `ext/subscriptions`
 * удалён (миграция на порт).
 */

/* ============================================================================
 * Таблица соответствия: прежний ext-мок → View-типы порта (миграция E71)
 * ----------------------------------------------------------------------------
 * Вызовы данных:
 *   getTariffPlans()      → port.tariffPlans(): Promise<TariffPlanView[]>
 *   getTariffComparison() → УБРАН: метода сравнения в DataPort нет.
 *       Матрица пересобирается на клиенте из feature_keys тарифов
 *       (см. buildComparisonRows); человекочитаемые title/benefit строки
 *       в View-типах отсутствуют — строки подписаны кодом ключа.
 *       TODO: завести в словаре гейтинга display-метаданные (title/benefit)
 *       или метод сравнения в порту.
 *
 * Тариф (TariffPlan → TariffPlanView):
 *   старое поле (ext)   новое поле (порт)      комментарий
 *   code                code                   без изменений (PlanCode)
 *   name                name                   без изменений
 *   tagline             —                      TODO: нет поля; строка убрана
 *   priceMonth          price_month            переименовано в snake_case
 *   priceYear           price_year             переименовано в snake_case
 *   yearSaving          —                      считается локально: price_month*12 − price_year
 *   featureTitles       features               тезисы выгод (jsonb subscription_plans.features)
 *   highlight           highlight              без изменений
 *   —                   sort_order             новый порядок сортировки каталога
 *   —                   feature_keys           источник строк матрицы сравнения
 *
 * Строка сравнения (TariffComparisonRow → локальная ComparisonRowLocal):
 *   key                 key = код FeatureKey   человекочитаемого названия нет (TODO выше)
 *   title / benefit     —                      заменены кодом ключа
 *   includedIn          includedIn             выводится: план включает key ∈ feature_keys
 * ========================================================================== */

/** Бейдж «закрыто» — тот же словарь lock-вариантов, что app_features.lock_variant (DDL 0002b). */
const LOCK_VARIANT: GateBadgeVariant = 'lock-inline';

/** Код плана берём из представления тарифа: новый импорт из @anomaliya/types экранам не нужен. */
type PlanCodeOf = TariffPlanView['code'];

/** Локальная строка матрицы вместо ext-TariffComparisonRow (метода сравнения в порту нет). */
interface ComparisonRowLocal {
  key: FeatureKey;
  includedIn: readonly PlanCodeOf[];
}

/** Годовая выгода: экономия против 12 помёсячных платежей; null — годовой цены нет. */
function yearSaving(plan: TariffPlanView): number | null {
  return plan.price_year === null ? null : plan.price_month * 12 - plan.price_year;
}

/** Матрица из feature_keys: union всех ключей каталога × планы, где ключ открыт. */
function buildComparisonRows(plans: readonly TariffPlanView[]): ComparisonRowLocal[] {
  const keys: FeatureKey[] = [];
  for (const plan of plans) {
    for (const key of plan.feature_keys) {
      if (!keys.includes(key)) {
        keys.push(key);
      }
    }
  }
  return keys.map((key) => ({
    key,
    includedIn: plans.filter((plan) => plan.feature_keys.includes(key)).map((plan) => plan.code),
  }));
}

function PlanCard(props: { plan: TariffPlanView; current: boolean }): React.JSX.Element {
  const { plan, current } = props;
  const saving = yearSaving(plan);
  return (
    <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sp2 }}>
        <AnText variant="h4">{plan.name}</AnText>
        {current ? <AnStatusChip label="Ваш тариф" tone="success" /> : null}
        {plan.highlight && !current ? <AnStatusChip label="Выбор сообщества" tone="info" /> : null}
      </View>
      {/* TODO: tagline убран — поля нет в TariffPlanView (см. таблицу соответствия). */}

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sp3 }}>
        <View style={{ gap: spacing.sp2 }}>
          <AnText variant="h3">{formatMoney(plan.price_month)}</AnText>
          <AnText variant="caption" color="muted">
            в месяц
          </AnText>
        </View>
        {plan.price_year !== null ? (
          <View style={{ gap: spacing.sp2 }}>
            <AnText variant="h4">{formatMoney(plan.price_year)}</AnText>
            <AnText variant="caption" color="muted">
              за год{saving !== null && saving > 0 ? ` · выгода ${formatMoney(saving)}` : ''}
            </AnText>
          </View>
        ) : null}
      </View>

      <View style={{ gap: spacing.sp2 }}>
        {plan.features.map((title) => (
          <AnText key={title} variant="bodySm">
            · {title}
          </AnText>
        ))}
      </View>

      <AnButton
        variant="ctaPremium"
        label={current ? 'Вы на этом тарифе' : 'Перейти на тариф'}
        onPress={() => undefined}
      />
    </AnBox>
  );
}

/** Строка матрицы: справа по бейджу на каждый план — открыт (галочка) или закрыт (AnGateBadge). */
function ComparisonRowView(props: {
  row: ComparisonRowLocal;
  codes: readonly PlanCodeOf[];
}): React.JSX.Element {
  const { row, codes } = props;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sp2 }}>
      <View style={{ flex: 1, gap: spacing.sp2 }}>
        {/* TODO: человекочитаемые title/benefit строки недоступны — рендерим код ключа. */}
        <AnText variant="bodySm">{row.key}</AnText>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sp2 }}>
        {codes.map((code) =>
          row.includedIn.includes(code) ? (
            <AnText key={code} variant="bodySm">
              ✓ {code.toUpperCase()}
            </AnText>
          ) : (
            <AnGateBadge key={code} variant={LOCK_VARIANT} title={`${code.toUpperCase()} · закрыто`} />
          ),
        )}
      </View>
    </View>
  );
}

export function E71_TariffsFull(): React.JSX.Element {
  const port = useAppPort();
  const plans = useAsyncResource(port, () => port.tariffPlans(), { emptyWhen: (d) => d.length === 0 });

  const sorted = plans.data ? [...plans.data].sort((a, b) => a.sort_order - b.sort_order) : null;
  const codes = sorted?.map((p) => p.code) ?? [];
  const rows = sorted !== null ? buildComparisonRows(sorted) : null;

  return (
    <AnScreen
      phase={plans.phase}
      skeleton="card"
      serverMessage={plans.error?.message}
      onRetry={() => {
        plans.retry();
      }}
      emptyTitle="Тарифы недоступны"
      emptyCaption="Справочник пуст — обратитесь в поддержку"
    >
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.sp5, gap: spacing.sp3 }}>
        <AnText variant="overline" color="secondary">
          E71 · подписка АномалиЯ
        </AnText>
        <AnText variant="h2">Тарифы</AnText>
        <AnText variant="bodySm" color="secondary">
          Уровень доступа складывается из активных entitlement: годовые периоды выгоднее помёсячной оплаты,
          апгрейд применяется сразу.
        </AnText>

        {sorted?.map((plan) => <PlanCard key={plan.code} plan={plan} current={false} />) ?? null}

        <AnText variant="overline" color="secondary">
          Сравнение планов · словарь гейтинга
        </AnText>
        <AnBox padding={spacing.sp4} style={{ gap: spacing.sp3 }}>
          {rows?.map((row) => <ComparisonRowView key={row.key} row={row} codes={codes} />) ?? null}
        </AnBox>

        <AnBox padding={spacing.sp4}>
          <AnText variant="bodySm" color="secondary">
            Платежи в демо-режиме симулируются (payments_demo.status = simulated); история списаний — на вкладке
            «Подписки» (E40).
          </AnText>
        </AnBox>
      </ScrollView>
    </AnScreen>
  );
}
