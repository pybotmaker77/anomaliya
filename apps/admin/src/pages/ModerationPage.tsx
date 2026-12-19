import { useCallback, useEffect, useState } from 'react';
import { Pagination } from '../components/Pagination';
import type { Row } from '../lib/supabase';
import { errText, fromCounted, updateById } from '../lib/supabase';
import { badgeColor, theme, ui } from '../lib/theme';

const PAGE_SIZE = 25;

/**
 * Очередь модерации постов: moderation_queue со status = 'pending'.
 * Approve/reject — update строки очереди + синхронизация moderation_status поста в blog_posts
 * (значения колонок взяты из BlogPostsRow: 'approved_human' | 'removed').
 */
export function ModerationPage() {
  const [rows, setRows] = useState<Array<Row<'moderation_queue'>>>([]);
  const [posts, setPosts] = useState<Record<string, Row<'blog_posts'>>>({});
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, count, error: qErr } = await fromCounted('moderation_queue')
        .eq('item_type', 'post')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (qErr) throw new Error(qErr.message);
      const items = data ?? [];
      setRows(items);
      setTotal(count);

      // Подтягиваем тексты постов из очереди одним запросом in(...).
      const postIds = items.map((i) => i.item_id);
      if (postIds.length > 0) {
        const postsRes = await fromCounted('blog_posts').in('id', postIds);
        if (postsRes.error) throw new Error(postsRes.error.message);
        const map: Record<string, Row<'blog_posts'>> = {};
        for (const p of postsRes.data ?? []) map[p.id] = p;
        setPosts(map);
      } else {
        setPosts({});
      }
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(item: Row<'moderation_queue'>, approve: boolean) {
    setBusyId(item.id);
    setError(null);
    try {
      await updateById('moderation_queue', item.id, {
        status: approve ? 'approved' : 'removed',
        decided_at: new Date().toISOString(),
        decision_note: approve ? 'approved via admin MVP' : 'rejected via admin MVP',
      });
      // Синхронизируем статус самого поста (колонка moderation_status в blog_posts).
      await updateById('blog_posts', item.item_id, {
        moderation_status: approve ? 'approved_human' : 'removed',
      });
      setRows((prev) => prev.filter((r) => r.id !== item.id));
      setTotal((t) => (t == null ? t : Math.max(0, t - 1)));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>Модерация постов</h1>
      <p style={ui.subtitle}>Очередь moderation_queue · item_type = post · status = pending</p>
      {error && <div style={ui.error}>{error}</div>}

      <div style={ui.toolbar}>
        <button type="button" style={ui.btnGhost} onClick={() => void load()} disabled={loading}>
          Обновить очередь
        </button>
        {loading && <span style={ui.muted}>Загрузка…</span>}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {rows.map((item) => {
          const post = posts[item.item_id];
          return (
            <div key={item.id} style={ui.card}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 260 }}>
                  <div style={{ color: theme.text, fontSize: 15, fontWeight: 600, marginBottom: 4 }}>
                    {post?.title || '(без заголовка)'}
                  </div>
                  <div style={{ color: theme.textMuted, fontSize: 13, whiteSpace: 'pre-wrap' }}>
                    {(post?.body ?? `post ${item.item_id}`).slice(0, 400)}
                  </div>
                  <div style={{ ...ui.muted, marginTop: 8 }}>
                    источник: {item.source} · вердикт ИИ:{' '}
                    <span style={{ ...ui.badge, color: badgeColor(item.status) }}>{item.status}</span> ·{' '}
                    {new Date(item.created_at).toLocaleString('ru-RU')}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    style={ui.btn}
                    disabled={busyId === item.id}
                    onClick={() => void decide(item, true)}
                  >
                    Одобрить
                  </button>
                  <button
                    type="button"
                    style={ui.btnDanger}
                    disabled={busyId === item.id}
                    onClick={() => void decide(item, false)}
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            </div>
          );
        })}
        {!loading && rows.length === 0 && <div style={{ ...ui.card, color: theme.textMuted }}>Очередь пуста 🎉</div>}
      </div>

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
    </div>
  );
}
