# -*- coding: utf-8 -*-
"""Бизнесы, лента (posts/comments/likes), stories, follows. Даты — окна свежести ТЗ-SYN-04/A07-L05."""
from pdata import POOL, avatar
from pcore import NUM, D, H, uid


def _post_date(rng, af):
    """40% ≤24ч? нет: 40% за 48ч, 80% за 14д, хвост до 30д (ТЗ-SYN-04)."""
    r = rng.next()
    if r < 0.45:   # норматив «40% за 48ч» с запасом на дисперсию выборки
        return af - rng.i(1, 48) * H
    if r < 0.90:   # «80% за 14 дней» с запасом
        return af - rng.i(49, 14 * 24) * H
    return af - rng.i(15, 30) * D


def gen_businesses(ctx):
    sql, rng, cfg = ctx['sql'], ctx['rng'], ctx['cfg']
    af, users = ctx['as_of'], ctx['users']
    rows, owners = [], []
    target = max(60, int(cfg['rows'] * 1.2))
    heavy = set(rng.sample([u['idx'] for u in users], min(10, len(users))))
    i = 0
    while len(rows) < target:
        owner = users[i % len(users)]
        quota = 3 + rng.i(0, 1) if owner['idx'] in heavy else (1 if rng.chance(0.7) else 2)
        for k in range(quota):
            if len(rows) >= target:
                break
            nm = f"{rng.pick(POOL['biz_a'])} {rng.pick(POOL['biz_b'])} #{len(rows)+1}"
            ind = rng.pick(POOL['industries'])
            rows.append({'owner_id': owner['id'], 'name': nm, 'industry': ind, 'city': owner['city'],
                         'stage': rng.pick(['idea', 'u1m', '1_10m', '1_10m', 'over_10m']),
                         'description': f"{nm}: {rng.pick(POOL['directions']).lower()} в городе {owner['city']}. Работаем с 20{rng.i(18, 24)} года, команда {rng.i(2, 40)} человек.",
                         'finance': sql.j({} if rng.chance(0.4) else {'revenue_by_month': [rng.i(300, 3000) * 1000 for _ in range(6)], 'expenses': rng.i(200, 2500) * 1000, 'margin': round(rng.f(12, 38), 1), 'forecast': 'расчётный показатель'}),
                         'logo_url': None, 'site_url': None, 'tg_url': f"https://t.me/{POOL['storage_base'].split('//')[1]}/{len(rows)}",
                         'project_id': None, '_c': af - rng.i(10, 200) * D})
        i += 1
    sql.insert('businesses', ['owner_id', 'name', 'industry', 'city', 'stage', 'description', 'finance',
                              'logo_url', 'site_url', 'tg_url', 'project_id'], rows,
               lambda r, i: f'business:{i}')
    ctx['biz_rows'] = rows


