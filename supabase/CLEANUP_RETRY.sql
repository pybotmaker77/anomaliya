-- ===== ОЧИСТКА ПОСЛЕ НЕУДАЧНОГО ПРОГОНА (запустить ОДИН раз перед повтором) =====
-- Первый запуск ALL_MIGRATIONS остановился на середине: часть объектов создалась.
-- Этот скрипт возвращает базу в чистое состояние (данных твоих нет — только наши объекты).
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;
