import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { RouteProp } from '@react-navigation/native';

import { spacing } from '@anomaliya/tokens';
import {
  AnAvatar,
  AnBox,
  AnButton,
  AnScreen,
  AnStatusChip,
  AnText,
  ProgressBarThin,
  formatMoney,
  type CardStatusTone,
  type ScreenPhase,
} from '@anomaliya/ui-kit';
import {
  getProjectById,
  joinProject,
  leaveProject,
  STAGE_LABELS,
  type ProjectDetail,
  type ProjectMemberRole,
  type ProjectStage,
} from '@anomaliya/data-access/src/ext/projects';
import type { RootStackParamList } from '../navigation/screens';

/**
 * E43 «Проект» — richer-детальная страница поверх витринной ProjectDetailScreen
 * из Generic.tsx (та остаётся для стека до волны; здесь она НЕ повторяется):
 * статус-бейдж стадии, ProgressBarThin сбора, стек участников (AnAvatar + роль),
 * описание и этапы таймлайном (AnBox + AnText), CTA вступить/выйти (AnButton),
 * метрики (бюджет раунда, срок, мин. чек, доходность).
 * Состояния G-3 через AnScreen phase; мутации — joinProject/leaveProject (мок RPC).
 */

const STAGE_TONE: Record<ProjectStage, CardStatusTone> = {
  idea: 'neutral',
  recruiting: 'info',
  in_progress: 'warning',
  done: 'success',
};

const ROLE_LABELS: Record<ProjectMemberRole, string> = {
  founder: 'Основатель',
  member: 'Участник',
  mentor: 'Ментор',
};

const ACCENT_JOIN = '#7C4DFF';

function MetricCell(props: { label: string; value: string }): React.JSX.Element {
  return (
    <AnBox padding={spacing.sp3} style={{ flex: 1, gap: spacing.sp2 }}>
      <AnText variant="overline" color="muted">
        {props.label}
      </AnText>
      <AnText variant="bodySm">{props.value}</AnText>
    </AnBox>
  );
}

function MemberRow(props: {
  userId: string;
  name: string;
  avatarUrl: string | null;
  roleLabel: string;
}): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 }}>
      <AnAvatar name={props.name} uri={props.avatarUrl} size={32} />
      <AnText variant="bodySm">{props.name}</AnText>
      <AnText variant="caption" color="muted">
        {props.roleLabel}
      </AnText>
    </View>
  );
}

