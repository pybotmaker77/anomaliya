// Бизнесы, лента, stories, follows. Даты — окна свежести ТЗ-SYN-04 / ТЗ-A07-L05.
import { Ctx, uid } from './ctx.js';
import { D, H } from '../core.js';
import { BIZ_WORDS_A, BIZ_WORDS_B, INDUSTRIES, POST_TEMPLATES, ANNOUNCE_TITLES, COMMENT_POOL } from '../names.js';

const postDate = (rng: Ctx['rng'], asOf: number): number => {
  const r = rng.next();
  if (r < 0.45) return asOf - rng.i(1, 48) * H;          // 40% за 48 ч (+запас на дисперсию)
  if (r < 0.90) return asOf - rng.i(49, 14 * 24) * H;    // 80% за 14 дней (+запас)
  return asOf - rng.i(15, 30) * D;                        // хвост до 30 дней
};

export function genBusinesses(c: Ctx): void {
  const { sql, rng, cfg, asOf } = c;
  const rows: any[] = [];
  const target = Math.max(60, Math.round(cfg.rows * 1.2));
  const heavy = new Set(rng.sample(c.users.map((u) => u.idx), Math.min(10, c.users.length)));
  let i = 0;
  while (rows.length < target) {
    const owner = c.users[i % c.users.length];
    const quota = heavy.has(owner.idx) ? 3 + rng.i(0, 1) : 1 + rng.i(0, 1);
    for (let k = 0; k < quota && rows.length < target; k++) {
      const nm = `${rng.pick(BIZ_WORDS_A)} ${rng.pick(BIZ_WORDS_B)} #${rows.length + 1}`;
      rows.push({ owner_id: owner.id, name: nm, industry: rng.pick([...INDUSTRIES]), city: owner.city,
        stage: rng.pick(['idea', 'u1m', '1_10m', '1_10m', 'over_10m']),
        description: `${nm}: направление бизнеса в городе ${owner.city}. Работаем с 20${rng.i(18, 24)} года, команда ${rng.i(2, 40)} человек.`,
        finance: sql.j(rng.chance(0.4) ? {} : { revenue_by_month: Array.from({ length: 6 }, () => rng.i(300, 3000) * 1000), expenses: rng.i(200, 2500) * 1000, margin: +rng.float(12, 38).toFixed(1) }),
        logo_url: null, site_url: null, tg_url: `https://t.me/biz_${rows.length}`, project_id: null, _c: asOf - rng.i(10, 200) * D });
    }
    i++;
  }
  sql.insert('businesses', ['owner_id', 'name', 'industry', 'city', 'stage', 'description', 'finance', 'logo_url', 'site_url', 'tg_url', 'project_id'],
    rows, (_r, i2) => `business:${i2}`);
}

