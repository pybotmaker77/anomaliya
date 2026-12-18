import React from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { gold, spacing, stroke } from '@anomaliya/tokens';
import { AnBox, AnScreen, AnText, formatMoney } from '@anomaliya/ui-kit';
import { useChatMode, useRealtimeLink, type ChatSummary } from '@anomaliya/data-access';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

/**
 * E20 «Мессенджер» — список чатов (каркас R0; диалог E21 — волна Ф1 D1-14/15).
 * Режим доставки берётся из app_settings.chat_mode (АРХ-25): при polling список
 * обновляется поллингом 3 с через registerSubscription RealtimeProvider.
 */
export function ChatsListScreen(): React.JSX.Element {
  const port = useAppPort();
  const res = useAsyncResource(port, (p) => p.chats(), { emptyWhen: (c) => c.length === 0 });
  const { mode } = useChatMode();
  const link = useRealtimeLink();

  // Подписка активного экрана (АРХ-21): в realtime-режиме события идут каналом,
  // в polling provider сам дёргает onPoll каждые 3 с.
      const reloadChats = res.reload;
    React.useEffect(
      () => link.registerSubscription('e20-chats', () => reloadChats()),
      [link, reloadChats],
    );

  return (
    <AnScreen
      phase={res.phase}
      skeleton="list"
      serverMessage={res.error?.message}
      onRetry={res.retry}
      emptyTitle="Сообщений пока нет"
      emptyCaption="Напишите первым участнику из профиля или поиска"
      header={<LinkBanner mode={mode} />}
    >
      <FlatList
        data={res.data ?? []}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingBottom: spacing.sp7 }}
        renderItem={({ item }) => <ChatRow chat={item} />}
      />
    </AnScreen>
  );
}

function LinkBanner({ mode }: { mode: 'realtime' | 'polling' }): React.JSX.Element | null {
  const link = useRealtimeLink();
  if (link.linkState === 'reconnecting') {
    return (
      <View style={{ paddingVertical: spacing.sp1 }}>
        <AnText variant="caption" color="secondary">
          Переподключение…
        </AnText>
      </View>
    );
  }
  if (mode === 'polling') {
    return (
      <View style={{ paddingVertical: spacing.sp1 }}>
        <AnText variant="caption" color="muted">
          Режим демонстрации: обновление каждые 3 с
        </AnText>
      </View>
    );
  }
  return null;
}

function ChatRow({ chat }: { chat: ChatSummary }): React.JSX.Element {
  return (
    <Pressable accessibilityRole="button">
      <AnBox level={0} radius={0} padding={spacing.sp3} style={{ borderBottomWidth: 1, borderBottomColor: stroke.hairline }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sp2 }}>
          <AnText variant="h4" numberOfLines={1} style={{ flex: 1 }}>
            {chat.title}
          </AnText>
          {chat.unread_count > 0 ? (
            <AnText variant="caption" style={{ color: gold.base }}>
              {chat.unread_count}
            </AnText>
          ) : null}
        </View>
        {chat.last_message_text ? (
          <AnText variant="bodySm" color="muted" numberOfLines={1}>
            {chat.last_message_text}
          </AnText>
        ) : null}
        {/* Плашка сделки проектного/контрактного чата — один запрос при открытии (Р-10). */}
        {chat.pinned_entity ? (
          <AnText variant="caption" color="secondary">
            {chat.pinned_entity.label} · {formatMoney(0)}
          </AnText>
        ) : null}
      </AnBox>
    </Pressable>
  );
}
