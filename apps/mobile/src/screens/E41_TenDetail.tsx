/**
 * E41_TenDetail — детальная страница десятка (домен ДЕСЯТКИ/РЕЙТИНГИ/ЧЕЛЛЕНДЖИ).
 *
 * Состав экрана:
 *  · шапка десятка: эмблема-цвет, название, капитан, сезонные очки, личный вклад;
 *  · состав десятки карточками AnTeammate (роль, личные очки, пометка «вы»);
 *  · (временно скрыто — см. TODO ниже) парные обязательства и общий челлендж.
 *
 * Состояния G-3: загрузка через useAsyncResource → AnScreen(phase) (паттерн GenericDetail).
 * Источник данных — DataPort (useAppPort): port.myTen() возвращает портовый
 * TenDetailView | null (null — пользователь не состоит в активной десятке);
 * прямые импорты ext/tens удалены. При переходе на PostgREST меняется только адаптер.
 *
 * Перепроецирование рендера: ext-TenDetailView → портовый TenDetailView
 * (packages/data-access/src/types.ts). Таблица соответствия старый ext-поле → новое View:
 *  · view.ten.name         → view.name               (название)
 *  · view.ten.color        → view.color              (эмблема-цвет)
 *  · view.ten.season_points→ view.season_points      (сезонные очки)
 *  · поиск капитана members.find(role==='captain') → view.captain_user_id (+ fallback по role)
 *  · members[].user_id / display_name / role / personal_points → без изменений
 *  · members[].is_me       → сравнение user_id с port.auth.currentUser().id (пометка «вы»)
 *  · members[].avatar_url  → —          TODO: аватаров участника в портовом TenMemberView нет;
 *                                         AnTeammate.avatarUrl = null (инициалы).
 *  · view.emblem_url       → —          TODO: есть в View, но ui-kit не рендерит картинку
 *                                         эмблемы — оставлена цветная плашка с инициалом.
 *  · view.obligations      → —          TODO: парных обязательств в портовом View НЕТ —
 *  · PairObligation (debtor/creditor/title/due_date/status) — секция скрыта до появления
 *    метода/полей порта; это критично для домена, нужен порт-контракт pair_obligations.
 *  · view.active_challenge → —          TODO: общего челленджа в портовом View НЕТ —
 *    ChallengeView (challenge.title/ends_at/prize, target_points, board[]) — секция скрыта;
 *    ch.my_personal_points → view.my_personal_points (рендерится в шапке как «личный вклад»).
 *  · новые поля View без прежнего UI: bio, season_position, joined_at — в рендер не выведены
 *    (не критичны), вывод — отдельная задача дизайна.
 *
 * Контракты ui-kit, используемые здесь (уточняются у D1 при сборке стека):
 *  · AnTeammate — { name, avatarUrl, roleLabel, points }
 *  · AnAvatar   — { uri, name }
 */

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import { AnBox, AnScreen, AnTeammate, AnText } from '@anomaliya/ui-kit';
import type { ScreenPhase } from '@anomaliya/ui-kit';

import type { TenDetailView, TenMemberView } from '@anomaliya/data-access/src/types';

import { useAppPort } from '../hooks/useAppPort';
import { useAsyncResource } from '../hooks/useAsyncResource';

/** Ресурс экрана: карточка десятка + id текущего пользователя (пометка «вы» в составе). */
interface TenDetailResource {
  readonly view: TenDetailView | null;
  readonly myId: string | null;
}

/* ─────────────────────────── шапка десятка ─────────────────────────── */

function TenHeader(props: { view: TenDetailView }): React.JSX.Element {
  const { view } = props;
  // Капитан: штатное поле captain_user_id; members.find(role) — резервный путь.
  const captain =
    view.members.find((m) => m.user_id === view.captain_user_id) ??
    view.members.find((m) => m.role === 'captain') ??
    null;
  return (
    <AnBox padding={spacing.sp4} style={styles.header}>
      {/* TODO: view.emblem_url есть в View, но ui-kit не рендерит картинку эмблемы —
          сохраняем прежний визуал: цветной круг с инициалом названия. */}
      <View style={[styles.emblem, { backgroundColor: view.color }]}>
        <AnText variant="h3">{view.name.slice(0, 1)}</AnText>
      </View>
      <View style={styles.headerMain}>
        <AnText variant="overline" color="secondary">
          E41 · ДЕСЯТОК
        </AnText>
        <AnText variant="h2">{view.name}</AnText>
        <AnText variant="bodySm" color="secondary">
          {view.members.length} участн. · капитан: {captain ? captain.display_name : 'нет'}
        </AnText>
        <AnText variant="bodySm" color="muted">
          Сезон: {view.season_points} очков
        </AnText>
        {/* Прежний «личный вклад» жил в секции челленджа (ch.my_personal_points) →
           ported на view.my_personal_points и поднят в шапку. */}
        <AnText variant="caption" color="secondary">
          Ваш личный вклад: {view.my_personal_points} очк.
        </AnText>
      </View>
    </AnBox>
  );
}

