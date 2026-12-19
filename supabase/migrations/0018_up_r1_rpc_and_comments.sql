-- 0018 UP. R1: комментарии к постам блога + RPC-слой нарастающего выпуска R1
-- (event_rsvp, post_comment_add, listing_offer_decide, leaderboard_query).
-- Стиль: DDL — 0017 (ext-таблицы), триггер updated_at — 0013a (public.set_updated_at() существует, 0001),
-- RLS — 0014b/0017, RPC — 0013c (SECURITY DEFINER + SET search_path = public, pg_temp; коды отказов
-- через app.fail(code) → SQLSTATE 23514, код в начале сообщения; отказ доступа — app.rls_deny(reason)).
-- Имена колонок сверены с ALL_MIGRATIONS_FINAL.sql:
--   event_participants(id,event_id,user_id,response,responded_at,created_at,updated_at,is_seed),
--     UNIQUE (event_id,user_id) = event_participants_pair_ux, CK response IN ('invited','going','not_going');
--   events_calendar(id,...,cancelled_at); listing_offers(id,listing_id,bidder_user_id,amount_offered,
--     message,status,decided_at,...), listing_offers_accepted_ux частичный unique по listing_id WHERE status='accepted';
--   listings(id,business_id,...); businesses(id,owner_id,...);
--   ratings(id,period,subject_type,subject_id,total_points,breakdown,position,computed_at,...);
--   users(id,phone,display_name,avatar_url,role_set,status,...); blog_posts(id,...,status).
-- auth.uid()-эквивалент проекта — app.current_user_id() (0001).
BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) post_comments — комментарии к постам блога (отдельно от доменных comments 0003a).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.post_comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    uuid NOT NULL REFERENCES public.blog_posts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES public.users(id)       ON DELETE CASCADE,
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_seed    boolean     NOT NULL DEFAULT false,
  CONSTRAINT CK_post_comments_body CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000)
);
CREATE INDEX post_comments_post_idx ON public.post_comments(post_id, created_at DESC);
CREATE INDEX post_comments_user_idx ON public.post_comments(user_id);
COMMENT ON TABLE  public.post_comments      IS 'R1 ext-мок: комментарии к blog_posts (не путать с доменом comments 0003a).';
COMMENT ON COLUMN public.post_comments.body IS 'Текст комментария, 1..2000 символов после тримма.';

-- Триггер updated_at (образец 0013a; функция public.set_updated_at() создана в 0001).
DROP TRIGGER IF EXISTS trg_set_updated_at ON public.post_comments;
CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON public.post_comments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- RLS (стиль 0014b/0017). Чтение — только комментарии опубликованных постов: внутри политики
-- blog_posts читается напрямую (RLS цели применяется к вызывающему повторно, но published-строки
-- проходят и через pol_posts_select, так что дублирующая проверка безопасна).
ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY pol_postcomments_select ON public.post_comments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.blog_posts bp
                  WHERE bp.id = post_comments.post_id AND bp.status = 'published'));
-- Вставка — только своих комментариев (auth.uid() = app.current_user_id(), см. 0001).
CREATE POLICY pol_postcomments_insert ON public.post_comments FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only'));

GRANT SELECT ON public.post_comments TO authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) RPC. Все — SECURITY DEFINER + SET search_path = public, pg_temp (эталон 0013c).
-- ─────────────────────────────────────────────────────────────────────────────

-- E-KAL: ответ на приглашение события. Upsert по event_participants_pair_ux (event_id,user_id).
-- Отменённое событие (events_calendar.cancelled_at IS NOT NULL) — отказ EVENT_CANCELLED (§15.1).
CREATE OR REPLACE FUNCTION public.event_rsvp(p_event_id uuid, p_response varchar)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_e record; v_row jsonb; v_me uuid := app.current_user_id();
  BEGIN
    IF v_me IS NULL THEN PERFORM app.rls_deny('own_only'); END IF;
    IF p_response IS NULL OR p_response NOT IN ('going','not_going')
    THEN PERFORM app.fail('INVALID_RESPONSE'); END IF; -- 'invited' клиентом не выставляется (CK responded_at)
    SELECT * INTO v_e FROM public.events_calendar WHERE id = p_event_id FOR UPDATE; -- гонка отмены vs ответ
    IF NOT FOUND THEN PERFORM app.fail('EVENT_NOT_FOUND'); END IF;
    IF v_e.cancelled_at IS NOT NULL THEN PERFORM app.fail('EVENT_CANCELLED'); END IF;
    INSERT INTO public.event_participants (event_id, user_id, response, responded_at)
    VALUES (p_event_id, v_me, p_response, now())
    ON CONFLICT (event_id, user_id) DO UPDATE
      SET response     = EXCLUDED.response,
          responded_at = now()
    RETURNING to_jsonb(event_participants.*) INTO v_row;
    RETURN v_row;
  END $$;

