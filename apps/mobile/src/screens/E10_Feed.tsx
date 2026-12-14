import React from 'react';
import { FlatList, RefreshControl, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import { AnPostCard, AnScreen, AnStoriesRing, type StoryItem } from '@anomaliya/ui-kit';
import { useEntitlement, type BlogPost } from '@anomaliya/data-access';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

/**
 * E10 «Лента рекомендаций» — главный таб (Must). Правила загрузки по ТЗ-E10-L01…:
 * G-3a skeleton из 3 карточек точной геометрии; G-3b полноэкранный с подсказкой о
 * видео-демо; locked-посты не скрываются, а заменяются плашкой гейтинга (G-4):
 * post_locked(p) = p.is_premium && !has_feature('premium_content').
 * Истории на R0 — статичная строка аватаров (ЗМ-05: плеер историй вне плана).
 */
export function FeedScreen(): React.JSX.Element {
  const port = useAppPort();
  const premium = useEntitlement('premium_content');
  const res = useAsyncResource(port, (p) => p.feed(null, 20), {
    emptyWhen: (page) => page.items.length === 0,
  });

  const [refreshing, setRefreshing] = React.useState(false);
  const stories: StoryItem[] = Array.from({ length: 6 }).map((_, i) => ({
    id: `s${i}`,
    seen: i > 2,
  }));

  const onRefresh = async () => {
    setRefreshing(true);
    res.reload();
    setTimeout(() => setRefreshing(false), 600);
  };

  return (
    <AnScreen
      phase={res.phase}
      skeleton="card"
      serverMessage={res.error?.message}
      onRetry={res.retry}
      emptyTitle="Лента пуста"
      emptyCaption="Контент появится после засева демо-данных"
      header={<Header />}
    >
      <FlatList
        data={res.data?.items ?? []}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={undefined} />}
        ListHeaderComponent={<View style={{ marginBottom: spacing.sp3 }}><AnStoriesRing stories={stories} /></View>}
        contentContainerStyle={{ paddingBottom: spacing.sp7 }}
        renderItem={({ item }) => (
          <View style={{ marginBottom: spacing.sp3 }}>
            <FeedCard post={item} locked={item.is_premium && !premium.hasAccess} />
          </View>
        )}
      />
    </AnScreen>
  );
}

function Header(): React.JSX.Element {
  return (
    <View style={{ height: 56, justifyContent: 'center' }}>
      {/* Шапка E10: логотип + поиск + аватар (полная версия — D1-09). */}
    </View>
  );
}

function FeedCard({ post, locked }: { post: BlogPost; locked: boolean }): React.JSX.Element {
  return (
    <AnPostCard
      authorName={post.author_name}
      authorAvatarUri={post.author_avatar_url}
      metaLine={new Date(post.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
      text={post.text}
      imageUri={post.image_url}
      likesCount={post.likes_count}
      commentsCount={post.comments_count}
      liked={post.liked_by_me}
      recommended
      locked={locked}
      onPressUnlock={() => {
        /* navigate:e71?feature=premium_content (ТЗ-E10-L08) */
      }}
    />
  );
}
