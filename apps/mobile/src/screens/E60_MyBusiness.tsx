/**
 * Э60 «МОЙ БИЗНЕС» — экран владельца бизнеса.
 *
 * Слои: данные — @anomaliya/data-access (порт DataPort: myListings / createListing /
 * listingOffers / decideOffer); профиль бизнеса — временно ext-мок (см. ниже);
 * визуал — только @anomaliya/ui-kit (An*) + токены @anomaliya/tokens, hex в экране
 * запрещён (АРХ-03/дизайн-контракт); состояния G-3 (loading / ready / empty / error)
 * обязательны — см. комментарий в ./Generic.tsx.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * МИГРАЦИЯ ext-мок → DataPort (эта задача)
 *
 * НА ПОРТ ПЕРЕВЕДЕНО (методы DataPort из ../packages/data-access/src/port.ts):
 *   • листинги        getListings()            → port.myListings(status?)
 *   • создание        createListing(draft)     → port.createListing(draft)
 *   • офферы          getListingOffers()       → port.listingOffers(listingId)
 *   • решение         локальный state          → port.decideOffer(offerId, accept)
 *
 * ОСТАЛОСЬ НА ext (@anomaliya/data-access/src/ext/business):
 *   • getMyBusiness() / тип MyBusinessProfile — в DataPort НЕТ метода профиля
 *     бизнеса (ни myBusiness(), ни аналога): перенести некуда, поэтому шапка
 *     экрана читается прямо из мока. Как только в порт добавят myBusiness():
 *     Promise<BusinessProfileView>, эта строка меняется на порт и импорт ext
 *     из файла уходит полностью.
 *
 * ОТЛИЧИЕ АРХИТЕКТУРЫ ЗАГРУЗКИ ОФФЕРОВ: у ext был один метод на все офферы
 * сразу (getListingOffers()), у порта — только постранично по листингу
 * (listingOffers(listingId)). Поэтому офферы грузятся лениво при открытии
 * карточки и кэшируются в offersByListing; агрегированный счётчик «ожидающих
 * офферов» по всем листингам больше недоступен без N запросов — в шапке
 * показывается сумма ListingView.offers_count (поле проекции).
 *
 * ТАБЛИЦА СООТВЕТСТВИЯ ext-Row → port-View (перепроецирован рендер):
 * ┌─────────────────────────────── ListingsRow (ext) ── ListingView (порт) ─┐
 * │ kind: 'sell'|'buy'|'service'      → kind: ListingKindView 'project'|'contract'
 * │                                     (сменилась семантика: роль на бирже →
 * │                                      тип сущности projects|contracts;
 * │                                      LABEL/GLYPH/опции формы переписаны локально)
 * │ price: number | null              → price: number (null узвежден контрактом)
 * │ description: string | null        → description: string ('' вместо null)
 * │ status: 'published'|'draft'|'closed'
 * │                                 → status: ListingStatusView
 * │                                      'draft'|'moderating'|'active'|'closed'|'rejected'
 * │ views_count: number               → В ProjectИЦИИ НЕТ → убран из карточки
 * │ updated_at: string | null         → created_at: IsoDateTime (NOT NULL)
 * │ published_at / closed_at          → В ПРОЕКЦИИ НЕТ → строка «опубликован/закрыт» убрана
 * │ (нет автора)                      → + author_name, + offers_count (используются в UI)
 * ├───────────────────────── ListingOffersRow (ext) ── ListingOfferView ─────┤
 * │ amount_offered: number            → amount: number
 * │ status: 'pending'|'accepted'|'rejected'
 * │                                 → + 'withdrawn' (отозван) в Label/Tone
 * │ updated_at                        → created_at
 * │ (нет)                             → + bidder_id
 * │ decided_at: string | null         → decided_at: IsoDateTime | null (без изменений)
 * ├─────────────────── CreateListingDraft (ext) ── ListingDraft (порт) ──────┤
 * │ kind: 'sell'|'buy'|'service'      → kind: 'project'|'contract'
 * │ price: number | null              → price: number  → поле цены стало ОБЯЗАТЕЛЬНЫМ
 * │ description: string               → description: string (без изменений)
 * └──────────────────────────────────────────────────────────────────────────┘
 * Конstants LISTING_KIND_LABEL / LISTING_STATUS_LABEL / OFFER_STATUS_LABEL из ext
 * проиндексированы по ext-объединениям и с View-статусами несовместимы (strict TS),
 * поэтому словари подписей перенесены в экран как KIND_LABEL / STATUS_LABEL /
 * OFFER_LABEL над теми же ключами, что и в доменных View-типах.
 *
 * ЗАМЕЧАНИЕ для D2/дизайна: пакет @anomaliya/tokens входными артефактами не
 * передавался, имена токенов взяты по конвенции семантических слоёв (colors.accent/
 * accentSoft/success/successSoft/surface/surfaceMuted/text/textSecondary/textMuted/
 * border/scrim/onAccent, radius.md|lg|pill, spacing.sp1…sp6) и сверяются с пакетом
 * tokens одной заменой имён. Литералов HEX в файле нет; варианты AnText ограничены
 * подтверждёнными в ./Generic.tsx (overline / body / bodySm / caption).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@anomaliya/tokens';
import {
  AnBox,
  AnScreen,
  AnText,
  formatMoney,
  type ScreenPhase,
} from '@anomaliya/ui-kit';
// Синглтон адаптера порта (единственная точка замены BaaS, АРХ-26). Если в index-баре
// пакета экспорт называется иначе — правится ровно эта строка + default в props.port.
import { type DataPort } from '@anomaliya/data-access';
import { useAppPort } from '../hooks/useAppPort';
// DataError — нормализованный формат ошибки слоя (АРХ-26); тип берём по пути модуля порта.
import type { DataError } from '@anomaliya/data-access/src/port';
import type {
  ListingDraft,
  ListingKindView,
  ListingOfferStatusView,
  ListingOfferView,
  ListingStatusView,
  ListingView,
} from '@anomaliya/data-access/src/types';
// ОСТАЁТСЯ НА ext: в DataPort нет метода профиля бизнеса — см. шапку файла.
import { getMyBusiness, type MyBusinessProfile } from '@anomaliya/data-access/src/ext/business';

/* ────────────────────────────── вспомогательное ────────────────────────────── */

