/**
 * E80_Rating — лидерборд личного рейтинга (домен ДЕСЯТКИ/РЕЙТИНГИ/ЧЕЛЛЕНДЖИ).
 *
 * Состав экрана:
 *  · фильтр сезона (неделя / месяц / сезон) и фильтр десятка (чипсы, горизонтальный скролл);
 *  · список топ-20: место · AnAvatar · ник · очки;
 *  · своя строка закреплена снизу (sticky-плашка), даже если пользователя нет в видимой части списка.
 *
 * Состояния G-3 обязательны: все данные идут через useAsyncResource → AnScreen(phase).
 * Источник данных — DataPort (useAppPort): port.leaderboard(period, tenId?) и
 * port.auth.currentUser(); прямые импорты ext/tens удалены. Фильтры периода и десятка
 * передаются аргументами прямо в leaderboard. При переходе на PostgREST меняется
 * только адаптер порта, вёрстка не трогается.
 *
 * Перепроецирование рендера: ext-LeaderboardEntry → портовый LeaderRowView
 * (packages/data-access/src/types.ts). Таблица соответствия старый ext-поле → новое View:
 *  · entry.position        → row.position            (место, без изменений)
 *  · entry.display_name    → row.name                (ник)
 *  · entry.user_id         → row.subject_id          (key списка, подсветка своей строки)
 *  · entry.points          → row.total_points        (очки)
 *  · entry.avatar_url      → —                       TODO: в LeaderRowView нет URL аватара;
 *                                                      рендерим инициалы (AnAvatar uri=null).
 *                                                      row.color есть, но AnAvatar не принимает
 *                                                      подцветку эмблемы — уточнить контракт у D1.
 *  · entry.ten_name        → —                       TODO: имени десятки у user-строк в View нет;
 *                                                      в подписи рендерим тип субъекта.
 *  · entry.is_captain      → —                       TODO: пометки капитана в View нет.
 *  · entry.rank_badge      → —                       TODO: ранг-бейджа в View нет — AnBadgeRank убран
 *  · entry.rank_label      → —                          из строки до появления полей.
 *  · MY_USER_ID (константа мока) → port.auth.currentUser().id (подсветка/sticky своей строки).
 *  · getTens()             → строки port.leaderboard('season') с subject_type='ten'
 *                            TODO: метода «список десяток» в порту нет; чипсы фильтра строятся
 *                            из сезонного лидерборда, заменить при появлении выделенного метода.
 *
 * Контракты ui-kit, используемые здесь (уточняются у D1 при сборке стека):
 *  · AnAvatar — { uri, name } (инициалы при uri = null)
 * Никаких прямых импортов Tamagui/RN-примитивов в обход ui-kit для типографики: текст — только AnText.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import { AnAvatar, AnBox, AnScreen, AnText } from '@anomaliya/ui-kit';
import type { ScreenPhase } from '@anomaliya/ui-kit';

import type { LeaderboardPeriod, LeaderRowView } from '@anomaliya/data-access/src/types';

import { useAppPort } from '../hooks/useAppPort';
import { useAsyncResource } from '../hooks/useAsyncResource';

/* ─────────────────────────── фильтры ─────────────────────────── */

type SeasonFilter = LeaderboardPeriod;

const SEASON_TABS: ReadonlyArray<{ value: SeasonFilter; label: string }> = [
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
  { value: 'season', label: 'Сезон' },
];

const ALL_TENS = '__all__';

interface TenChip {
  readonly id: string;
  readonly label: string;
}

/** Ресурс списка: строки лидерборда + id текущего пользователя (для своей строки). */
interface RatingResource {
  readonly rows: readonly LeaderRowView[];
  readonly myId: string | null;
}

function Chip(props: {
  label: string;
  active: boolean;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: props.active }}
      hitSlop={6}
      onPress={props.onPress}
      style={[styles.chip, props.active ? styles.chipActive : null]}
    >
      <AnText variant="bodySm" color={props.active ? 'secondary' : 'muted'}>
        {props.label}
      </AnText>
    </Pressable>
  );
}

/* ─────────────────────────── строка лидерборда ─────────────────────────── */

function LeaderRow(props: {
  row: LeaderRowView;
  highlight: boolean;
}): React.JSX.Element {
  const { row } = props;
  // Подпись вместо прежних «ten_name · капитан»: в LeaderRowView этих полей нет
  // (TODO см. шапку файла), пока показываем тип субъекта строки.
  const subjectLabel =
    row.subject_type === 'ten' ? 'десятка' : row.subject_type === 'clan' ? 'клан' : 'участник';
  return (
    <AnBox
      padding={spacing.sp3}
      style={[styles.row, props.highlight ? styles.rowMine : null]}
    >
      <View style={styles.place}>
        <AnText variant="bodySm" color="muted">
          {row.position}
        </AnText>
      </View>
      {/* TODO: URL аватара в LeaderRowView отсутствует — инициалы от имени;
          row.color не применяется (AnAvatar не принимает цвет эмблемы). */}
      <AnAvatar uri={null} name={row.name} />
      <View style={styles.rowMain}>
        <AnText variant="bodySm">{row.name}</AnText>
        <AnText variant="caption" color="muted">
          {subjectLabel}
        </AnText>
      </View>
      {/* TODO: rank_badge / rank_label в View нет — AnBadgeRank скрыт до появления полей. */}
      <View style={styles.points}>
        <AnText variant="bodySm">{row.total_points}</AnText>
      </View>
    </AnBox>
  );
}

