-- ============================================================
-- CHANGE_FIX_ASSERTS_02.sql  — точечная починка A17
-- Комментарий не может быть датирован раньше поста. Прошлый патч
-- сжал ленту постов в окно 13 дней, а комментарии остались на старых
-- метках -> часть оказалась «до» своего поста. Тянем каждый отстающий
-- комментарий на старт сразу за публикацией его поста (стабильный
-- офсет 1..48 часов по хешу id). Идемпотентен.
-- ============================================================
BEGIN;
SELECT set_config('app.server_write','on', true);

UPDATE comments c
   SET created_at = p.published_at
        + ((abs(hashtext(c.id::text)) % 48) * interval '1 hour')
  FROM blog_posts p
 WHERE c.post_id = p.id
   AND c.is_seed AND p.is_seed
   AND c.created_at < p.published_at;

COMMIT;

-- самоконтроль (должно быть 0)
SELECT count(*) AS comments_before_post
  FROM comments c JOIN blog_posts p ON p.id = c.post_id
 WHERE c.is_seed AND p.is_seed AND c.created_at < p.published_at;
