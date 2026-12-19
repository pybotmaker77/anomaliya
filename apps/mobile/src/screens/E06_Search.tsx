/**
 * E06 — Глобальный поиск (волна «Уведомления + Поиск»). Файл НОВЫЙ, общие модули не тронуты.
 *
 * Источник: searchAll() из '@anomaliya/data-access' (ext/notifications.ts) — мок по
 * BlogPostsRow / UsersRow / EventsCalendarRow / ProjectsRow из @anomaliya/types.
 * Дебаунс ввода 300 мс; секции: посты / люди / события / проекты; подсветка совпадений
 * простым split по запросу (без регэкспов); пустое состояние — AnEmptyState.
 *
 * Приём RN-safe: результаты живут во вложенном компоненте с key={debouncedQuery}, поэтому
 * useAsyncResource стартует заново на каждый запрос и фазы (загрузка/пусто/ошибка) отдаёт
 * AnScreen без ручного управления состояниями.
 *
 * Допущение по API ui-kit: AnInput принимает value / onChangeText / placeholder
 * (контролируемый ввод в стиле RN). Если в AnInputProps имена иные — правка в одной строке.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import type { BlogPostsRow, EventsCalendarRow, ProjectsRow, UsersRow } from '@anomaliya/types';
import {
  AnBox,
  AnEmptyState,
  AnInput,
  AnScreen,
  AnText,
} from '@anomaliya/ui-kit';
import { searchAll } from '@anomaliya/data-access';

import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

const DEBOUNCE_MS = 300;

/* ------------------------------- подсветка ------------------------------- */

interface HighlightPart {
  text: string;
  hit: boolean;
}

/** Простейший split по подстроке без учёта регистра; регэкспы не используем. */
function splitHighlight(source: string, query: string): HighlightPart[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) {
    return [{ text: source, hit: false }];
  }
  const lowerSource = source.toLowerCase();
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (;;) {
    const found = lowerSource.indexOf(needle, cursor);
    if (found === -1) {
      parts.push({ text: source.slice(cursor), hit: false });
      break;
    }
    if (found > cursor) {
      parts.push({ text: source.slice(cursor, found), hit: false });
    }
    parts.push({ text: source.slice(found, found + needle.length), hit: true });
    cursor = found + needle.length;
  }
  return parts;
}

function HighlightText(props: {
  source: string;
  query: string;
  variant?: 'body' | 'bodySm';
}): React.JSX.Element {
  const variant = props.variant ?? 'bodySm';
  const parts = splitHighlight(props.source, props.query);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {parts.map((part, index) =>
        part.hit ? (
          <AnText key={`${index}-hit`} variant={variant} color="secondary">
            {part.text}
          </AnText>
        ) : (
          <AnText key={`${index}-plain`} variant={variant}>
            {part.text}
          </AnText>
        ),
      )}
    </View>
  );
}

/* -------------------------------- карточки ------------------------------- */

function PostHit(props: { item: BlogPostsRow; query: string }): React.JSX.Element {
  return (
    <AnBox padding={spacing.sp3} style={{ gap: spacing.sp2 }}>
      <HighlightText source={props.item.title ?? props.item.body.slice(0, 60)} query={props.query} variant="body" />
      <HighlightText source={props.item.body} query={props.query} />
      <AnText variant="caption" color="muted">
        ♥ {props.item.likes_count} · 💬 {props.item.comments_count}
      </AnText>
    </AnBox>
  );
}

function UserHit(props: { item: UsersRow; query: string }): React.JSX.Element {
  return (
    <AnBox padding={spacing.sp3} style={{ gap: spacing.sp2 }}>
      <HighlightText source={props.item.display_name} query={props.query} variant="body" />
      <AnText variant="caption" color="muted">
        роли: {props.item.role_set.join(' · ')}
      </AnText>
    </AnBox>
  );
}

const MONTHS_SHORT: readonly string[] = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
  'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
];

function formatEventDate(iso: string): string {
  const date = new Date(iso);
  const month = MONTHS_SHORT[date.getMonth()] ?? 'мес';
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const mm = minutes < 10 ? `0${minutes}` : String(minutes);
  return `${date.getDate()} ${month}, ${hours}:${mm}`;
}

/** Группировка разрядов пробелами без Intl (Hermes-safe). */
function formatRub(value: number): string {
  const digits = String(Math.round(value));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return `${grouped}\u00A0₽`;
}

function EventHit(props: { item: EventsCalendarRow; query: string }): React.JSX.Element {
  return (
    <AnBox padding={spacing.sp3} style={{ gap: spacing.sp2 }}>
      <HighlightText source={props.item.title} query={props.query} variant="body" />
      {props.item.description !== null ? (
        <HighlightText source={props.item.description} query={props.query} />
      ) : null}
      <AnText variant="caption" color="muted">
        {formatEventDate(props.item.starts_at)}
        {props.item.location !== null ? ` · ${props.item.location}` : ''}
        {props.item.is_online ? ' · онлайн' : ''}
      </AnText>
    </AnBox>
  );
}

