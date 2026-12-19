import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import {
  AnAvatar,
  AnBox,
  AnEmptyState,
  AnScreen,
  AnText,
  ProgressBarThin,
  formatMoney,
  type ScreenPhase,
} from '@anomaliya/ui-kit';
import {
  getProjects,
  STAGE_LABELS,
  STAGE_ORDER,
  type ProjectStage,
  type ProjectSummary,
} from '@anomaliya/data-access/src/ext/projects';

/**
 * E42 «Проекты» — список с фильтром стадий (горизонтальные чипы) и лёгким
 * превью состава. Детальная richer-страница — E43_ProjectFull (витринная
 * базовая версия осталась в Generic.tsx, здесь она не повторяется).
 * Состояния G-3 (loading / empty / error + retry) закрыты через AnScreen phase.
 * Источник данных — мок-порт ext/projects поверх Row-типов projects / project_participants.
 */

type StageFilter = ProjectStage | 'all';

const FILTERS: readonly StageFilter[] = ['all', ...STAGE_ORDER];

/* Локальная палитра чипов/акцентов: токены цвета в @anomaliya/tokens пока
   не покрыли stage-палитру проекта, выводим константами (RN-safe). */
const CHIP_ACTIVE_BG = '#7C4DFF';
const CHIP_IDLE_BG = '#F1EFFA';

function StageChip(props: {
  value: StageFilter;
  label: string;
  active: boolean;
  onPress: (value: StageFilter) => void;
}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: props.active }}
      hitSlop={8}
      onPress={() => {
        props.onPress(props.value);
      }}
      style={{
        paddingHorizontal: spacing.sp3,
        paddingVertical: spacing.sp2,
        borderRadius: 999,
        backgroundColor: props.active ? CHIP_ACTIVE_BG : CHIP_IDLE_BG,
      }}
    >
      <AnText variant="caption">{props.label}</AnText>
    </Pressable>
  );
}

/** Заглушки имён для превью-аватаров строки списка (полный состав — на E43). */
const AVATAR_PLACEHOLDERS: readonly string[] = ['А', 'Б', 'В'];

function ProjectRow(props: { item: ProjectSummary }): React.JSX.Element {
  const { item } = props;
  return (
    <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sp2 }}>
        <AnText variant="overline" color="secondary">
          {item.sector}
        </AnText>
        <AnText variant="caption" color="muted">
          {item.members_count}/{item.slots_total} чел.
        </AnText>
      </View>

      <AnText variant="h4">{item.title}</AnText>

      <ProgressBarThin pct={item.progress_pct} />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sp2 }}>
        <AnText variant="bodySm" color="secondary">
          {`${formatMoney(item.raised_amount)} из ${formatMoney(item.raise_amount)}`}
        </AnText>
        <AnText variant="bodySm" color="muted">
          {`${item.progress_pct}%`}
        </AnText>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 }}>
        {AVATAR_PLACEHOLDERS.map((seed, idx) => (
          <AnAvatar key={`${item.id}-${String(idx)}`} name={seed} uri={null} size={20} />
        ))}
        <AnText variant="caption" color="muted">
          {`+${Math.max(0, item.members_count - AVATAR_PLACEHOLDERS.length)} в команде`}
        </AnText>
      </View>
    </AnBox>
  );
}

export function ProjectsListScreen(): React.JSX.Element {
  const [filter, setFilter] = useState<StageFilter>('all');
  const [items, setItems] = useState<readonly ProjectSummary[]>([]);
  const [phase, setPhase] = useState<ScreenPhase>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    setErrorMessage(null);
    getProjects(filter === 'all' ? undefined : filter)
      .then((rows) => {
        if (cancelled) {
          return;
        }
        setItems(rows);
        setPhase(rows.length === 0 ? 'empty' : 'ready');
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        setErrorMessage(err instanceof Error ? err.message : String(err));
        setPhase('error');
      });
    return () => {
      cancelled = true;
    };
  }, [filter, reloadKey]);

  const onRetry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  const onPickFilter = useCallback((value: StageFilter) => {
    setFilter(value);
  }, []);

  return (
    <AnScreen
      phase={phase}
      skeleton="list"
      serverMessage={errorMessage ?? undefined}
      onRetry={onRetry}
      emptyTitle="В этой стадии проектов нет"
      emptyCaption="Смени фильтр или предложи свой проект сообществу"
    >
      <View style={{ gap: spacing.sp3 }}>
        <AnText variant="h2">Проекты</AnText>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sp2, paddingRight: spacing.sp3 }}
        >
          {FILTERS.map((value) => (
            <StageChip
              key={value}
              value={value}
              active={filter === value}
              label={value === 'all' ? 'Все' : STAGE_LABELS[value]}
              onPress={onPickFilter}
            />
          ))}
        </ScrollView>

        {items.length === 0 ? (
          <AnBox padding={spacing.sp4}>
            <AnEmptyState glyph="🧭" />
          </AnBox>
        ) : null}

        <View style={{ gap: spacing.sp2 }}>
          {items.map((item) => (
            <ProjectRow key={item.id} item={item} />
          ))}
        </View>
      </View>
    </AnScreen>
  );
}