export function genFeed(c: Ctx): void {
  const { sql, rng, cfg, asOf } = c;
  const nPosts = Math.max(200, Math.round(cfg.rows * 3.4));
  const viral = new Set(rng.sample(Array.from({ length: nPosts }, (_, x) => x), 5));
  const posts: any[] = [];
  for (let i = 0; i < nPosts; i++) {
    const author = i % 9 === 0 && c.demo['demo_blogger'] ? c.demo['demo_blogger'] : rng.pick(c.users);
    const [title, bodyT] = rng.pick(POST_TEMPLATES);
    const pub = postDate(rng, asOf);
    const announce = i < 3 || i === nPosts - 1;
    const want = Math.min(c.users.length, viral.has(i) ? 40 + rng.i(0, 25) : Math.floor(1250 / nPosts) + 6 + rng.i(0, 4));
    posts.push({ author, title: announce ? rng.pick(ANNOUNCE_TITLES) : title, body: bodyT.replace('{n}', String(rng.i(2, 40))),
      pub, premium: rng.chance(0.15), photo: rng.chance(0.12), announce, idx: i, want });
  }
  // лайки/комментарии планируем ДО вставки постов: счётчики пишутся истинными (G8-консистентность)
  const lrows: any[] = [];
  for (const p of posts) for (const u of rng.sample(c.users, p.want)) {
    const spanMin = Math.max(2, Math.floor((asOf - p.pub) / 60000) - 1);   // лайк строго позже поста
    lrows.push({ post_id: uid(`post:${p.idx}`), user_id: u.id, _c: p.pub + rng.i(1, spanMin) * 60000 });
  }
  const crows: any[] = [];
  for (const p of posts) {
    if (!rng.chance(0.7)) continue;
    const spanMin = Math.max(2, Math.floor((asOf - p.pub) / 60000) - 1);   // комментарий строго позже поста
    for (let j = 0; j < rng.i(1, 6); j++) {
      crows.push({ post_id: uid(`post:${p.idx}`), author_id: rng.pick(c.users).id, parent_id: null,
        body: rng.pick(COMMENT_POOL), status: 'active', removed_reason: null, _c: p.pub + rng.i(1, spanMin) * 60000 });
    }
  }
  const lcBy: Record<string, number> = {}; const ccBy: Record<string, number> = {};
  for (const r of lrows) lcBy[r.post_id as string] = (lcBy[r.post_id as string] ?? 0) + 1;
  for (const r of crows) ccBy[r.post_id as string] = (ccBy[r.post_id as string] ?? 0) + 1;
  sql.insert('blog_posts', ['id_client', 'author_id', 'business_id', 'project_id', 'kind', 'title', 'body', 'media', 'is_premium',
    'status', 'deleted_at', 'moderation_status', 'ai_verdict', 'moderation_reason', 'likes_count', 'comments_count', 'edited_at', 'published_at'],
    posts.map((p) => ({ id_client: null, author_id: p.author.id, business_id: null, project_id: null,
      kind: p.announce ? 'announcement' : 'post', title: p.title, body: p.body,
      media: sql.j(p.photo ? [{ url: `https://cdn.anomaliya.demo/feed/p${p.idx}.jpg`, w: 1080, h: 720 }] : []),
      is_premium: p.premium, status: 'published', deleted_at: null, moderation_status: rng.pick(['approved_auto', 'approved_auto', 'approved_human']),
      ai_verdict: null, moderation_reason: null, likes_count: lcBy[uid(`post:${p.idx}`)] ?? 0, comments_count: ccBy[uid(`post:${p.idx}`)] ?? 0,
      edited_at: null, published_at: new Date(p.pub).toISOString(), _c: p.pub })),
    (_r, i) => `post:${i}`);
  sql.insert('comments', ['post_id', 'author_id', 'parent_id', 'body', 'status', 'removed_reason'], crows, (_r, i) => `comment:${i}`);
  sql.insert('likes', ['post_id', 'user_id'], lrows, (r) => `like:${r['post_id']}:${r['user_id']}`);
  sql.chunks.push('-- сверочный агрегатор G8 (идемпотентная самопочинка счётчиков)');
  sql.chunks.push("UPDATE blog_posts p SET comments_count = COALESCE((SELECT count(*) FROM comments c WHERE c.post_id=p.id AND c.status='active' AND c.is_seed),0) WHERE p.is_seed;");
  sql.chunks.push("UPDATE blog_posts p SET likes_count = COALESCE((SELECT count(*) FROM likes l WHERE l.post_id=p.id AND l.is_seed),0) WHERE p.is_seed;");
}

export function genStoriesFollows(c: Ctx): void {
  const { sql, rng, cfg, asOf } = c;
  const live = rng.i(14, 18);   // ≥8 живых (A07-L05), норматив §3.5.1 12–20
  const rows: any[] = [];
  for (let i = 0; i < live + rng.i(4, 8); i++) {
    const born = i >= live ? asOf - rng.i(26, 60) * 24 * H : asOf - rng.i(1, 20) * H;
    rows.push({ author_id: rng.pick(c.users).id, media: sql.j({ url: `https://cdn.anomaliya.demo/stories/s${i}.jpg`, w: 720, h: 1280 }),
      expires_at: new Date(born + 24 * H).toISOString(), views_count: rng.i(3, 120), _c: born });
  }
  sql.insert('stories', ['author_id', 'media', 'expires_at', 'views_count'], rows, (_r, i2) => `story:${i2}`);
  const frows: any[] = []; const seen = new Set<string>();
  const need = Math.max(400, cfg.rows * 7); let guard = 0;
  while (frows.length < need && guard++ < need * 6) {
    const fu = rng.pick(c.users);
    if (!rng.chance(0.85) && c.projectIds.length) {
      const pid = rng.pick(c.projectIds);
      if (seen.has(`${fu.id}|p|${pid}`)) continue; seen.add(`${fu.id}|p|${pid}`);
      frows.push({ follower_id: fu.id, target_type: 'project', target_id: pid, _c: asOf - rng.i(1, 60) * D });
    } else {
      const t = rng.pick(c.users); if (t.id === fu.id) continue;
      if (seen.has(`${fu.id}|u|${t.id}`)) continue; seen.add(`${fu.id}|u|${t.id}`);
      frows.push({ follower_id: fu.id, target_type: 'user', target_id: t.id, _c: asOf - rng.i(1, 60) * D });
    }
  }
  sql.insert('follows', ['follower_id', 'target_type', 'target_id'], frows, (r) => `follow:${r['follower_id']}:${r['target_id']}`);
}
