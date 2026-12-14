-- 0012a UP. Триггеры контента (02a §3/§6): очередь модерации постов (ТРАНЗ-1), счётчики формой x=x±1
-- (вердикты ТРАНЗ-2/Б-9; форма SET = (SELECT COUNT(*)) запрещена), глубина тредов ровно 1 уровень.
BEGIN;

-- ОБЯЗАТЕЛЬНО: trg_blog_posts_enqueue — клиент выполняет один INSERT поста, второй путь записи в очередь исключён.
CREATE OR REPLACE FUNCTION public.trg_blog_posts_enqueue_fn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  PERFORM set_config('app.server_write', 'on', true);
  INSERT INTO public.moderation_queue AS q (item_type, item_id, source, status, decided_at, decision_note, is_seed)
  VALUES ('post', NEW.id, 'manual',
          CASE NEW.moderation_status
            WHEN 'approved_auto'   THEN 'approved_auto'
            WHEN 'approved_human'  THEN 'approved'
            WHEN 'removed'         THEN 'removed'
            ELSE 'pending' END,
          CASE WHEN NEW.moderation_status IN ('pending_ai','flagged_ai') THEN NULL ELSE now() END,
          CASE WHEN NEW.moderation_status = 'removed'
               THEN coalesce(NEW.moderation_reason, 'Снято при публикации') END,
          NEW.is_seed)
  ON CONFLICT (item_type, item_id) WHERE status = 'pending' DO NOTHING; -- идемпотентность повторной публикации/засева
  RETURN NEW;
END $$;
CREATE TRIGGER trg_blog_posts_enqueue AFTER INSERT ON public.blog_posts
  FOR EACH ROW EXECUTE FUNCTION public.trg_blog_posts_enqueue_fn();

-- Likes: нормативная форма x = x ± 1 (не пересчёт агрегатом). SECURITY DEFINER + server_write:
-- счётчик правит триггер даже при действующих RLS/protect_columns (иначе UPDATE дал бы 0 строк у чужого поста).
CREATE OR REPLACE FUNCTION public.trg_likes_counter_fn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  PERFORM set_config('app.server_write', 'on', true);
  IF TG_OP = 'INSERT' THEN
    UPDATE public.blog_posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.blog_posts SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_likes_count_incdec AFTER INSERT OR DELETE ON public.likes
  FOR EACH ROW EXECUTE FUNCTION public.trg_likes_counter_fn();

-- Comments: тот же норматив; учитывается только status='active', переход active↔removed — UPDATE-дельта той же формы.
CREATE OR REPLACE FUNCTION public.trg_comments_counter_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ DECLARE was_active boolean; is_active boolean; pid uuid;
  BEGIN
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
CREATE TRIGGER trg_comments_count_incdec AFTER INSERT OR UPDATE OF status OR DELETE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.trg_comments_counter_fn();

-- Ровно один уровень вложенности (ТЗ-E13-L07).
CREATE OR REPLACE FUNCTION public.trg_comments_depth_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.parent_id IS NOT NULL AND
     EXISTS (SELECT 1 FROM public.comments p WHERE p.id = NEW.parent_id AND p.parent_id IS NOT NULL)
  THEN PERFORM app.fail('COMMENT_DEPTH_LIMIT'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_comments_depth BEFORE INSERT OR UPDATE OF parent_id ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.trg_comments_depth_fn();

COMMIT;
