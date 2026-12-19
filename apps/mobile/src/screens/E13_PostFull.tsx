import React from 'react';
import { Image, ScrollView, Share, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import {
  AnAvatar,
  AnBox,
  AnButton,
  AnGateBadge,
  AnInput,
  AnScreen,
  AnText,
} from '@anomaliya/ui-kit';
import { useEntitlement, type BlogPost, type DataPort } from '@anomaliya/data-access';

import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

// NOTE(контракты ui-kit): точные пропсы AnAvatar/AnGateBadge/AnInput/AnButton не зафиксированы
// в видимых источниках (packages/ui-kit/src/components/* вне этой волны) — использованы
// минимально правдоподобные по конвенции репозитория (camelCase от канонических колонок 02a:
// author_name→name, author_avatar_url→uri). При расхождении — править здесь, одним местом.

/**
 * E13 «Публикация» — полная страница поста (D1-12). Паттерн состояний — Generic.tsx:
 * AnScreen(phase) c skeleton/retry/serverMessage (G-3 обязательны).
 * Гейтинг: post_locked(p) = p.is_premium && !has_feature('premium_content') — тот же
 * предикат, что в E10_Feed; для locked-поста контент скрывается целиком (G-4).
 */

// ---------------------------------------------------------------------------
// CommentView — локальная проекция строки комментария.
// SINK: заменить на канон PostComment из @anomaliya/data-access (packages/data-access/src/types.ts)
// сразу после экспорта типа из пакета. Поля повторяют согласованный контракт порта
// postComments(postId): Promise<PostComment[]> / addPostComment(postId, body): Promise<PostComment>
// (id / author_name / body / created_at — конвенция канонических колонок 02a).
// ---------------------------------------------------------------------------

interface CommentView {
  id: string;
  author_name: string;
  body: string;
  created_at: string;
}

/**
 * SINK: локальное расширение контракта порта до мержа параллельной задачи DataPort
 * (postComments/addPostComment). После экспорта методов из интерфейса DataPort
 * (@anomaliya/data-access) удалить и cast, и этот интерфейс — экран останется типобезопасным.
 */
interface CommentsPort {
  postComments(postId: string): Promise<readonly CommentView[]>;
  addPostComment(postId: string, body: string): Promise<CommentView>;
}

/** «N ч назад» по целому числу часов; 0 → «только что», сутки → «N дн. назад». */
function formatHoursAgo(hours: number): string {
  if (hours <= 0) return 'только что';
  if (hours < 24) return `${hours} ч назад`;
  return `${Math.floor(hours / 24)} дн. назад`;
}

/** Возраст created_at в часах (RN-safe: без date-fns; NaN-guard на битую дату). */
function hoursSince(iso: string): number {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.round((Date.now() - t) / 3_600_000));
}

// ---------------------------------------------------------------------------
// FALLBACK-PANEL — минимальная панель «лайк / поделиться» внутри экрана.
// Когда параллельный агент сдаст ../components/feed/PostActions и контракт будет
// утверждён, заменить блок <FallbackPostActions …/> на:
//   import { PostActions } from '../components/feed/PostActions';
//   <PostActions post={post} liked={liked} likesCount={shownLikes} onToggleLike={onToggleLike} />
// ---------------------------------------------------------------------------

interface FallbackPostActionsProps {
  liked: boolean;
  likesCount: number;
  commentsCount: number;
  onToggleLike: () => void;
  onShare: () => void;
}

// FALLBACK-PANEL
function FallbackPostActions(props: FallbackPostActionsProps): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sp2, alignItems: 'center' }}>
      <AnButton
        label={`♥ ${props.likesCount}`}
        onPress={props.onToggleLike}
      />
      <AnButton label={`💬 ${props.commentsCount}`} onPress={() => undefined} />
      <AnButton label="↗ Поделиться" onPress={props.onShare} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Экран
// ---------------------------------------------------------------------------