export function ProjectFullScreen({
  route,
}: {
  route: RouteProp<RootStackParamList, 'ProjectDetail'>;
}): React.JSX.Element {
  const projectId = route.params.projectId;

  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [phase, setPhase] = useState<ScreenPhase>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback((): void => {
    setPhase('loading');
    setErrorMessage(null);
    getProjectById(projectId)
      .then((d) => {
        setDetail(d);
        setPhase('ready');
      })
      .catch((err: unknown) => {
        setErrorMessage(err instanceof Error ? err.message : String(err));
        setPhase('error');
      });
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const onToggleMembership = useCallback((): void => {
    if (!detail || pending) {
      return;
    }
    setPending(true);
    setErrorMessage(null);
    const action = detail.is_member ? leaveProject(projectId) : joinProject(projectId);
    action
      .then((d) => {
        setDetail(d);
      })
      .catch((err: unknown) => {
        // Мок воспроизводит коды FailureCode: DUP_PARTICIPANT / SLOTS_FULL / FORBIDDEN_TRANSITION.
        setErrorMessage(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        setPending(false);
      });
  }, [detail, pending, projectId]);

  const ctaLabel = detail === null ? '' : detail.is_member ? 'Выйти из проекта' : 'Вступить в проект';
  const ctaDisabled = detail === null || pending || (!detail.is_member && !detail.can_join);

  return (
    <AnScreen
      phase={phase}
      skeleton="card"
      serverMessage={errorMessage ?? undefined}
      onRetry={load}
    >
      {detail !== null ? (
        <View style={{ gap: spacing.sp3 }}>
          {/* Шапка: код экрана, стадия-бейдж, заголовок */}
          <View style={{ gap: spacing.sp2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 }}>
              <AnText variant="overline" color="secondary">
                {'E43 · ПРОЕКТ'}
              </AnText>
              <AnStatusChip tone={STAGE_TONE[detail.stage]} label={STAGE_LABELS[detail.stage]} />
            </View>
            <AnText variant="h2">{detail.title}</AnText>
            <AnText variant="caption" color="muted">
              {detail.sector}
            </AnText>
          </View>

          {/* Прогресс сбора */}
          <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
            <ProgressBarThin pct={detail.progress_pct} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AnText variant="bodySm" color="secondary">
                {`${formatMoney(detail.raised_amount)} из ${formatMoney(detail.raise_amount)}`}
              </AnText>
              <AnText variant="bodySm" color="muted">
                {`${detail.progress_pct}%`}
              </AnText>
            </View>
          </AnBox>

          {/* Команда: стек аватаров + состав с ролями */}
          <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <AnText variant="h4">Команда</AnText>
              <AnText variant="caption" color="muted">
                {`${detail.members_count}/${detail.slots_total} слотов`}
              </AnText>
            </View>

            {/* Стек аватаров с наложением */}
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {detail.members.slice(0, 5).map((m, idx) => (
                <View
                  key={`stack-${m.user_id}`}
                  style={{ marginLeft: idx === 0 ? 0 : -spacing.sp2, zIndex: 10 - idx }}
                >
                  <AnAvatar name={m.name} uri={m.avatar_url} size={28} />
                </View>
              ))}
              {detail.members.length > 5 ? (
                <AnText variant="caption" color="muted">
                  {`  +${String(detail.members.length - 5)}`}
                </AnText>
              ) : null}
            </View>

            {detail.members.map((m) => (
              <MemberRow
                key={m.user_id}
                userId={m.user_id}
                name={m.name}
                avatarUrl={m.avatar_url}
                roleLabel={ROLE_LABELS[m.role]}
              />
            ))}
          </AnBox>

          {/* Описание */}
          <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
            <AnText variant="h4">О проекте</AnText>
            <AnText variant="body">{detail.description}</AnText>
            {detail.risks.length > 0 ? (
              <>
                <AnText variant="bodySm" color="secondary">
                  {'Риски:'}
                </AnText>
                {detail.risks.map((risk) => (
                  <AnText key={risk} variant="bodySm" color="muted">
                    {`• ${risk}`}
                  </AnText>
                ))}
              </>
            ) : null}
            {detail.collateral !== null ? (
              <AnText variant="caption" color="muted">
                {`Обеспечение: ${detail.collateral}`}
              </AnText>
            ) : null}
          </AnBox>

          {/* Этапы — таймлайн */}
          <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
            <AnText variant="h4">Этапы</AnText>
            {detail.steps.map((step, idx) => (
              <View
                key={`${step.title}-${String(idx)}`}
                style={{ flexDirection: 'row', gap: spacing.sp2 }}
              >
                <AnText variant="bodySm" color={step.done ? 'secondary' : 'muted'}>
                  {step.done ? '●' : '○'}
                </AnText>
                <View style={{ flex: 1, gap: spacing.sp2 }}>
                  <AnText variant="bodySm">{step.title}</AnText>
                  {step.detail !== null ? (
                    <AnText variant="caption" color="muted">
                      {step.detail}
                    </AnText>
                  ) : null}
                  <AnText variant="caption" color="muted">
                    {step.date}
                  </AnText>
                </View>
              </View>
            ))}
          </AnBox>

          {/* Метрики */}
          <View style={{ flexDirection: 'row', gap: spacing.sp2 }}>
            <MetricCell label="БЮДЖЕТ РАУНДА" value={formatMoney(detail.raise_amount)} />
            <MetricCell label="СРОК" value={`${String(detail.term_months)} мес.`} />
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sp2 }}>
            <MetricCell label="МИН. ЧЕК" value={formatMoney(detail.min_ticket)} />
            <MetricCell
              label="ДОХОДНОСТЬ"
              value={detail.expected_return_pct === null ? '—' : `${String(detail.expected_return_pct)}% годовых`}
            />
          </View>

          {/* CTA: заявка/выход. KYC-guard и машина статусов — на сервере (RPC project_apply, АРХ-23). */}
          <AnButton
            title={ctaLabel}
            onPress={onToggleMembership}
            disabled={ctaDisabled}
            loading={pending}
            variant="primary"
            color={ACCENT_JOIN}
          />
          {!detail.is_member && !detail.can_join && detail.stage !== 'done' ? (
            <AnText variant="caption" color="muted">
              {'Слоты закрыты или сбор завершён — заявка недоступна.'}
            </AnText>
          ) : null}
          {detail.is_member ? (
            <AnText variant="caption" color="muted">
              {'Вы в составе. Выход — отзаявка, решение подтверждает автор.'}
            </AnText>
          ) : null}
        </View>
      ) : null}
    </AnScreen>
  );
}