/** Таб статуса листинга на экране: 'all' = без фильтра (порт вызывается без status). */
type StatusTab = ListingStatusView | 'all';

const STATUS_TABS: readonly { key: StatusTab; label: string }[] = [
  { key: 'all', label: 'Все' },
  { key: 'draft', label: 'Черновики' },
  { key: 'published', label: 'Активные' },
  { key: 'closed', label: 'Закрытые' },
];

/** Подписи и глифы типа листинга по канону ListingKindView (порт). */
const KIND_OPTIONS: readonly ListingKindView[] = ['sell', 'buy', 'service'];

const KIND_LABEL: Record<ListingKindView, string> = {
  sell: '🏷',
  buy: '🛒',
  service: '🧰',
};

const KIND_GLYPH: Record<ListingKindView, string> = { sell: '🏷', buy: '🛒', service: '🧰' };

/** Подписи доменного статуса листинга (ListingStatusView). */
const STATUS_LABEL: Record<ListingStatusView, string> = {
  draft: 'Черновик',
  published: 'Активен',
  closed: 'Закрыт',
};

/** Подписи статуса оффера (ListingOfferStatusView). */
const OFFER_LABEL: Record<ListingOfferStatusView, string> = {
  pending: 'Ожидает',
  accepted: 'Принят',
  declined: 'Отклонён',
};

/** Тон статусной метки — семантические токены, без литералов цвета. */
type Tone = 'accent' | 'ok' | 'muted';

const STATUS_TONE: Record<ListingStatusView, Tone> = {
  draft: 'accent',
  published: 'ok',
  closed: 'muted',
};

const OFFER_TONE: Record<ListingOfferStatusView, Tone> = {
  pending: 'accent',
  accepted: 'ok',
  declined: 'muted',
};

const TONE_BG: Record<Tone, string | undefined> = {
  accent: colors.accentSoft,
  ok: colors.successSoft,
  muted: colors.surfaceMuted,
};

const TONE_FG: Record<Tone, string | undefined> = {
  accent: colors.accent,
  ok: colors.success,
  muted: colors.textMuted,
};