/* ─────────────────────────── список (пересоздаётся по фильтрам) ─────────────────────────── */

function RatingListBody(props: {
  season: SeasonFilter;
  tenId: string | null;
}): React.JSX.Element {
  const port = useAppPort();
  // Загрузка портом: период и десяток — аргументы leaderboard(); id текущего
  // пользователя берём тем же ресурсом (порт auth), чтобы состояния G-3 остались атомарными.
  const res = useAsyncResource(
    port,
    async (): Promise<RatingResource> => {
      const [rows, me] = await Promise.all([
        port.leaderboard(props.season, props.tenId ?? undefined),
        port.auth.currentUser(),
      ]);
      return { rows, myId: me?.id ?? null };
    },
    {
      emptyWhen: (data: unknown) => {
        const d = data as RatingResource | undefined;
        return d !== undefined && d.rows.length === 0;
      },
    },
  );
  const phase: ScreenPhase = res.phase;

  const data = (res.data as RatingResource | undefined) ?? null;
  const rows = data?.rows ?? [];
  const myId = data?.myId ?? null;
  const mine = useMemo(
    () => (myId === null ? null : rows.find((r) => r.subject_id === myId) ?? null),
    [rows, myId],
  );

  return (
    <AnScreen
      phase={phase}
      skeleton="list"
      serverMessage={res.error?.message}
      onRetry={res.retry}
      emptyTitle="Рейтинг пуст"
      emptyCaption="В этом периоде очков пока нет — закройте первую сделку"
    >
      <View style={styles.listWrap}>
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {rows.map((row) => (
            <LeaderRow
              key={`${row.subject_type}:${row.subject_id}`}
              row={row}
              highlight={myId !== null && row.subject_id === myId}
            />
          ))}
          <View style={styles.bottomSpacer} />
        </ScrollView>

        {/* Своя строка закреплена снизу — видна всегда, независимо от позиции и скролла. */}
        {mine ? (
          <View style={styles.stickyBar} pointerEvents="box-none">
            <LeaderRow row={mine} highlight />
          </View>
        ) : null}
      </View>
    </AnScreen>
  );
}

/* ─────────────────────────── экран ─────────────────────────── */

export interface E80RatingProps {
  /** Стартовый фильтр сезона (из навигационного параметра, когда стек подключат). */
  initialSeason?: SeasonFilter;
  /** Стартовый фильтр десятка: null — все десятки. */
  initialTenId?: string | null;
}

export function E80_Rating(props: E80RatingProps = {}): React.JSX.Element {
  const [season, setSeason] = useState<SeasonFilter>(props.initialSeason ?? 'season');
  const [tenId, setTenId] = useState<string | null>(props.initialTenId ?? null);

  const port = useAppPort();
  // TODO(data-port): метода «список десяток» в DataPort нет — чипсы фильтра собираются
  // из сезонного лидерборда (subject_type='ten'); заменить на выделенный метод порта.
  const tensRes = useAsyncResource(port, () => port.leaderboard('season'));

  const chips: TenChip[] = useMemo(() => {
    const rows = (tensRes.data as LeaderRowView[] | undefined) ?? [];
    return [
      { id: ALL_TENS, label: 'Все десятки' },
      ...rows
        .filter((r) => r.subject_type === 'ten')
        .map((r) => ({ id: r.subject_id, label: r.name })),
    ];
  }, [tensRes.data]);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <AnText variant="overline" color="secondary">
          E80 · РЕЙТИНГ
        </AnText>
        <AnText variant="h2">Лидерборд сезона</AnText>

        <View style={styles.filters}>
          <View style={styles.chipRow}>
            {SEASON_TABS.map((tab) => (
              <Chip
                key={tab.value}
                label={tab.label}
                active={season === tab.value}
                onPress={() => setSeason(tab.value)}
              />
            ))}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {chips.map((chip) => {
              const value = chip.id === ALL_TENS ? null : chip.id;
              return (
                <Chip
                  key={chip.id}
                  label={chip.label}
                  active={tenId === value}
                  onPress={() => setTenId(value)}
                />
              );
            })}
          </ScrollView>
        </View>
      </View>

      {/* key → полный перезапрос ресурса при смене фильтра (стабильные состояния G-3):
          season уходит в leaderboard как period, tenId — вторым аргументом. */}
      <RatingListBody key={`${season}|${tenId ?? ALL_TENS}`} season={season} tenId={tenId} />
    </View>
  );
}

/* ─────────────────────────── стили (layout-only, токены — spacing) ─────────────────────────── */

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: spacing.sp2, paddingHorizontal: spacing.sp4, paddingTop: spacing.sp3 },
  filters: { gap: spacing.sp2 },
  chipRow: { flexDirection: 'row', gap: spacing.sp2, paddingRight: spacing.sp4 },
  chip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.sp2,
    paddingHorizontal: spacing.sp3,
  },
  chipActive: { borderWidth: 1 },
  listWrap: { flex: 1 },
  list: { padding: spacing.sp4, gap: spacing.sp2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 },
  rowMine: { borderWidth: 1 },
  place: { width: 24, textAlign: 'right' },
  rowMain: { flex: 1, gap: 2 },
  points: { minWidth: 44, textAlign: 'right' },
  bottomSpacer: { height: spacing.sp5 + spacing.sp5 },
  stickyBar: {
    position: 'absolute',
    left: spacing.sp4,
    right: spacing.sp4,
    bottom: spacing.sp3,
  },
});

export default E80_Rating;
