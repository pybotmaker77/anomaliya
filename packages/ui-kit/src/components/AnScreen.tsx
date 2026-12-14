import React from 'react';
import { ScrollView, View } from 'react-native';

import { bg, layout, radius as r, semantic, spacing, stroke } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';
import { AnSkeleton } from '../primitives/AnSkeleton';
import { AnButton } from '../primitives/AnButton';
import { AnEmptyState } from './AnEmptyState';

/** Общие состояния экрана — канон G-3 (ТЗ v2 логика A §0.3). */
export type ScreenPhase = 'loading' | 'errorNetwork' | 'errorServer' | 'empty' | 'ready';

export interface AnScreenProps {
  phase: ScreenPhase;
  /** Текст серверной ошибки без технических деталей (G-3c). */
  serverMessage?: string;
  onRetry?: () => void;
  /** Скелетон повторяет геометрию контента: card|list|row (03 §4.1). */
  skeleton?: 'card' | 'list' | 'row';
  emptyTitle?: string;
  emptyCaption?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  header?: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * AnScreen — оболочка с детерминированными состояниями G-3a/b/c/d.
 * Приоритет состояний задёт вызывающий (данные хука), здесь — только проявление:
 *  G-3a LOADING: skeleton по геометрии; >3 с поверх появляется текст «Загружается…»
 *                 и кнопка «Отмена» (реализация задержки — таймер ниже);
 *  G-3b ERROR_NETWORK: плашка «Нет соединения» + «Повторить» + подсказка о видео-демо;
 *  G-3c ERROR_SERVER: красная плашка с текстом + «Повторить»;
 *  G-3d EMPTY: EmptyState с CTA.
 */
export function AnScreen(p: AnScreenProps): React.JSX.Element {
  // Хук вызывается безусловно (rules-of-hooks); фада учитывается внутри LoadingBody.
  const slow = useSlow(3000);
  if (p.phase === 'loading') return <LoadingBody slow={slow} skeleton={p.skeleton ?? 'card'} />;

  return (
    <View style={{ flex: 1 }}>
      {p.header ? <View style={{ paddingHorizontal: layout.screenPaddingX }}>{p.header}</View> : null}
      {p.phase === 'errorNetwork' ? (
        <Banner
          title="Нет соединения"
          caption="Проверьте сеть. Если связь недоступна — покажите видео-демо продукта."
          onRetry={p.onRetry}
          tone="neutral"
        />
      ) : p.phase === 'errorServer' ? (
        <Banner
          title={p.serverMessage ?? 'Сервис временно недоступен'}
          caption=""
          onRetry={p.onRetry}
          tone="error"
        />
      ) : p.phase === 'empty' ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
          <AnEmptyState
            title={p.emptyTitle}
            caption={p.emptyCaption}
            actionLabel={p.emptyActionLabel}
            onAction={p.onEmptyAction}
          />
        </ScrollView>
      ) : (
        <View style={{ flex: 1, paddingHorizontal: layout.screenPaddingX, paddingVertical: spacing.sp3 }}>
          {p.children}
        </View>
      )}
    </View>
  );
}

/** Таймер «медленного» loading: через delay мс включаем подпись «Загружается…» (G-3a). */
function useSlow(delayMs: number): boolean {
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    const id = setTimeout(() => setSlow(true), delayMs);
    return () => clearTimeout(id);
  }, [delayMs]);
  return slow;
}

function LoadingBody({ skeleton, slow }: { skeleton: 'card' | 'list' | 'row'; slow: boolean }): React.JSX.Element {
  return (
    <View style={{ flex: 1, padding: layout.screenPaddingX, gap: spacing.sp3 }}>
      {skeleton === 'list' ? <AnSkeleton variant="list" count={5} /> : null}
      {skeleton === 'card' ? (
        <>
          <AnSkeleton variant="card" />
          <AnSkeleton variant="card" />
          <AnSkeleton variant="card" />
        </>
      ) : null}
      {skeleton === 'row' ? <AnSkeleton variant="list" count={8} /> : null}
      {slow ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp3, marginTop: spacing.sp2 }}>
          <AnText variant="bodySm" color="muted">
            Загружается…
          </AnText>
          <AnButton variant="text" label="Отмена" />
        </View>
      ) : null}
    </View>
  );
}

function Banner({
  title,
  caption,
  onRetry,
  tone,
}: {
  title: string;
  caption: string;
  onRetry?: () => void;
  tone: 'neutral' | 'error';
}): React.JSX.Element {
  return (
    <View
      style={{
        margin: spacing.sp4,
        padding: spacing.sp4,
        borderRadius: r.md,
        borderWidth: 1,
        borderColor: tone === 'error' ? semantic.error.surface : stroke.strong,
        backgroundColor: tone === 'error' ? semantic.error.surface : bg.raised,
        gap: spacing.sp2,
      }}
    >
      <AnText variant="h4">{title}</AnText>
      {caption ? (
        <AnText variant="bodySm" color="secondary">
          {caption}
        </AnText>
      ) : null}
      {onRetry ? <AnButton variant="secondary" label="Повторить" onPress={onRetry} /> : null}
    </View>
  );
}
