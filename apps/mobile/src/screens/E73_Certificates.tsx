import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import { bg, radius, spacing, text } from '@anomaliya/tokens';
import { AnBox, AnEmptyState, AnScreen, AnStatusChip, AnText } from '@anomaliya/ui-kit';
import type { CertificateView } from '@anomaliya/data-access/src/types';

import { useAppPort } from '../hooks/useAppPort';
import { useAsyncResource } from '../hooks/useAsyncResource';

/**
 * E73 «Сертификаты участника»: сетка карточек 2×N поверх `port.myCertificates()`.
 * Тап по активной карточке открывает полноэкранный RN Modal с имитацией PDF-листа
 * («бумага» bg.paper, текст договора-заглушки, печать «АномалиЯ • сезон 2026»).
 * Отозванный сертификат показывается затемнённым с причиной, просмотр заблокирован.
 * Пустое состояние — AnEmptyState с медалью. Прямой импорт `ext/subscriptions`
 * удалён (миграция на порт).
 *
 * Даты — локальная `formatDateRu`: RU-формат собирается вручную, без Intl
 * (Hermes-сборки RN не гарантируют Intl во всех локалях).
 *
 * Примечание: `useAsyncResource` вызывается без `emptyWhen`, чтобы пустая выдача осталась
 * фазой `ready` и пустое состояние рендерил сам экран (AnEmptyState), а не AnScreen.
 */

/* ============================================================================
 * Таблица соответствия: прежний ext-мок → View-типы порта (миграция E73)
 * ----------------------------------------------------------------------------
 * Вызов данных:
 *   getCertificates() → port.myCertificates(): Promise<CertificateView[]>
 *
 * Сертификат (CertificateItem → CertificateView):
 *   старое поле (ext)   новое поле (порт)          комментарий
 *   id                  id                          без изменений
 *   number              number                      реестровый номер AN-CERT-XXXXXX
 *   title               title                       без изменений
 *   issuedAt            issued_at                   переименовано в snake_case
 *   revoked             status === 'revoked'        булев флаг → доменный статус 'issued'|'revoked'
 *   paid                is_paid                     платный ли документ (гейт certificate_paid_download)
 *   —                   article_id / article_title  новые поля (Join knowledge_articles), UI не требует
 *   —                   price / pdf_url             есть в View, на этом экране не рендерились — оставлены как есть
 * ========================================================================== */

/** Декоративная «краска печати» — вне токенов палитры намеренно (акцент штампа на бумаге). */
const STAMP_INK = 'rgba(94, 66, 158, 0.72)';

/** Текст договора-заглушки для листа сертификата (имитация PDF до подключения pdf-generate). */
const CERT_TERMS: readonly string[] = [
  'Настоящий сертификат подтверждает, что участник прошёл программу обучения и квалификационную проверку платформы «АномалиЯ» по указанному направлению.',
  'Сертификат выдаётся в электронном виде, подтверждает квалификацию внутри сообщества и не заменяет документы государственного образца.',
  'Данные фиксируются в реестре платформы: номер, дата выдачи, привязка к аккаунту участника и текущий статус действия документа.',
  'Администрация вправе отозвать сертификат при выявлении нарушений правил сообщества или недействительных результатов проверки.',
  'Проверка подлинности выполняется по номеру формата AN-CERT-XXXXXX через публичный реестр платформы «АномалиЯ».',
  'Использование сертификата после отзыва не допускается: копия документа признаётся недействительной с даты отзыва.',
];

/**
 * Копия formatDateRu из прежнего ext-модуля: у экрана нет права править общий
 * модуль данных. TODO: вынести в общий util (ui-kit/tokens) после сшивки.
 * Hermes-сборки RN не гарантируют Intl — RU-формат собирается вручную.
 */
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

