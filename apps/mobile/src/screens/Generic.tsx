import React from 'react';
import { FlatList, View } from 'react-native';
import type { RouteProp } from '@react-navigation/native';

import { spacing } from '@anomaliya/tokens';
import { AnBox, AnEmptyState, AnPdfViewer, AnScreen, AnText } from '@anomaliya/ui-kit';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';
import type { RootStackParamList } from '../navigation/screens';

/**
 * Единый паттерн стартовых экранов стека до их волны: GenericDetail / GenericList.
 * Состояния G-3 обязательны и здесь — «заглушка» не означает «белый экран».
 */

export function GenericDetail(props: {
  title: string;
  code: string;
  load: (port: ReturnType<typeof useAppPort>) => Promise<unknown>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  render: (data: any) => React.ReactNode;
}): React.JSX.Element {
  const port = useAppPort();
  const res = useAsyncResource(port, props.load as never);
  return (
    <AnScreen phase={res.phase} skeleton="card" serverMessage={res.error?.message} onRetry={res.retry}>
      <View style={{ gap: spacing.sp3 }}>
        <AnText variant="overline" color="secondary">
          {props.code}
        </AnText>
        <AnText variant="h2">{props.title}</AnText>
        {res.data ? props.render(res.data) : null}
      </View>
    </AnScreen>
  );
}

/** E13 пост: базовая карточка контента (полная — D1-12). */
export function PostDetailScreen({ route }: { route: RouteProp<RootStackParamList, 'PostDetail'> }): React.JSX.Element {
  return (
    <GenericDetail
      code="E13"
      title="Публикация"
      load={(p) => p.postById(route.params.postId)}
      render={(post) => (
        <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
          <AnText variant="h4">{post.author_name}</AnText>
          <AnText variant="body">{post.text}</AnText>
          <AnText variant="caption" color="muted">
            ♥ {post.likes_count} · 💬 {post.comments_count}
          </AnText>
        </AnBox>
      )}
    />
  );
}

/** E21 диалог: каркас ленты сообщений; sticky-плашка сделки и фото — Ф1 (D1-14/D1-16). */
export function ChatRoomScreen({ route }: { route: RouteProp<RootStackParamList, 'ChatRoom'> }): React.JSX.Element {
  const port = useAppPort();
  const res = useAsyncResource(port, (p) => p.messages(route.params.chatId), {
    emptyWhen: (page) => page.items.length === 0,
  });
  return (
    <AnScreen
      phase={res.phase}
      skeleton="list"
      serverMessage={res.error?.message}
      onRetry={res.retry}
      emptyTitle="Диалог пуст"
      emptyCaption="Напишите первое сообщение"
    >
      <FlatList
        data={res.data?.items ?? []}
        keyExtractor={(m) => m.client_id}
        contentContainerStyle={{ paddingBottom: spacing.sp5, gap: spacing.sp2 }}
        renderItem={() => null}
        ListEmptyComponent={<AnEmptyState glyph="💬" />}
      />
    </AnScreen>
  );
}

/** E43 проект: витринная деталь + конвейер PDF (контракт RPC project_apply — Ф1). */
export function ProjectDetailScreen({ route }: { route: RouteProp<RootStackParamList, 'ProjectDetail'> }): React.JSX.Element {
  return (
    <GenericDetail
      code="E43"
      title="Проект"
      load={async () => ({ id: route.params.projectId })}
      render={() => (
        <AnBox padding={spacing.sp4}>
          <AnText variant="bodySm" color="secondary">
            Заявка подаётся RPC project_apply() (АРХ-23); KYC-guard и машина статусов — на сервере.
          </AnText>
        </AnBox>
      )}
    />
  );
}

/** E47 контракт: timeline статусов + просмотр договора через AnPdfViewer (версии — канон 07 §5.3). */
export function ContractDetailScreen({ route }: { route: RouteProp<RootStackParamList, 'ContractDetail'> }): React.JSX.Element {
  return (
    <GenericDetail
      code="E47"
      title="Контракт"
      load={async () => ({ id: route.params.contractId })}
      render={() => (
        <AnPdfViewer documentTitle="Договор займа" versionLabel="шаблон v1 · версия 1" loading={false} />
      )}
    />
  );
}

/** E71 тарифы: хаб апгрейда по action_hint ARX-26 (полный — D3-28/D1-15). */
export function TariffsScreen({ route }: { route: RouteProp<RootStackParamList, 'Tariffs'> }): React.JSX.Element {
  return (
    <GenericDetail
      code="E71"
      title="Подписка"
      load={async () => ({ feature: route.params.feature ?? 'premium_content' })}
      render={(d) => (
        <AnBox padding={spacing.sp4}>
          <AnText variant="bodySm" color="secondary">
            Точка гейтинга: {String(d.feature)}. Карточки тарифов start/growth/syndicate подключаются в R4.
          </AnText>
        </AnBox>
      )}
    />
  );
}