/* ─────────────────────────── состав ─────────────────────────── */

function MemberCard(props: {
  member: TenMemberView;
  isMe: boolean;
}): React.JSX.Element {
  return (
    <AnTeammate
      name={props.isMe ? `${props.member.display_name} (вы)` : props.member.display_name}
      // TODO: avatar_url в портовом TenMemberView отсутствует — инициалы.
      avatarUrl={null}
      roleLabel={props.member.role === 'captain' ? 'капитан' : 'участник'}
      points={props.member.personal_points}
    />
  );
}

function MembersSection(props: {
  members: readonly TenMemberView[];
  myId: string | null;
}): React.JSX.Element {
  return (
    <View style={styles.section}>
      <AnText variant="h4">Состав десятки</AnText>
      <View style={styles.membersGrid}>
        {props.members.map((m) => (
          <View key={m.user_id} style={styles.membersCell}>
            <MemberCard member={m} isMe={props.myId !== null && m.user_id === props.myId} />
          </View>
        ))}
      </View>
    </View>
  );
}

/* ─────────────────────────── скрытые секции ─────────────────────────── */

/*
 * TODO(port): секция «Парные обязательства» (прежние view.obligations: PairObligation[]
 * с debtor/creditor/title/due_date/status) убрана — в портовом TenDetailView этих данных
 * нет. Вернуть после добавления в DataPort источника pair_obligations (RPC/таблица).
 *
 * TODO(port): секция «Общий челлендж» (прежний view.active_challenge: ChallengeView —
 * title/ends_at/prize, target_points, my_ten_points, board[]) убрана — в портовом
 * TenDetailView этих данных нет. Личный вклад сохранён в шапке (my_personal_points).
 * Вернуть после расширения контракта myTen()/порта challenges.
 */

/* ─────────────────────────── тело с данными ─────────────────────────── */

function TenDetailBody(props: {
  view: TenDetailView;
  myId: string | null;
}): React.JSX.Element {
  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <TenHeader view={props.view} />
      <MembersSection members={props.view.members} myId={props.myId} />
    </ScrollView>
  );
}

/* ─────────────────────────── экран ─────────────────────────── */

export function E41_TenDetail(): React.JSX.Element {
  const port = useAppPort();
  // Загрузка портом: myTen() — карточка десятка; id пользователя тем же ресурсом
  // (порт auth) для пометки «вы», чтобы состояния G-3 оставались атомарными.
  const res = useAsyncResource(port, async (): Promise<TenDetailResource> => {
    const [view, me] = await Promise.all([port.myTen(), port.auth.currentUser()]);
    return { view, myId: me?.id ?? null };
  }, { emptyWhen: (data: unknown) => (data as TenDetailResource | undefined)?.view === null });
  const phase: ScreenPhase = res.phase;
  const data = (res.data as TenDetailResource | undefined) ?? null;
  const view = data?.view ?? null;

  return (
    <AnScreen
      phase={phase}
      skeleton="card"
      serverMessage={res.error?.message}
      onRetry={res.retry}
      emptyTitle="Десяток не найден"
      emptyCaption="Вы ещё не состоите в десятке"
    >
      {view ? <TenDetailBody view={view} myId={data?.myId ?? null} /> : null}
    </AnScreen>
  );
}

/* ─────────────────────────── стили (layout-only, токены — spacing) ─────────────────────────── */

const styles = StyleSheet.create({
  scroll: { gap: spacing.sp4, paddingBottom: spacing.sp5 },
  header: { flexDirection: 'row', gap: spacing.sp3, alignItems: 'center' },
  emblem: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMain: { flex: 1, gap: 2 },
  section: { paddingHorizontal: spacing.sp4, gap: spacing.sp2 },
  membersGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sp2 },
  membersCell: { flexGrow: 1, flexBasis: '47%' },
});

export default E41_TenDetail;
