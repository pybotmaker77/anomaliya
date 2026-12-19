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
  type CardStatusTone,
} from '@anomaliya/ui-kit';
import type {
  CertificateView,
  SubscriptionOptionView,
  SubscriptionPlanRefView,
} from '@anomaliya/data-access/src/types';

import { useAppPort } from '../hooks/useAppPort';
import { useAsyncResource } from '../hooks/useAsyncResource';

/**
 * E40 «Подписки» (вкладка профиля): карточка активного тарифа со статус-чипом,
 * платные опции, сертификаты плитками.
 *
 * Данные — DataPort (`useAppPort()`): `mySubscriptions()` и `myCertificates()`,
 * состояния G-3 через `AnScreen(phase)` по паттерну Generic.tsx. Прямой импорт
 * `ext/subscriptions` удалён (миграция на порт).
 */

/* ============================================================================
 * Таблица соответствия: прежний ext-мок → View-типы порта (миграция E40)
 * ----------------------------------------------------------------------------
 * Вызовы данных:
 *   getMySubscriptions()  → port.mySubscriptions(): Promise<MySubscriptionsView>
 *   getCertificates()     → port.myCertificates(): Promise<CertificateView[]>
 *
 * Подписки (SubscriptionSummary[] → MySubscriptionsView):
 *   старое поле (ext)          новое поле (порт)                     комментарий
 *   items[] (список entitlement) plan + options[]                    один активный план + надстройки
 *   entitlementId               —                                     ключи рендера: plan.code / options[i].code
 *   title                       plan.name / options[i].name           заголовок карточки
 *   subtitle                    —                                     заменён ценовой строкой (price_month/price_year)
 *   status (4 значения)         —                                     выводится из expires_at (см. planChip) — TODO в View нет статуса
 *   indefinite                  expires_at === null                   JSDoc порта: null — бессрочно (start/demo)
 *   daysLeft                    —                                     считается из expires_at − Date.now() (см. daysLeft)
 *   expiresAt                   expires_at                            ISO-дата окончания
 *   startsAt                    —                                     убран из строки срока (нет поля в View)
 *   amountSnapshot              price_month / price_year              разовый платёж → цена плана
 *   actionable                  auto_renews === false                 CTA «Продлить доступ» при автосписании off
 *   season: SeasonProgress      —                                     TODO: нет данных о сезоне в MySubscriptionsView
 *   payments: PaymentHistoryItem[] —                                  TODO: метода истории платежей в DataPort нет
 *
 * Сертификаты (CertificateItem → CertificateView):
 *   id                          id                                    без изменений
 *   number                      number                                без изменений
 *   title                       title                                 без изменений
 *   issuedAt                    issued_at                             переименовано в snake_case
 *   revoked                     status === 'revoked'                  булев флаг → доменный статус
 *   downloadLocked              is_paid && pdf_url === null           гейт PDF: платный и файл не готов
 *   hasPdf                      pdf_url !== null                      наличие файла
 *   price                       price                                 цена снятия гейта
 *
 * Утилиты formatDateRu / pluralDays раньше приходили из ext-модуля; локальные
 * копии ниже — временные (экран под моей ответственностью, общий модуль правит
 * нельзя). TODO: вынести в общий util пакета ui-kit/tokens после сшивки.
 * ========================================================================== */

/** Месяцы RU вручную: Hermes-сборки RN не гарантируют Intl (как в прежнем formatDateRu). */
const MONTHS_RU: readonly string[] = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

function formatDateRu(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (m === null) {
    return iso;
  }
  const day = Number(m[3]);
  const monthIdx = Number(m[2]) - 1;
  const month = MONTHS_RU[monthIdx] ?? m[2];
  return `${day} ${month} ${m[1]}`;
}

/** Склонение «день/дня/дней» для остатка срока. */
function pluralDays(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return 'день';
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'дня';
  }
  return 'дней';
}

/** Целое число дней до ISO-даты (округление вверх: сегодня-завтра = 1 день). */
function daysLeft(expiresAt: string): number {
  return Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
}

/**
 * Тон/подпись чипа плана. TODO: MySubscriptionsView не несёт доменный статус
 * (active/demo/expired/revoked) — выводим из expires_at: null → демо/бессрочно,
 * прошедшая дата → «Истекла», иначе «Активна».
 */
function planChip(
  plan: SubscriptionPlanRefView | null,
  expiresAt: string | null,
): { label: string; tone: CardStatusTone } {
  if (plan === null) {
    return { label: 'Нет активного плана', tone: 'error' };
  }
  if (expiresAt === null) {
    return { label: 'Демо-доступ', tone: 'info' };
  }
  return daysLeft(expiresAt) <= 0
    ? { label: 'Истекла', tone: 'error' }
    : { label: 'Активна', tone: 'success' };
}

function deadlineLabel(expiresAt: string | null): string {
  if (expiresAt === null) {
    return 'Бессрочно';
  }
  const days = daysLeft(expiresAt);
  return days <= 0
    ? `Срок истёк ${formatDateRu(expiresAt)}`
    : `${days} ${pluralDays(days)} до ${formatDateRu(expiresAt)}`;
}