-- E14-коммент: добавить комментарий к опубликованному посту; возвращает новую строку row_to_json.
CREATE OR REPLACE FUNCTION public.post_comment_add(p_post_id uuid, p_body text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_p record; v_row jsonb; v_me uuid := app.current_user_id(); v_body text := btrim(coalesce(p_body,''));
  BEGIN
    IF v_me IS NULL THEN PERFORM app.rls_deny('own_only'); END IF;
    IF v_body = '' THEN PERFORM app.fail('EMPTY_BODY'); END IF;               -- пустой/пробельный body
    IF char_length(v_body) > 2000 THEN PERFORM app.fail('BODY_TOO_LONG'); END IF;
    SELECT * INTO v_p FROM public.blog_posts WHERE id = p_post_id;
    IF NOT FOUND OR v_p.status <> 'published' THEN PERFORM app.fail('POST_NOT_FOUND'); END IF;
    INSERT INTO public.post_comments (post_id, user_id, body)
    VALUES (p_post_id, v_me, v_body)
    RETURNING to_jsonb(post_comments.*) INTO v_row;
    RETURN v_row;
  END $$;

-- E-LST-решение: владелец листинга принимает/отклоняет оферту. Цепочка владения — как pol_listings_write (0017):
-- listings.business_id → businesses.owner_id = app.current_user_id(). Один accepted на листинг (listing_offers_accepted_ux).
CREATE OR REPLACE FUNCTION public.listing_offer_decide(p_offer_id uuid, p_accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_o record; v_row jsonb; v_me uuid := app.current_user_id();
  BEGIN
    IF v_me IS NULL THEN PERFORM app.rls_deny('own_only'); END IF;
    SELECT * INTO v_o FROM public.listing_offers WHERE id = p_offer_id FOR UPDATE; -- гонка двух решений
    IF NOT FOUND THEN PERFORM app.fail('OFFER_NOT_FOUND'); END IF;
    IF v_o.status <> 'pending' THEN PERFORM app.fail('OFFER_NOT_PENDING'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.listings l
                    JOIN public.businesses b ON b.id = l.business_id
                   WHERE l.id = v_o.listing_id AND b.owner_id = v_me)
    THEN PERFORM app.rls_deny('wrong_role', NULL, 'use:listing_offer_decide'); END IF; -- решает только владелец листинга
    IF p_accept AND EXISTS (SELECT 1 FROM public.listing_offers o
                             WHERE o.listing_id = v_o.listing_id
                               AND o.status = 'accepted' AND o.id <> p_offer_id)
    THEN PERFORM app.fail('ONE_ACCEPTED'); END IF;                                    -- третий замок — accepted_ux
    UPDATE public.listing_offers
       SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
           decided_at = now()
     WHERE id = p_offer_id
    RETURNING to_jsonb(listing_offers.*) INTO v_row;
    RETURN v_row;
  END $$;

-- E-RATING: лидерборд сезона/месяца/недели, топ-50. subject_type='ten', subject_id → users.id
-- (polymorph без FK, целостность — пересчётчик ЦЛ-17). p_ten_id — срез «только этот тен».
CREATE OR REPLACE FUNCTION public.leaderboard_query(p_period text, p_ten_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
    IF p_period IS NULL OR p_period NOT IN ('week','month','season')
    THEN PERFORM app.fail('INVALID_PERIOD'); END IF;                            -- CK_ratings_period
    RETURN coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'rank',         r.position,
               'user_id',      r.subject_id,
               'display_name', u.display_name,
               'avatar_url',   u.avatar_url,
               'total_points', r.total_points,
               'breakdown',    r.breakdown,
               'computed_at',  r.computed_at)
             ORDER BY r.total_points DESC, r.position ASC, r.subject_id)
        FROM public.ratings r
        JOIN public.users    u ON u.id = r.subject_id
       WHERE r.period = p_period
         AND r.subject_type = 'ten'                                            -- CK_ratings_subject_type
         AND u.deleted_at IS NULL
         AND (p_ten_id IS NULL OR r.subject_id = p_ten_id)
       LIMIT 50), '[]'::jsonb);
  END $$;

GRANT EXECUTE ON FUNCTION public.event_rsvp(uuid,varchar), public.post_comment_add(uuid,text),
                          public.listing_offer_decide(uuid,boolean),
                          public.leaderboard_query(text,uuid) TO authenticated;

COMMIT;
