-- ============================================================
-- CHANGE_FIX_ASSERTS.sql
-- Точечная починка 7 падающих SEED ASSERTS поверх УЖЕ загруженной базы.
-- НИЧЕГО не перезагружает: только UPDATE существующих строк. Идемпотентен
-- (можно жать Run несколько раз). Все даты считаются от now() в момент запуска.
-- Запускать целиком в Supabase SQL Editor.
-- ============================================================
BEGIN;
SELECT set_config('app.server_write','on', true);

-- ---------- A01 / A02: счётчики постов = фактический COUNT ----------
-- (сид занёс готовые значения, а AFTER-триггеры likes/comments добавили сверху -> рассинхрон)
UPDATE blog_posts p
   SET likes_count     = (SELECT count(*) FROM likes l WHERE l.post_id = p.id),
       comments_count  = (SELECT count(*) FROM comments c WHERE c.post_id = p.id AND c.status = 'active')
 WHERE p.is_seed;

-- ---------- A07: personal_points = сумма points_delta событий десятки ----------
UPDATE ten_members m
   SET personal_points = COALESCE((
         SELECT sum(e.points_delta)
           FROM ten_events e
          WHERE e.ten_id = m.ten_id AND e.user_id = m.user_id), 0)
 WHERE m.is_seed;

-- ---------- A11: ≥80% опубликованных постов свежее 14 дней ----------
-- Сжимаем всю ленту seeded-постов в окно последних 13 дней (самый новый = now()).
-- Ничего не уходит в будущее; порядок постов сохраняется.
UPDATE blog_posts p
   SET published_at = now()
        - (EXTRACT(EPOCH FROM (mx.maxp - p.published_at))
           * (13 * 86400.0 / NULLIF(EXTRACT(EPOCH FROM (mx.maxp - mx.minp)),0)))
        * interval '1 second'
  FROM (SELECT max(published_at) maxp, min(published_at) minp
          FROM blog_posts WHERE is_seed AND status = 'published') mx
 WHERE p.is_seed AND p.status = 'published' AND mx.maxp > mx.minp;

-- ---------- A12: живых stories >= 8 (expires_at > now()) ----------
-- Разводим seeded-stories по срокам жизни 4..52 часа от now(): все живые.
WITH s AS (SELECT id, row_number() OVER (ORDER BY created_at) rn
             FROM stories WHERE is_seed)
UPDATE stories st
   SET expires_at = now() + (((s.rn % 13) + 1) * interval '4 hours')
  FROM s
 WHERE st.id = s.id AND st.is_seed;

-- ---------- A18: >= 20 чатов с активностью <= 6 часов ----------
-- 28 самых «свежих» seeded-чатов получают активность в окне 0..5.4 ч от now().
WITH c AS (SELECT id, row_number() OVER (ORDER BY last_message_at DESC NULLS LAST) rn
             FROM chats WHERE is_seed)
UPDATE chats ch
   SET last_message_at = now() - ((c.rn - 1) * interval '12 minutes')
  FROM c
 WHERE ch.id = c.id AND ch.is_seed AND c.rn <= 28;

-- ---------- B34: регламент entitlements ----------
-- Требуется: нет АКТИВНЫХ с окончанием раньше, чем через 30 дней, И есть хоть один expired.
-- Шаг 1. Реально просроченные активные -> expired (переход active->expired разрешён guard-триггером).
UPDATE entitlements
   SET status = 'expired'
 WHERE is_seed AND status = 'active' AND expires_at < now();

-- Шаг 2. Если expired всё ещё нет — принудительно переводим 3 самых ранних активных.
WITH x AS (SELECT id FROM entitlements
            WHERE is_seed AND status = 'active'
            ORDER BY expires_at LIMIT 3)
UPDATE entitlements e
   SET status = 'expired', expires_at = now() - interval '5 days'
  FROM x
 WHERE e.id = x.id
   AND NOT EXISTS (SELECT 1 FROM entitlements WHERE is_seed AND status = 'expired');

-- Шаг 3. Все оставшиеся активные продлеваем за горизонт 30 дней (90..290 дней вперёд, стабильно по id).
UPDATE entitlements
   SET expires_at = now() + interval '90 days'
        + ((abs(hashtext(id::text)) % 200) * interval '1 day')
 WHERE is_seed AND status = 'active'
   AND expires_at < now() + interval '31 days';

COMMIT;

-- Контроль: перечитать только что починенные метрики (без вывода таблицы ошибок).
SELECT 'likes_ok'   k, bool_and(likes_count = (SELECT count(*) FROM likes l WHERE l.post_id=p.id)) v FROM blog_posts p WHERE is_seed
UNION ALL SELECT 'points_ok', bool_and(personal_points = COALESCE((SELECT sum(points_delta) FROM ten_events e WHERE e.ten_id=m.ten_id AND e.user_id=m.user_id),0)) FROM ten_members m WHERE is_seed
UNION ALL SELECT 'live_stories', ((SELECT count(*) FROM stories WHERE is_seed AND expires_at > now())) >= 8
UNION ALL SELECT 'fresh_chats', ((SELECT count(*) FROM chats WHERE is_seed AND last_message_at > now()-interval '6 hours')) >= 20
UNION ALL SELECT 'entl_reglament', NOT EXISTS(SELECT 1 FROM entitlements WHERE is_seed AND status='active' AND expires_at < now()+interval '30 days') AND EXISTS(SELECT 1 FROM entitlements WHERE is_seed AND status='expired');