function ProjectHit(props: { item: ProjectsRow; query: string }): React.JSX.Element {
  return (
    <AnBox padding={spacing.sp3} style={{ gap: spacing.sp2 }}>
      <HighlightText source={props.item.title} query={props.query} variant="body" />
      <HighlightText source={props.item.description} query={props.query} />
      <AnText variant="caption" color="muted">
        собрано {formatRub(props.item.raised_amount)} из {formatRub(props.item.raise_amount)} · мин.{' '}
        {formatRub(props.item.min_ticket)}
      </AnText>
    </AnBox>
  );
}

/* --------------------------- секция результатов --------------------------- */

function ResultSection(props: {
  title: string;
  count: number;
  children: React.ReactNode;
}): React.JSX.Element | null {
  if (props.count === 0) {
    return null;
  }
  return (
    <View style={{ gap: spacing.sp2 }}>
      <AnText variant="overline" color="secondary">
        {props.title} · {props.count}
      </AnText>
      {props.children}
    </View>
  );
}

/* ------------------------- выдача (перезапуск по key) --------------------- */

function SearchResults(props: { query: string }): React.JSX.Element {
  const port = useAppPort();

  // emptyWhen НЕ передаём: пустую выдачу рисуем сами через AnEmptyState — иначе
  // плашка продублировалась бы внутренним пустым состоянием AnScreen.
  const res = useAsyncResource(port, () => searchAll(props.query));
  const data = res.data;

  const total = useMemo<number>(
    () =>
      data === undefined
        ? 0
        : data.posts.length + data.users.length + data.events.length + data.projects.length,
    [data],
  );

  const trimmed = props.query.trim();

  return (
    <AnScreen phase={res.phase} skeleton="list" serverMessage={res.error?.message} onRetry={res.retry}>
      <View style={{ gap: spacing.sp3, paddingBottom: spacing.sp5 }}>
        {data !== undefined && total > 0 ? (
          <AnText variant="caption" color="muted">
            Найдено совпадений: {total}
          </AnText>
        ) : null}

        <ResultSection title="Посты" count={data?.posts.length ?? 0}>
          {(data?.posts ?? []).map((item) => (
            <PostHit key={item.id} item={item} query={props.query} />
          ))}
        </ResultSection>

        <ResultSection title="Люди" count={data?.users.length ?? 0}>
          {(data?.users ?? []).map((item) => (
            <UserHit key={item.id} item={item} query={props.query} />
          ))}
        </ResultSection>

        <ResultSection title="События" count={data?.events.length ?? 0}>
          {(data?.events ?? []).map((item) => (
            <EventHit key={item.id} item={item} query={props.query} />
          ))}
        </ResultSection>

        <ResultSection title="Проекты" count={data?.projects.length ?? 0}>
          {(data?.projects ?? []).map((item) => (
            <ProjectHit key={item.id} item={item} query={props.query} />
          ))}
        </ResultSection>

        {data !== undefined && total === 0 ? (
          <View style={{ gap: spacing.sp2, alignItems: 'center', paddingTop: spacing.sp5 }}>
            <AnEmptyState glyph="🔍" />
            <AnText variant="bodySm" color="secondary">
              {trimmed.length === 0 ? 'Что ищем?' : `По запросу «${trimmed}» ничего нет`}
            </AnText>
            <AnText variant="caption" color="muted">
              {trimmed.length === 0
                ? 'Ищите посты, людей, события и проекты демо-сити «АномалиЯ»'
                : 'Проверьте раскладку или попробуйте район: Гавань-9, Труба, Чистая'}
            </AnText>
          </View>
        ) : null}
      </View>
    </AnScreen>
  );
}

/* --------------------------------- экран ---------------------------------- */

export function SearchScreen(): React.JSX.Element {
  const [query, setQuery] = useState<string>('');
  const [debounced, setDebounced] = useState<string>('');

  /** Дебаунс 300 мс: таймер снимается на каждом символе. */
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), DEBOUNCE_MS);
    return (): void => {
      clearTimeout(timer);
    };
  }, [query]);

  const isTyping = query !== debounced;

  return (
    <View style={{ flex: 1, gap: spacing.sp3, padding: spacing.sp3 }}>
      <AnText variant="h4">Поиск</AnText>
      <AnInput
        value={query}
        onChangeText={setQuery}
        placeholder="Посты, люди, события, проекты…"
      />
      {isTyping ? (
        <AnText variant="caption" color="muted">
          Ищем…
        </AnText>
      ) : null}
      {/* key — перезапуск ресурса на каждый устоявшийся запрос */}
      <SearchResults key={debounced} query={debounced} />
    </View>
  );
}