function CertificateCard(props: {
  item: CertificateView;
  onOpen: (item: CertificateView) => void;
}): React.JSX.Element {
  const { item, onOpen } = props;
  const revoked = item.status === 'revoked';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: revoked }}
      disabled={revoked}
      onPress={() => {
        onOpen(item);
      }}
      style={({ pressed }) => ({
        flexBasis: '48%',
        flexGrow: 1,
        opacity: revoked ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      <AnBox padding={spacing.sp3} style={{ gap: spacing.sp2 }}>
        <AnText variant="caption" color="muted">
          {item.number}
        </AnText>
        <AnText variant="bodySm">{item.title}</AnText>
        <AnText variant="caption" color="muted">
          выдан {formatDateRu(item.issued_at)}
        </AnText>
        {revoked ? (
          <AnStatusChip label="Отозван" tone="error" />
        ) : (
          <AnStatusChip label={item.is_paid ? 'Оплачен' : 'Бесплатный'} tone={item.is_paid ? 'success' : 'info'} />
        )}
        {revoked ? (
          <AnText variant="caption" color="muted">
            Просмотр закрыт: сертификат аннулирован администрацией сообщества
          </AnText>
        ) : null}
      </AnBox>
    </Pressable>
  );
}

/** Полноэкранная имитация PDF-листа сертификата (до D2-09a вместо react-native-pdf). */
function CertificateSheet(props: { item: CertificateView; onClose: () => void }): React.JSX.Element {
  const { item, onClose } = props;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: bg.base }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sp3,
            paddingHorizontal: spacing.sp4,
            paddingVertical: spacing.sp3,
            borderBottomWidth: 1,
            borderBottomColor: bg.raised,
          }}
        >
          <AnText variant="h4" numberOfLines={1} style={{ flex: 1 }}>
            {item.title}
          </AnText>
          <AnText variant="caption" color="muted" onPress={onClose}>
            ✕ Закрыть
          </AnText>
        </View>

        <ScrollView contentContainerStyle={{ padding: spacing.sp4, gap: spacing.sp2 }}>
          {/* «Лист бумаги» — единственная светлая поверхность, как в AnPdfViewer. */}
          <View
            style={{
              backgroundColor: bg.paper,
              borderRadius: radius.sm,
              padding: spacing.sp5,
              gap: spacing.sp3,
            }}
          >
            <AnText variant="h4" style={{ color: text.onPaper }}>
              Сертификат участника
            </AnText>
            <AnText variant="caption" style={{ color: text.onPaper }}>
              {item.number} · выдан {formatDateRu(item.issued_at)}
            </AnText>
            <AnText variant="bodySm" style={{ color: text.onPaper }}>
              {item.title}
            </AnText>
            {CERT_TERMS.map((paragraph, index) => (
              <AnText key={index} variant="bodySm" style={{ color: text.onPaper }}>
                {`${index + 1}. ${paragraph}`}
              </AnText>
            ))}
            {/* Печать платформы. */}
            <View
              style={{
                alignSelf: 'flex-end',
                width: 104,
                height: 104,
                borderRadius: 52,
                borderWidth: 2,
                borderColor: STAMP_INK,
                alignItems: 'center',
                justifyContent: 'center',
                padding: spacing.sp2,
                transform: [{ rotate: '-12deg' }],
              }}
            >
              <AnText variant="caption" style={{ color: STAMP_INK, textAlign: 'center' }}>
                АномалиЯ{'\n'}•{'\n'}сезон 2026
              </AnText>
            </View>
          </View>
          <AnText variant="caption" color="muted" style={{ textAlign: 'center' }}>
            Демонстрационный лист · генерируется mock-слоем, PDF подключается в D2-09a
          </AnText>
        </ScrollView>
      </View>
    </Modal>
  );
}

export function CertificatesScreen(): React.JSX.Element {
  const port = useAppPort();
  const certs = useAsyncResource(port, () => port.myCertificates());
  const [openId, setOpenId] = useState<string | null>(null);

  // Открытым может быть только активный сертификат: revoked исключён фильтром.
  const opened = certs.data?.find((item) => item.id === openId && item.status !== 'revoked') ?? null;

  return (
    <AnScreen
      phase={certs.phase}
      skeleton="card"
      serverMessage={certs.error?.message}
      onRetry={() => {
        certs.retry();
      }}
    >
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.sp5, gap: spacing.sp3 }}>
        <AnText variant="h4">Мои сертификаты</AnText>

        {certs.data && certs.data.length === 0 ? (
          <AnEmptyState
            glyph="🏅"
            title="Сертификатов пока нет"
            caption="Пройдите квалификацию в базе знаний — сертификат появится здесь автоматически"
          />
        ) : null}

        {certs.data && certs.data.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sp2 }}>
            {certs.data.map((item) => (
              <CertificateCard
                key={item.id}
                item={item}
                onOpen={(tapped) => {
                  if (tapped.status !== 'revoked') setOpenId(tapped.id);
                }}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>

      {opened !== null ? <CertificateSheet item={opened} onClose={() => setOpenId(null)} /> : null}
    </AnScreen>
  );
}
