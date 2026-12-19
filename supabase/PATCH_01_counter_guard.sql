-- ПАТЧ 01 · счётчик комментариев: легализация серверного обновления счётчиков
-- (дефект Ф0: триггер-счётчик не помечал запись серверной, защита колонок её отклоняла)
-- Запустить ОДИН раз в SQL Editor, затем продолжить загрузку частей сида с места остановки
-- (части идемпотентны — можно и с начала, дублей не будет).
CREATE OR REPLACE FUNCTION public.trg_comments_counter_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ DECLARE was_active boolean; is_active boolean; pid uuid;
  BEGIN
    PERFORM set_config('app.server_write', 'on', true);
    IF TG_OP = 'INSERT' THEN
      IF NEW.status = 'active' THEN
        UPDATE public.blog_posts SET comments_count = comments_count + 1 WHERE id = NEW.post_id;
      END IF;
      RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
      IF OLD.status = 'active' THEN
        UPDATE public.blog_posts SET comments_count = GREATEST(comments_count - 1, 0) WHERE id = OLD.post_id;
      END IF;
      RETURN OLD;
    ELSE -- UPDATE: дельта только при смене активности
      was_active := OLD.status = 'active';
      is_active  := NEW.status = 'active';
      IF was_active AND NOT is_active THEN
        UPDATE public.blog_posts SET comments_count = GREATEST(comments_count - 1, 0) WHERE id = NEW.post_id;
      ELSIF is_active AND NOT was_active THEN
        UPDATE public.blog_posts SET comments_count = comments_count + 1 WHERE id = NEW.post_id;
      END IF;
      RETURN NEW;
    END IF;
  END $$;