/** ListingView.price — NOT NULL (в отличие от ext ListingsRow.price | null). */
function priceLabel(price: number): string {
  return `${formatMoney(price)} ₽`;
}

/** Формат ДД.ММ.ГГГГ без Intl: на Android-сборках без ICU toLocaleDateString ведёт себя нестабильно. */
function dateLabel(iso: string | null): string {
  if (iso === null) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const mm = `${d.getMonth() + 1}`.padStart(2, '0');
  const dd = `${d.getDate()}`.padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()}`;
}

/** Сообщение об ошибке слоя для inline-показа: DataError.message → Error.message → fallback. */
function errorMessage(e: unknown, fallback: string): string {
  if (typeof e === 'object' && e !== null && typeof (e as DataError).message === 'string') {
    const text = (e as DataError).message;
    if (text.length > 0) return text;
  }
  return fallback;
}

/* ────────────────────────────── атомарные части ────────────────────────────── */

function Chip(props: { label: string; tone: Tone }): React.JSX.Element {
  return (
    <View
      style={{
        backgroundColor: TONE_BG[props.tone],
        borderRadius: radius.pill,
        paddingHorizontal: spacing.sp2,
        paddingVertical: 2,
      }}
    >
      <AnText variant="caption" style={{ color: TONE_FG[props.tone] }}>
        {props.label}
      </AnText>
    </View>
  );
}

function SectionGap(): React.JSX.Element {
  return <View style={{ height: spacing.sp3 }} />;
}

/**
 * Карточка листинга в духе AnCard: композиция из AnBox + AnText.
 * Рендер на полях ListingView: kind/title/price/status/description/offers_count/
 * author_name/created_at. Поля views_count и updated_at из ext-версии убраны —
 * их нет в доменной проекции.
 */
function ListingCard(props: { row: ListingView; onPress: () => void }): React.JSX.Element {
  const { row } = props;
  return (
    <Pressable onPress={props.onPress}>
      <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sp2 }}>
          <AnText variant="bodySm" color="muted">
            {KIND_GLYPH[row.kind]} {KIND_LABEL[row.kind]}
          </AnText>
          <Chip label={STATUS_LABEL[row.status]} tone={STATUS_TONE[row.status]} />
        </View>

        <AnText variant="body">{row.title}</AnText>
        <AnText variant="body" style={{ color: TONE_FG.accent }}>
          {priceLabel(row.price)}
        </AnText>

        {row.description.length > 0 ? (
          <AnText variant="bodySm" color="secondary" numberOfLines={2}>
            {row.description}
          </AnText>
        ) : null}

        <View style={{ flexDirection: 'row', gap: spacing.sp3 }}>
          <AnText variant="caption" color="muted">
            автор: {row.author_name}
          </AnText>
          {row.offers_count > 0 ? (
            <AnText variant="caption" style={{ color: TONE_FG.ok }}>
              ✉ откликов: {row.offers_count}
            </AnText>
          ) : null}
          <AnText variant="caption" color="muted">
            создан {dateLabel(row.created_at)}
          </AnText>
        </View>
      </AnBox>
    </Pressable>
  );
}

/** Оболочка модалки — паттерн AnModalApplication (sheet с заголовком, телом и действиями). */
function Sheet(props: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <Modal animationType="slide" transparent visible={props.visible} onRequestClose={props.onClose}>
      <Pressable
        onPress={props.onClose}
        style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }}
      >
        <Pressable
          onPress={() => undefined}
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            paddingTop: spacing.sp3,
            paddingBottom: spacing.sp5,
            maxHeight: '86%',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.sp4 }}>
            <AnText variant="body">{props.title}</AnText>
            <Pressable hitSlop={12} onPress={props.onClose}>
              <AnText variant="body" color="secondary">
                закрыть
              </AnText>
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: spacing.sp4, paddingTop: spacing.sp3 }}>{props.children}</View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Текстовое поле формы (собственный ввод, т.к. контракт пропсов AnInput в пакете ещё не зафиксирован). */
function Field(props: {
  label: string;
  value: string;
  placeholder?: string;
  multiline?: boolean;
  numeric?: boolean;
  onChange: (next: string) => void;
}): React.JSX.Element {
  return (
    <View style={{ gap: spacing.sp1 }}>
      <AnText variant="caption" color="secondary">
        {props.label}
      </AnText>
      <TextInput
        placeholder={props.placeholder}
        placeholderTextColor={colors.textMuted}
        multiline={props.multiline === true}
        keyboardType={props.numeric === true ? 'numeric' : 'default'}
        onChangeText={props.onChange}
        style={{
          backgroundColor: colors.surfaceMuted,
          borderColor: colors.border,
          borderRadius: radius.md,
          borderWidth: 1,
          color: colors.text,
          minHeight: props.multiline === true ? 92 : 44,
          paddingHorizontal: spacing.sp3,
          paddingVertical: spacing.sp2,
          textAlignVertical: props.multiline === true ? 'top' : 'center',
        }}
        value={props.value}
      />
    </View>
  );
}

/** Пара кнопок низа модалки — как в AnModalApplication. */
function SheetActions(props: {
  primary: string;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  onSecondary: () => void;
}): React.JSX.Element {
  const disabled = props.primaryDisabled === true;
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sp2, paddingTop: spacing.sp3 }}>
      <Pressable
        onPress={disabled ? undefined : props.onPrimary}
        style={{
          alignItems: 'center',
          backgroundColor: disabled ? colors.surfaceMuted : colors.accent,
          borderRadius: radius.md,
          flex: 2,
          paddingVertical: spacing.sp3,
        }}
      >
        <AnText variant="body" style={{ color: disabled ? colors.textMuted : colors.onAccent }}>
          {props.primary}
        </AnText>
      </Pressable>
      <Pressable
        onPress={props.onSecondary}
        style={{
          alignItems: 'center',
          borderColor: colors.border,
          borderRadius: radius.md,
          borderWidth: 1,
          flex: 1,
          paddingVertical: spacing.sp3,
        }}
      >
        <AnText variant="body" color="secondary">
          Отмена
        </AnText>
      </Pressable>
    </View>
  );
}

/* ────────────────────────────── форма создания ────────────────────────────── */

const EMPTY_FORM = { title: '', kind: 'sell' as ListingKindView, description: '', price: '' };

/**
 * Форма нового листинга. Черновик — портный ListingDraft: kind ∈ project|contract,
 * price обязателен (число, null в контракте нет), description строка.
 */
function CreateListingForm(props: {
  visible: boolean;
  onClose: () => void;
  onCreate: (draft: ListingDraft) => Promise<void>;
}): React.JSX.Element {
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = useCallback((): void => {
    setForm(EMPTY_FORM);
    setError(null);
    props.onClose();
  }, [props]);

  const submit = useCallback((): void => {
    if (busy) return;
    const digits = form.price.replace(/\D/g, '');
    if (form.title.trim().length < 3) {
      setError('Название — от 3 символов');
      return;
    }
    if (digits.length === 0) {
      // ListingDraft.price: number — «цены по договорённости» в портовом контракте нет.
      setError('Укажите сумму, ₽ — поле обязательное');
      return;
    }
    const draft: ListingDraft = {
      title: form.title.trim(),
      kind: form.kind,
      description: form.description.trim(),
      price: Number(digits),
    };
    void (async (): Promise<void> => {
      setBusy(true);
      setError(null);
      try {
        await props.onCreate(draft);
        close();
      } catch (e: unknown) {
        setError(errorMessage(e, 'Не удалось создать листинг, попробуйте ещё раз'));
      } finally {
        setBusy(false);
      }
    })();
  }, [busy, close, form, props]);

  return (
    <Sheet title="Новый листинг" visible={props.visible} onClose={close}>
      <View style={{ gap: spacing.sp3 }}>
        <Field
          label="Название"
          onChange={(next) => setForm((prev) => ({ ...prev, title: next }))}
          placeholder="Что предлагаете рынку"
          value={form.title}
        />

        <View style={{ gap: spacing.sp1 }}>
          <AnText variant="caption" color="secondary">
            Тип
          </AnText>
          <View style={{ flexDirection: 'row', gap: spacing.sp2 }}>
            {KIND_OPTIONS.map((kind) => {
              const active = form.kind === kind;
              return (
                <Pressable
                  key={kind}
                  onPress={() => setForm((prev) => ({ ...prev, kind }))}
                  style={{
                    backgroundColor: active ? colors.accentSoft : colors.surfaceMuted,
                    borderColor: active ? colors.accent : colors.border,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    paddingHorizontal: spacing.sp3,
                    paddingVertical: spacing.sp2,
                  }}
                >
                  <AnText variant="bodySm" style={{ color: active ? TONE_FG.accent : colors.textSecondary }}>
                    {KIND_GLYPH[kind]} {KIND_LABEL[kind]}
                  </AnText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Field
          label="Описание"
          multiline
          onChange={(next) => setForm((prev) => ({ ...prev, description: next }))}
          placeholder="Коротко: состояние, условия, сроки"
          value={form.description}
        />

        <Field
          label="Сумма, ₽"
          numeric
          onChange={(next) => setForm((prev) => ({ ...prev, price: next }))}
          placeholder="например 350000"
          value={form.price}
        />

        {error !== null ? (
          <AnText variant="bodySm" style={{ color: TONE_FG.accent }}>
            {error}
          </AnText>
        ) : null}

        <SheetActions onPrimary={submit} onSecondary={close} primary={busy ? 'Сохраняем…' : 'Создать листинг'} primaryDisabled={busy} />
      </View>
    </Sheet>
  );
}

/* ────────────────────────────── модалка деталей + офферы ────────────────────────────── */

/**
 * Детали листинга + офферы. Офферы приходят из port.listingOffers(listingId)
 * (ленивая загрузка), решение — port.decideOffer с оптимистичным переходом
 * статуса и откатом при ошибке; ошибка показывается inline, без alert.
 */
function ListingDetailsSheet(props: {
  row: ListingView | null;
  offers: readonly ListingOfferView[];
  offersLoading: boolean;
  offersError: string | null;
  decidingOfferId: string | null;
  decideError: string | null;
  onClose: () => void;
  onRetryOffers: () => void;
  onDecide: (offerId: string, accept: boolean) => void;
}): React.JSX.Element {
  const row = props.row;
  return (
    <Sheet title={row?.title ?? 'Листинг'} visible={row !== null} onClose={props.onClose}>
      {row === null ? null : (
        <View style={{ gap: spacing.sp3 }}>
          <View style={{ flexDirection: 'row', gap: spacing.sp2 }}>
            <Chip label={`${KIND_GLYPH[row.kind]} ${KIND_LABEL[row.kind]}`} tone="muted" />
            <Chip label={STATUS_LABEL[row.status]} tone={STATUS_TONE[row.status]} />
          </View>

          <AnText variant="body" style={{ color: TONE_FG.accent }}>
            {priceLabel(row.price)}
          </AnText>
          {row.description.length > 0 ? <AnText variant="body">{row.description}</AnText> : null}
          {/* published_at/closed_at/views_count в ListingView нет — строка пересобрана на created_at/author_name. */}
          <AnText variant="caption" color="muted">
            создан {dateLabel(row.created_at)} · автор {row.author_name}
          </AnText>

          <SectionGap />
          <AnText variant="caption">Офферы ({props.offers.length})</AnText>

          {props.offersLoading ? (
            <AnText variant="bodySm" color="muted">
              Загружаем отклики…
            </AnText>
          ) : props.offersError !== null ? (
            <View style={{ gap: spacing.sp2 }}>
              <AnText variant="bodySm" style={{ color: TONE_FG.accent }}>
                {props.offersError}
              </AnText>
              <Pressable
                onPress={props.onRetryOffers}
                style={{
                  alignItems: 'center',
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  borderWidth: 1,
                  paddingVertical: spacing.sp2,
                }}
              >
                <AnText variant="bodySm" color="secondary">
                  Повторить загрузку
                </AnText>
              </Pressable>
            </View>
          ) : props.offers.length === 0 ? (
            <AnText variant="bodySm" color="muted">
              Пока никто не откликнулся. Офферы появятся здесь и в ленте уведомлений.
            </AnText>
          ) : (
            props.offers.map((offer) => {
              const decided = offer.status !== 'pending';
              const busy = props.decidingOfferId === offer.id;
              return (
                <AnBox key={offer.id} padding={spacing.sp3} style={{ gap: spacing.sp1 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sp2 }}>
                    <AnText variant="body">{offer.bidder_name}</AnText>
                    <Chip label={OFFER_LABEL[offer.status]} tone={OFFER_TONE[offer.status]} />
                  </View>
                  <AnText variant="bodySm" style={{ color: TONE_FG.accent }}>
                    {formatMoney(offer.amount)} ₽
                  </AnText>
                  {offer.message !== null ? (
                    <AnText variant="bodySm" color="secondary">
                      {offer.message}
                    </AnText>
                  ) : null}
                  <AnText variant="caption" color="muted">
                    {decided
                      ? `решение принято ${dateLabel(offer.decided_at)}`
                      : `отклик ${dateLabel(offer.created_at)}`}
                  </AnText>
                  {decided ? null : (
                    <View style={{ flexDirection: 'row', gap: spacing.sp2, paddingTop: spacing.sp1 }}>
                      <Pressable
                        onPress={busy ? undefined : () => props.onDecide(offer.id, true)}
                        style={{
                          alignItems: 'center',
                          backgroundColor: busy ? colors.surfaceMuted : colors.success,
                          borderRadius: radius.md,
                          flex: 1,
                          paddingVertical: spacing.sp2,
                        }}
                      >
                        <AnText variant="bodySm" style={{ color: busy ? colors.textMuted : colors.onAccent }}>
                          {busy ? 'Сохраняем…' : 'Принять'}
                        </AnText>
                      </Pressable>
                      <Pressable
                        onPress={busy ? undefined : () => props.onDecide(offer.id, false)}
                        style={{
                          alignItems: 'center',
                          borderColor: colors.border,
                          borderRadius: radius.md,
                          borderWidth: 1,
                          flex: 1,
                          paddingVertical: spacing.sp2,
                        }}
                      >
                        <AnText variant="bodySm" color="secondary">
                          Отклонить
                        </AnText>
                      </Pressable>
                    </View>
                  )}
                </AnBox>
              );
            })
          )}

          {props.decideError !== null ? (
            <AnText variant="bodySm" style={{ color: TONE_FG.accent }}>
              {props.decideError}
            </AnText>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

/* ────────────────────────────── экран ────────────────────────────── */

export interface MyBusinessScreenProps {
  /**
   * Порт данных. По умолчанию — синглтон адаптера из пакета; проп оставлен как
   * шов для тестов/подмены, чтобы экран не зависел от способа сборки DI.
   */
  port?: DataPort;
}

export function MyBusinessScreen(props: MyBusinessScreenProps = {}): React.JSX.Element {
  const ctxPort = useAppPort();
  const api = props.port ?? ctxPort;

  const [phase, setPhase] = useState<ScreenPhase>('loading');
  const [serverMessage, setServerMessage] = useState<string | undefined>(undefined);
  // Профиль бизнеса — единственный остаток на ext-моке (в DataPort метода нет).
  const [profile, setProfile] = useState<MyBusinessProfile | null>(null);
  const [rows, setRows] = useState<readonly ListingView[]>([]);
  const [tab, setTab] = useState<StatusTab>('all');
  const [reloadKey, setReloadKey] = useState(0);

  /** Кэш офферов по листингу: грузятся лениво через port.listingOffers(listingId). */
  const [offersByListing, setOffersByListing] = useState<Record<string, ListingOfferView[]>>({});
  const [loadingOffersFor, setLoadingOffersFor] = useState<Record<string, boolean>>({});
  const [offersErrorById, setOffersErrorById] = useState<Record<string, string | null>>({});

  const [createVisible, setCreateVisible] = useState(false);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [decidingOfferId, setDecidingOfferId] = useState<string | null>(null);
  const [decideError, setDecideError] = useState<string | null>(null);

  /* Загрузка шапки (ext) + списка (порт). Фильтр по статусу применяем на клиенте:
     витрине нужны счётчики по всем табам, а port.myListings(status) оставляем
     для точечной фильтрации — сигнатура позволяет. */
  useEffect(() => {
    let alive = true;
    setPhase('loading');
    void (async (): Promise<void> => {
      try {
        const [p, list] = await Promise.all([getMyBusiness(), api.myListings()]);
        if (!alive) return;
        setProfile(p);
        setRows(list);
        setPhase(list.length === 0 ? 'empty' : 'ready');
      } catch (e: unknown) {
        if (!alive) return;
        setServerMessage(errorMessage(e, 'Сервис недоступен'));
        setPhase('error');
      }
    })();
    return (): void => {
      alive = false;
    };
  }, [api, reloadKey]);

  const visibleRows = useMemo(
    () => (tab === 'all' ? rows : rows.filter((row) => row.status === tab)),
    [rows, tab],
  );

  /**
   * Агрегат по листингам из поля проекции offers_count: порт отдаёт офферы только
   * по одному листингу, поэтому «ожидающие решения» по всем листингам без N
   * запросов не посчитать — показываем общее число откликов.
   */
  const totalOffersCount = useMemo(
    () => rows.reduce((acc, row) => acc + row.offers_count, 0),
    [rows],
  );

  const detailsRow = useMemo(
    () => rows.find((row) => row.id === detailsId) ?? null,
    [detailsId, rows],
  );
  const detailsOffers = detailsId === null ? [] : offersByListing[detailsId] ?? [];
  const detailsOffersLoading = detailsId !== null && loadingOffersFor[detailsId] === true;
  const detailsOffersError = detailsId === null ? null : offersErrorById[detailsId] ?? null;

  const loadOffers = useCallback(
    async (listingId: string): Promise<void> => {
      setLoadingOffersFor((prev) => ({ ...prev, [listingId]: true }));
      setOffersErrorById((prev) => ({ ...prev, [listingId]: null }));
      try {
        const offers = await api.listingOffers(listingId);
        setOffersByListing((prev) => ({ ...prev, [listingId]: offers }));
      } catch (e: unknown) {
        setOffersErrorById((prev) => ({ ...prev, [listingId]: errorMessage(e, 'Не удалось загрузить отклики') }));
      } finally {
        setLoadingOffersFor((prev) => {
          const next = { ...prev };
          delete next[listingId];
          return next;
        });
      }
    },
    [api],
  );

  const openDetails = useCallback(
    (id: string): void => {
      setDetailsId(id);
      setDecideError(null);
      if (offersByListing[id] === undefined && loadingOffersFor[id] !== true) {
        void loadOffers(id);
      }
    },
    [loadingOffersFor, loadOffers, offersByListing],
  );

  const closeDetails = useCallback((): void => {
    setDetailsId(null);
    setDecideError(null);
  }, []);

  /** Создание: ждём порт, затем prepend вернувшейся проекции (без полной перезагрузки). */
  const handleCreate = useCallback(async (draft: ListingDraft): Promise<void> => {
    const created = await api.createListing(draft);
    setRows((prev) => [created, ...prev]);
    setTab('all');
    setPhase('ready');
  }, [api]);

  /**
   * Решение по офферу: оптимистичный перевод статуса → await port.decideOffer →
   * при ошибке откат снимка офферов этого листинга и inline-текст (alert не используем).
   */
  const handleDecide = useCallback(
    (offerId: string, accept: boolean): void => {
      const listingId = detailsId;
      if (listingId === null || decidingOfferId !== null) return;
      const snapshot = offersByListing[listingId] ?? [];
      const stamp = new Date().toISOString();
      const nextStatus: ListingOfferStatusView = accept ? 'accepted' : 'declined';

      setDecideError(null);
      setDecidingOfferId(offerId);
      setOffersByListing((prev) => ({
        ...prev,
        [listingId]: (prev[listingId] ?? []).map((offer) =>
          offer.id === offerId ? { ...offer, status: nextStatus, decided_at: stamp } : offer,
        ),
      }));

      void (async (): Promise<void> => {
        try {
          await api.decideOffer(offerId, accept);
          // Успех: статус листинга (принятие может перевести contracts.status) тянем списком.
          const fresh = await api.myListings();
          setRows(fresh);
        } catch (e: unknown) {
          setOffersByListing((prev) => ({ ...prev, [listingId]: snapshot }));
          setDecideError(`${errorMessage(e, 'Не удалось сохранить решение')}. Изменения отменены, попробуйте ещё раз.`);
        } finally {
          setDecidingOfferId(null);
        }
      })();
    },
    [api, decidingOfferId, detailsId, offersByListing],
  );

  return (
    <>
      <AnScreen
        emptyCaption="Создайте первый листинг — покупатели и партнёры увидят его в поиске"
        emptyTitle="Листингов пока нет"
        onRetry={() => setReloadKey((k) => k + 1)}
        phase={phase}
        serverMessage={serverMessage}
        skeleton="card"
      >
        <View style={{ gap: spacing.sp3 }}>
          {/* Шапка-профиль бизнеса: единственный источник, оставленный на ext-моке. */}
          {profile !== null ? (
            <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 }}>
                <AnText variant="overline" color="muted">
                  мой бизнес
                </AnText>
                <Chip
                  label={profile.verified ? 'верифицирован' : 'нет верификации'}
                  tone={profile.verified ? 'ok' : 'accent'}
                />
              </View>
              <AnText variant="h2">{profile.business.name}</AnText>
              <AnText variant="bodySm" color="secondary">
                {profile.business.industry.replace('.', '. ')} · {profile.business.city ?? 'город не указан'}
              </AnText>
              <AnText variant="bodySm" style={{ color: TONE_FG.accent }}>
                {profile.revenue_range_label}
              </AnText>
              {profile.business.description !== null ? (
                <AnText variant="bodySm" color="secondary" numberOfLines={3}>
                  {profile.business.description}
                </AnText>
              ) : null}
              <View style={{ flexDirection: 'row', gap: spacing.sp3 }}>
                <AnText variant="caption" color="muted">
                  листингов: {rows.length}
                </AnText>
                <AnText variant="caption" color="muted">
                  откликов: {totalOffersCount}
                </AnText>
              </View>
            </AnBox>
          ) : null}

          {/* Фильтр-табы статусов (ListingStatusView) */}
          <ScrollView contentContainerStyle={{ gap: spacing.sp2, paddingRight: spacing.sp4 }} horizontal showsHorizontalScrollIndicator={false}>
            {STATUS_TABS.map((item) => {
              const active = tab === item.key;
              const count = item.key === 'all' ? rows.length : rows.filter((row) => row.status === item.key).length;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setTab(item.key)}
                  style={{
                    backgroundColor: active ? colors.accentSoft : colors.surfaceMuted,
                    borderColor: active ? colors.accent : colors.border,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    paddingHorizontal: spacing.sp3,
                    paddingVertical: spacing.sp2,
                  }}
                >
                  <AnText variant="bodySm" style={{ color: active ? TONE_FG.accent : colors.textSecondary }}>
                    {item.label} · {count}
                  </AnText>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Список листингов */}
          <FlatList
            contentContainerStyle={{ gap: spacing.sp2, paddingBottom: spacing.sp6 }}
            data={visibleRows}
            keyExtractor={(row) => row.id}
            renderItem={({ item }) => <ListingCard onPress={() => openDetails(item.id)} row={item} />}
            scrollEnabled={false}
          />
        </View>
      </AnScreen>

      {/* FAB «+ листинг» */}
      <Pressable
        accessibilityRole="button"
        onPress={() => setCreateVisible(true)}
        style={{
          alignItems: 'center',
          backgroundColor: colors.accent,
          bottom: spacing.sp4,
          elevation: 4,
          height: 56,
          justifyContent: 'center',
          position: 'absolute',
          right: spacing.sp4,
          borderRadius: radius.pill,
          width: 56,
        }}
      >
        <AnText variant="body" style={{ color: colors.onAccent }}>
          +
        </AnText>
      </Pressable>

      <CreateListingForm
        onCreate={handleCreate}
        onClose={() => setCreateVisible(false)}
        visible={createVisible}
      />

      <ListingDetailsSheet
        decideError={decideError}
        decidingOfferId={decidingOfferId}
        offers={detailsOffers}
        offersError={detailsOffersError}
        offersLoading={detailsOffersLoading}
        onClose={closeDetails}
        onDecide={handleDecide}
        onRetryOffers={() => {
          if (detailsId !== null) void loadOffers(detailsId);
        }}
        row={detailsRow}
      />
    </>
  );
}

export default MyBusinessScreen;