export function PostFullScreen({
  route,
}: {
  route: { params: { postId: string } };
}): React.JSX.Element {
  const port = useAppPort();
  const premium = useEntitlement('premium_content');
  const res = useAsyncResource(port, (p) => p.postById(route.params.postId));

  // Комментарии — второй ПАРАЛЛЕЛЬНЫЙ ресурс (стартует вместе с postById, по postId из
  // роутера, не дожидаясь поста). emptyWhen намеренно нет: пустой список — нормальный
  // контент, лента/пост не должен гаснуть из-за отсутствия комментариев. Фаза комментов
  // живёт отдельно от фазы экрана: AnScreen ниже получает только res.phase (лента/пост).
  // SINK: методы постучат в DataPort после расширения контракта — снять адаптер ниже.
  const commentsPort = port as DataPort & CommentsPort;
  const commentsRes = useAsyncResource<readonly CommentView[]>(commentsPort, () =>
    commentsPort.postComments(route.params.postId),
    { deps: [route.params.postId] },
  );

  const post: BlogPost | null = res.data ?? null;
  const locked = post !== null && post.is_premium && !premium.hasAccess;

  const [draft, setDraft] = React.useState('');

  // Оптимистичная отправка: временная строка (pending) живёт отдельно от data ресурса;
  // при отказе порта снимается (откат) + inline-ошибка над формой. После успеха серверный
  // объект уходит в localAdds — виден сразу и переживает приход серверного эха
  // (дедуп по id ниже, АРХ-24). Смена поста сбрасывает локальный оверлей.
  const [pending, setPending] = React.useState<CommentView | null>(null);
  const [localAdds, setLocalAdds] = React.useState<readonly CommentView[]>([]);
  const [submitting, setSubmitting] = React.useState(false);
  const [commentError, setCommentError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setPending(null);
    setLocalAdds([]);
    setCommentError(null);
  }, [route.params.postId]);

  const serverComments: readonly CommentView[] = commentsRes.data ?? [];
  const shownComments: readonly CommentView[] = [
    ...serverComments,
    ...localAdds.filter((c) => !serverComments.some((s) => s.id === c.id)),
    ...(pending !== null ? [pending] : []),
  ];

  // Локальное состояние лайка поверх серверного snapshot (оптимистично; порт toggleLike есть).
  const [liked, setLiked] = React.useState<boolean>(false);
  const baseLiked = post?.liked_by_me ?? false;
  React.useEffect(() => {
    setLiked(baseLiked);
  }, [route.params.postId, baseLiked]);
  const shownLikes = (post?.likes_count ?? 0) + (liked === baseLiked ? 0 : liked ? 1 : -1);

  const onToggleLike = (): void => {
    const next = !liked;
    setLiked(next); // optimistic
    port.toggleLike(route.params.postId, next).catch(() => {
      // Откат при отказе порта (RLS/сеть): сервер — истина, повторим после retry экрана.
      setLiked(!next);
    });
  };

  const onShare = (): void => {
    const message = post ? post.title ?? post.body.slice(0, 120) : '';
    void Share.share({ message }).catch(() => undefined);
  };

  const onSubmitComment = async (): Promise<void> => {
    const text = draft.trim();
    if (text.length === 0 || submitting) return;
    setCommentError(null);
    // Optimistic append: временная строка с created_at=now; при отказе порта снимается
    // (откат), текст возвращаем в поле, ошибка — inline над формой.
    const temp: CommentView = {
      id: `pending-${Date.now()}`,
      author_name: 'Вы',
      body: text,
      created_at: new Date().toISOString(),
    };
    setPending(temp);
    setDraft('');
    setSubmitting(true);
    try {
      const created = await commentsPort.addPostComment(route.params.postId, text);
      // Серверный объект — истина: он уже может прийти и через reload ресурса, поэтому
      // дедуп по id в shownComments; временную строку снимаем сразу.
      setLocalAdds((prev) => [...prev, created]);
      setPending(null);
      commentsRes.reload();
    } catch (e) {
      setPending(null); // откат
      setDraft(text); // не теряем набранное
      setCommentError(e instanceof Error ? e.message : 'Не удалось отправить комментарий');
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
    >
      {post !== null ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: spacing.sp7 }}>
          {/* Шапка автора: AnAvatar + ник + «N ч назад». */}
          <AnBox padding={spacing.sp3} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 }}>
            <AnAvatar name={post.author_name} uri={post.author_avatar_url} />
            <View style={{ flex: 1 }}>
              <AnText variant="bodySm">{post.author_name}</AnText>
              <AnText variant="caption" color="muted">
                {formatHoursAgo(hoursSince(post.created_at))}
              </AnText>
            </View>
          </AnBox>

          {locked ? (
            /* Premium-замок: контент скрыт (G-4), только плашка + подсказка. */
            <AnBox padding={spacing.sp4} style={{ gap: spacing.sp3, alignItems: 'flex-start' }}>
              <AnGateBadge />
              <AnText variant="body" color="secondary">
                Публикация для премиум-подписчиков — оформите подписку, чтобы открыть текст и комментарии.
              </AnText>
              {/* TODO навигация: push('Tariffs', { feature: 'premium_content' }) — экран E71
                  уже объявлен в стеке (см. TariffsScreen в Generic.tsx); навигатор подключается в D1-15. */}
            </AnBox>
          ) : (
            <>
              {/* Контент: title + body с переносами. */}
              <View style={{ paddingHorizontal: spacing.sp3, gap: spacing.sp2 }}>
                {post.title !== null && post.title.length > 0 ? (
                  <AnText variant="h4">{post.title}</AnText>
                ) : null}
                <AnText variant="body">{post.body}</AnText>
              </View>

              {/* media[] — картинки горизонтально (канон REZ-12: массив MediaRef, не image_url). */}
              {post.media.some((m) => m.url.length > 0) ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginTop: spacing.sp3 }}
                  contentContainerStyle={{ gap: spacing.sp2, paddingHorizontal: spacing.sp3 }}
                >
                  {post.media
                    .filter((m) => m.url.length > 0)
                    .map((m, i) => (
                      <Image
                        key={`${post.id}-media-${i}`}
                        source={{ uri: m.url }}
                        style={{
                          width: 180,
                          height: m.w && m.h ? Math.round((180 * m.h) / m.w) : 180,
                        }}
                        resizeMode="cover"
                      />
                    ))}
                </ScrollView>
              ) : null}

              {/* Действия. // FALLBACK-PANEL — см. комментарий над FallbackPostActions. */}
              <View style={{ paddingHorizontal: spacing.sp3, paddingTop: spacing.sp3 }}>
                <FallbackPostActions
                  liked={liked}
                  likesCount={shownLikes}
                  commentsCount={post.comments_count + localAdds.length + (pending !== null ? 1 : 0)}
                  onToggleLike={onToggleLike}
                  onShare={onShare}
                />
              </View>

              {/* Блок комментариев: своя фаза (commentsRes) не гасит экран — при ошибке/загрузке
                  комментов пост остаётся читаемым, плашка только внутри этого блока. */}
              <View style={{ paddingHorizontal: spacing.sp3, paddingTop: spacing.sp4, gap: spacing.sp3 }}>
                <AnText variant="overline" color="secondary">
                  Комментарии · {shownComments.length}
                </AnText>

                {commentsRes.phase === 'loading' ? (
                  <AnText variant="caption" color="muted">
                    Загрузка комментариев…
                  </AnText>
                ) : null}
                {commentsRes.phase === 'errorNetwork' || commentsRes.phase === 'errorServer' ? (
                  <View style={{ gap: spacing.sp2 }}>
                    <AnText variant="caption" color="muted">
                      {commentsRes.error?.message ?? 'Комментарии не загрузились'}
                    </AnText>
                    <AnButton label="Повторить" onPress={commentsRes.retry} />
                  </View>
                ) : null}

                {shownComments.map((c) => (
                  <View key={c.id} style={{ flexDirection: 'row', gap: spacing.sp2 }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <AnText variant="bodySm">{c.author_name}</AnText>
                      <AnText variant="bodySm" color="secondary">
                        {c.body}
                      </AnText>
                      <AnText variant="caption" color="muted">
                        {formatHoursAgo(hoursSince(c.created_at))}
                      </AnText>
                    </View>
                  </View>
                ))}

                {commentsRes.phase === 'ready' && shownComments.length === 0 ? (
                  <AnText variant="caption" color="muted">
                    Комментариев пока нет — напишите первым.
                  </AnText>
                ) : null}

                {/* Форма нового комментария: await port.addPostComment, optimistic append с откатом. */}
                <View style={{ gap: spacing.sp2, paddingTop: spacing.sp2 }}>
                  <AnInput
                    value={draft}
                    onChangeText={setDraft}
                    placeholder="Написать комментарий…"
                    multiline
                  />
                  {commentError !== null ? (
                    <AnText variant="caption" color="muted">
                      ⚠ {commentError}
                    </AnText>
                  ) : null}
                  <AnButton
                    label="Отправить"
                    onPress={() => {
                      void onSubmitComment();
                    }}
                    disabled={draft.trim().length === 0 || submitting}
                  />
                </View>
              </View>
            </>
          )}
        </ScrollView>
      ) : null}
    </AnScreen>
  );
}
