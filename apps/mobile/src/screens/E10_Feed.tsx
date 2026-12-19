import React from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';

import { bg, gold, radius as r, spacing, stroke } from '@anomaliya/tokens';
import { AnPostCard, AnScreen, AnStoriesRing, AnText, type StoryItem } from '@anomaliya/ui-kit';
import { useEntitlement, type BlogPost, type DataPort } from '@anomaliya/data-access';
import { uploadMedia } from '@anomaliya/data-access/storage';

import { CreatePostSheet, type CreatePostPayload } from '../components/feed/CreatePostSheet';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

/**
 * SINK: локальное расширение контракта DataPort до мержа параллельной задачи порта
 * (createPost). Паттерн типобезопасного кросс-типа — как CommentsPort в
 * E13_PostFull.tsx: сразу после экспорта createPost из интерфейса DataPort
 * (@anomaliya/data-access) удалить этот интерфейс и cast в FeedScreen — экран
 * останется типобезопасным на каноническом порту.
 */
interface CreatePostPort {
  createPost(input: {
    body: string;
    title?: string;
    is_premium: boolean;
    media_urls: readonly string[];
  }): Promise<BlogPost>;
}

/**
 * E10 «Лента рекомендаций» — главный таб (Must). Правила загрузки по ТЗ-E10-L01…:
 * G-3a skeleton из 3 карточек точной геометрии; G-3b полноэкранный с подсказкой о
 * видео-демо; locked-посты не скрываются, а заменяются плашкой гейтинга (G-4):
 * post_locked(p) = p.is_premium && !has_feature('premium_content').
 * Истории на R0 — статичная строка аватаров (ЗМ-05: плеер историй вне плана).
 * Публикация: FAB «+ Создать» открывает CreatePostSheet; onCreate загружает медиа
 * в бакет media (uploadMedia) и вызывает port.createPost, затем res.reload().
 */
export function FeedScreen(): React.JSX.Element {
  const port = useAppPort();
  const premium = useEntitlement('premium_content');
  const res = useAsyncResource(port, (p) => p.feed(null, 20), {
    emptyWhen: (page) => page.items.length === 0,
  });

  // SINK: см. CreatePostPort выше — снять cast после мержа контракта DataPort.
  const feedActionsPort = port as DataPort & CreatePostPort;

  const [refreshing, setRefreshing] = React.useState(false);

  // Создание поста: видимость bottom-sheet, флаг отправки (блокирует кнопку),
  // inline-ошибка публикации (без alert — RN-safe, паттерн ошибки комментария E13).
  const [showCreate, setShowCreate] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  const stories: StoryItem[] = Array.from({ length: 6 }).map((_, i) => ({
    id: `s${i}`,
    seen: i > 2,
  }));

  const onRefresh = async () => {
    setRefreshing(true);
    res.reload();
    setTimeout(() => setRefreshing(false), 600);
  };

  /**
   * Публикация: сначала загрузка каждого локального uri в публичный бакет media
   * (uploadMedia → UploadResult.url), затем port.createPost, затем перезагрузка
   * ленты существующим механизмом ресурса (res.reload(), тот же, что в pull-to-refresh).
   * Sheet закрывается только при успехе; при ошибке — inline-текст, черновик жив.
   */
  const onCreatePost = async (payload: CreatePostPayload): Promise<void> => {
    if (submitting) return;
    setSubmitting(true);
    setCreateError(null);
    try {
      // mime фиксирован 'image/jpeg': MediaPicker отдаёт растровые изображения
      // галереи; маппинг png/webp — при расширении пикера (см. extFromMime в storage.ts).
      const uploaded =
        payload.mediaUris.length > 0
          ? await Promise.all(payload.mediaUris.map((uri) => uploadMedia(uri, 'image/jpeg')))
          : [];
      const mediaUrls = uploaded.map((u) => u.url);
      await feedActionsPort.createPost({
        body: payload.text,
        is_premium: payload.isPremium,
        media_urls: mediaUrls,
      });
      setShowCreate(false);
      res.reload();
    } catch (e) {
      // Ошибка — inline под FAB (видна после закрытия sheet пользователем; сам sheet
      // не гаснет — закрытие только при успехе). NOTE: у CreatePostSheet нет пропа
      // error — прокидывание ошибки внутрь листа согласуем отдельно (лист не правим).
      setCreateError(e instanceof Error ? e.message : 'Не удалось опубликовать пост');
    } finally {
      setSubmitting(false);
    }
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
      <View style={{ flex: 1 }}>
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

        {/* Inline-ошибка публикации (без alert). Баннер над FAB на токенах темы. */}
        {createError !== null ? (
          <View
            style={{
              position: 'absolute',
              left: spacing.sp3,
              right: spacing.sp3,
              bottom: spacing.sp7 + 64,
              backgroundColor: bg.raised2,
              borderRadius: r.md,
              borderWidth: 1,
              borderColor: stroke.hairline,
              padding: spacing.sp3,
            }}
          >
            <AnText variant="caption" color="muted">
              ⚠ {createError}
            </AnText>
          </View>
        ) : null}

        {/* FAB «+ Создать»: круглая золотая кнопка справа снизу (токены gold.base /
            bg.raised2, hex запрещён), абсолют поверх ленты. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Создать пост"
          disabled={submitting}
          onPress={() => setShowCreate(true)}
          style={{
            position: 'absolute',
            right: spacing.sp4,
            bottom: spacing.sp7,
            minWidth: 56,
            height: 56,
            paddingHorizontal: spacing.sp3,
            borderRadius: 28,
            backgroundColor: gold.base,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: submitting ? 0.6 : 1,
          }}
        >
          {/* Текст на золотой подложке тёмным цветом поверхности (bg.raised2 —
              тот же контрастный дуэт gold.base/bg.raised2, что thumb у Switch в листе). */}
          <AnText variant="body" style={{ color: bg.raised2 }}>
            + Создать
          </AnText>
        </Pressable>
      </View>

      <CreatePostSheet
        visible={showCreate}
        onClose={() => {
          // Пока идёт публикация — закрытие блокируем, чтобы не бросить запрос на середине.
          if (!submitting) setShowCreate(false);
        }}
        onCreate={(payload) => {
          void onCreatePost(payload);
        }}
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