function PlanCard(props: {
  plan: SubscriptionPlanRefView;
  expiresAt: string | null;
  autoRenews: boolean;
}): React.JSX.Element {
  const { plan, expiresAt, autoRenews } = props;
  const chip = planChip(plan, expiresAt);
  return (
    <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sp2 }}>
        <AnText variant="h4">{plan.name}</AnText>
        <AnStatusChip label={chip.label} tone={chip.tone} />
      </View>
      <AnText variant="bodySm">
        {formatMoney(plan.price_month)} / мес.
        {plan.price_year !== null ? ` · ${formatMoney(plan.price_year)} за год` : ''}
      </AnText>
      <AnText variant="caption" color="muted">
        {deadlineLabel(expiresAt)} · автопродление {autoRenews ? 'включено' : 'выключено'}
      </AnText>
      {!autoRenews ? (
        <AnButton variant="ctaPremium" label="Продлить доступ" onPress={() => undefined} />
      ) : null}
    </AnBox>
  );
}

function OptionRow(props: { item: SubscriptionOptionView }): React.JSX.Element {
  const { item } = props;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sp2 }}>
      <AnText variant="bodySm" style={{ flex: 1 }}>
        {item.name}
      </AnText>
      <AnText variant="bodySm">{formatMoney(item.price_month)} / мес.</AnText>
    </View>
  );
}

function CertificateTile(props: { item: CertificateView }): React.JSX.Element {
  const { item } = props;
  const revoked = item.status === 'revoked';
  return (
    <AnBox padding={spacing.sp3} style={{ flexBasis: '48%', flexGrow: 1, gap: spacing.sp2 }}>
      <AnText variant="overline" color="secondary">
        {item.number}
      </AnText>
      <AnText variant="bodySm">{item.title}</AnText>
      <AnText variant="caption" color="muted">
        выдан {formatDateRu(item.issued_at)}
      </AnText>
      {revoked ? (
        <AnStatusChip label="Отозван" tone="error" />
      ) : item.pdf_url !== null ? (
        <AnStatusChip label="PDF готов" tone="success" />
      ) : item.is_paid ? (
        <AnGateBadge variant="lockCard" title={`PDF за ${item.price !== null ? formatMoney(item.price) : 'оплату'}`} />
      ) : (
        <AnStatusChip label="Бесплатный" tone="success" />
      )}
    </AnBox>
  );
}

export function E40_Subscriptions(): React.JSX.Element {
  const port = useAppPort();
  const subs = useAsyncResource(port, () => port.mySubscriptions(), {
    emptyWhen: (d) => d.plan === null && d.options.length === 0,
  });
  const certs = useAsyncResource(port, () => port.myCertificates(), { emptyWhen: (d) => d.length === 0 });

  return (
    <AnScreen
      phase={subs.phase === 'ready' && certs.phase === 'errorServer' ? 'errorServer' : subs.phase}
      skeleton="card"
      serverMessage={subs.error?.message ?? certs.error?.message}
      onRetry={() => {
        subs.retry();
        certs.retry();
      }}
      emptyTitle="Подписок пока нет"
      emptyCaption="Оформите тариф, чтобы открыть закрытые разделы"
    >
      {/* TODO: карточка прогресса сезона убрана — SeasonProgress отсутствует в
          MySubscriptionsView; вернуть после расширения контракта порта
          (или через отдельный метод десятков myTen()). */}
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.sp5, gap: spacing.sp3 }}>
        <AnText variant="overline" color="secondary">
          Мой тариф
        </AnText>
        {subs.data?.plan ? (
          <PlanCard plan={subs.data.plan} expiresAt={subs.data.expires_at} autoRenews={subs.data.auto_renews} />
        ) : (
          <AnBox padding={spacing.sp3}>
            <AnText variant="bodySm" color="secondary">
              Активный тариф не найден — выберите план на экране «Тарифы».
            </AnText>
          </AnBox>
        )}

        {subs.data && subs.data.options.length > 0 ? (
          <>
            <AnText variant="overline" color="secondary">
              Платные опции
            </AnText>
            <AnBox padding={spacing.sp4} style={{ gap: spacing.sp3 }}>
              {subs.data.options.map((option) => <OptionRow key={option.code} item={option} />)}
            </AnBox>
          </>
        ) : null}

        <AnText variant="overline" color="secondary">
          Сертификаты
        </AnText>
        {certs.data && certs.data.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sp2 }}>
            {certs.data.map((item) => (
              <CertificateTile key={item.id} item={item} />
            ))}
          </View>
        ) : (
          <AnBox padding={spacing.sp3}>
            <AnText variant="bodySm" color="secondary">
              Сертификатов пока нет — пройдите квалификацию в базе знаний.
            </AnText>
          </AnBox>
        )}

        {/* TODO: блок «История платежей · 6 месяцев» убран — PaymentHistoryItem
            не представлен ни в одном методе DataPort; вернуть после появления
            метода истории списаний (payments_demo). */}
      </ScrollView>
    </AnScreen>
  );
}