def gen_feed(ctx):
    sql, rng, cfg = ctx['sql'], ctx['rng'], ctx['cfg']
    af, users = ctx['as_of'], ctx['users']
    n_posts = max(200, int(cfg['rows'] * 3.4))
    viral = set(rng.sample(range(n_posts), 5))
    posts = []
    for i in range(n_posts):
        author = users[0] if i % 9 == 0 and 'demo_blogger' in ctx['demo'] else rng.pick(users)
        title, body = rng.pick(POOL['post_templates'])
        body = body.replace('{n}', str(rng.i(2, 40)))
        pub = _post_date(rng, af)
        announce = i in (0, 1, 2) or i in (n_posts - 1,)
        base_likes = max(6, 1250 // n_posts + 6)
        want = min(len(users), (40 + rng.i(0, 25)) if i in viral else base_likes + rng.i(0, 4))
        posts.append({'author': author, 'title': rng.pick(POOL['announce_titles'])[:155] if announce else title,
                      'body': body, 'pub': pub, 'premium': rng.chance(0.15), 'photo': rng.chance(0.12),
                      'announce': announce, 'idx': i, 'want': want})
    # лайки и комментарии планируем ДО вставки постов — счётчики пишутся истинными (G8-консистентность)
    lrows, li = [], 0
    for p in posts:
        pid = uid(f'post:{p["idx"]}')
        for uidv in rng.sample([u['id'] for u in users], p['want']):
            span_min = max(2, int((af - p['pub']) / 60000) - 1)     # лайк строго позже поста
            lrows.append({'post_id': pid, 'user_id': uidv, '_c': p['pub'] + rng.i(1, span_min) * 60000})
            li += 1
    crows = []
    for p in posts:
        if not rng.chance(0.7):
            continue
        for j in range(rng.i(1, 6)):
            au = rng.pick(users)
            span_min = max(2, int((af - p['pub']) / 60000) - 1)     # комментарий строго позже поста (A17)
            ts = p['pub'] + rng.i(1, span_min) * 60000
            crows.append({'post_id': uid(f'post:{p["idx"]}'), 'author_id': au['id'], 'parent_id': None,
                          'body': rng.pick(POOL['comments']), 'status': 'active', 'removed_reason': None, '_c': ts})
    lc_by, cc_by = {}, {}
    for r in lrows:
        lc_by[r['post_id']] = lc_by.get(r['post_id'], 0) + 1
    for r in crows:
        cc_by[r['post_id']] = cc_by.get(r['post_id'], 0) + 1
    sql.insert('blog_posts',
               ['id_client', 'author_id', 'business_id', 'project_id', 'kind', 'title', 'body', 'media',
                'is_premium', 'status', 'deleted_at', 'moderation_status', 'ai_verdict', 'moderation_reason',
                'likes_count', 'comments_count', 'edited_at', 'published_at'],
               [{'id_client': None, 'author_id': p['author']['id'], 'business_id': None, 'project_id': None,
                 'kind': 'announcement' if p['announce'] else 'post', 'title': p['title'], 'body': p['body'],
                 'media': sql.j([{'url': f"{POOL['storage_base']}/feed/p{p['idx']:03d}.jpg", 'w': 1080, 'h': 720}]) if p['photo'] else sql.j([]),
                 'is_premium': p['premium'], 'status': 'published', 'deleted_at': None,
                 'moderation_status': rng.pick(['approved_auto', 'approved_auto', 'approved_human']),
                 'ai_verdict': None, 'moderation_reason': None,
                 'likes_count': lc_by.get(uid(f'post:{p["idx"]}'), 0),
                 'comments_count': cc_by.get(uid(f'post:{p["idx"]}'), 0),
                 'edited_at': None, 'published_at': ctx['iso'](p['pub']), '_c': p['pub']} for p in posts],
               lambda r, i: f'post:{i}')
    ctx['posts'] = posts
    sql.insert('comments', ['post_id', 'author_id', 'parent_id', 'body', 'status', 'removed_reason'], crows,
               lambda r, i: f'comment:{i}')
    sql.insert('likes', ['post_id', 'user_id'], lrows, lambda r, i: f"like:{r['post_id']}:{r['user_id']}")
    # сверочный агрегатор G8 (идемпотентен; на чистом засеве — no-op, при рассинхроне триггерами — лечит)
    sql.chunks.append("-- сверочный агрегатор G8 (идемпотентная самопочинка счётчиков)")
    sql.chunks.append("UPDATE blog_posts p SET comments_count = COALESCE((SELECT count(*) FROM comments c WHERE c.post_id = p.id AND c.status='active' AND c.is_seed),0) WHERE p.is_seed;")
    sql.chunks.append("UPDATE blog_posts p SET likes_count = COALESCE((SELECT count(*) FROM likes l WHERE l.post_id = p.id AND l.is_seed),0) WHERE p.is_seed;")
    ctx['like_total'] = li


def gen_stories_follows(ctx):
    sql, rng, cfg = ctx['sql'], ctx['rng'], ctx['cfg']
    af, users = ctx['as_of'], ctx['users']
    live = rng.i(14, 18)          # окно A07-L05: ≥8 неистёкших, норматив §3.5.1 12–20
    rows = []
    for i in range(live + rng.i(4, 8)):   # + истёкшие для правдоподобия
        a = rng.pick(users)
        born = af - rng.i(26, 60) * 24 * H if i >= live else af - rng.i(1, 20) * H
        exp = born + 24 * H
        rows.append({'author_id': a['id'], 'media': sql.j({'url': f"{POOL['avatar_base'].rsplit('/',1)[0]}/stories/s{i:03d}.jpg", 'w': 720, 'h': 1280}),
                     'expires_at': ctx['iso'](exp), 'views_count': rng.i(3, 120), '_c': born})
    sql.insert('stories', ['author_id', 'media', 'expires_at', 'views_count'], rows, lambda r, i: f'story:{i}')
    ctx['story_live'] = live
    frows = []
    seen = set()
    demo_users = list(ctx['demo'].values())
    pairs_needed = max(400, int(cfg['rows'] * 7))
    guard = 0
    while len(frows) < pairs_needed and guard < pairs_needed * 6:
        guard += 1
        fu = rng.pick(users)
        if rng.chance(0.85):
            tg = rng.pick(users)
            if tg['idx'] == fu['idx']:
                continue
            key = (fu['idx'], 'user', tg['slug'])
            tid = tg['id']
        else:
            if not ctx.get('project_ids_pool'):
                continue
            pid = rng.choice(ctx['project_ids_pool'])
            key = (fu['idx'], 'project', pid)
            tid = pid
        if key in seen:
            continue
        seen.add(key)
        frows.append({'follower_id': fu['id'], 'target_type': key[1], 'target_id': tid,
                      '_c': af - rng.i(1, 60) * D})
    # осмысленная E11 у демо: каждый демо-аккаунт подписан на 12 разных активных авторов
    for du in demo_users:
        for t in rng.sample([u for u in users if u['idx'] != du['idx']], 12):
            key = (du['idx'], 'user', t['slug'])
            if key in seen:
                continue
            seen.add(key)
            frows.append({'follower_id': du['id'], 'target_type': 'user', 'target_id': t['id'], '_c': af - rng.i(1, 60) * D})
    sql.insert('follows', ['follower_id', 'target_type', 'target_id'], frows,
               lambda r, i: f"follow:{r['follower_id']}:{r['target_id']}")
