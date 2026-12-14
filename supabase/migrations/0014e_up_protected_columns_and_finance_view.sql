-- 0014e UP. Защита служебных колонок (§15.1 «клиентский UPDATE служебных колонок → 42501», ЦЛ-09, G0, АРХ-23)
-- и view гейтинга финансовых блоков (матрица 04 §2.4: «финблок — отдельная view с проверкой entitlement»).
BEGIN;

CREATE OR REPLACE FUNCTION public.app_protect_columns_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ DECLARE t text := TG_TABLE_NAME;
  BEGIN
    -- Серверные пути: service_role (seed/edge, ТЗ-БЕЗ-06) и SECURITY DEFINER-RPC (app.server_write).
    IF coalesce(app.jwt_claim('role'), '') IN ('service_role','supabase_admin','postgres')
       OR coalesce(current_setting('app.server_write', true), '') = 'on'
    THEN RETURN NEW; END IF;
    IF NEW.is_seed IS DISTINCT FROM OLD.is_seed THEN PERFORM app.rls_deny('protected_column'); END IF; -- G0
    IF t = 'blog_posts' THEN
      IF NEW.likes_count IS DISTINCT FROM OLD.likes_count OR NEW.comments_count IS DISTINCT FROM OLD.comments_count
      THEN PERFORM app.rls_deny('protected_column'); END IF; -- форма x=x±1 принадлежит триггеру (ТРАНЗ-2)
      IF NEW.moderation_status IS DISTINCT FROM OLD.moderation_status
         AND NOT ('R4' = ANY (app.auth_role()) OR app.is_admin())
      THEN PERFORM app.rls_deny('wrong_role'); END IF; -- R-4 пишет moderation_status (A02)
    ELSIF t = 'comments' AND NEW.removed_reason IS DISTINCT FROM OLD.removed_reason
          AND NOT ('R4' = ANY (app.auth_role()) OR app.is_admin()) THEN PERFORM app.rls_deny('wrong_role');
    ELSIF t = 'users' AND NEW.role_set IS DISTINCT FROM OLD.role_set AND NOT app.is_admin()
    THEN PERFORM app.rls_deny('wrong_role'); -- роли выдаёт A01
    ELSIF t = 'profiles' AND (NEW.kyc_status IS DISTINCT FROM OLD.kyc_status
          OR NEW.verified_at IS DISTINCT FROM OLD.verified_at) THEN PERFORM app.rls_deny('protected_column');
    ELSIF t = 'projects' AND (NEW.raised_amount IS DISTINCT FROM OLD.raised_amount
          OR NEW.status IS DISTINCT FROM OLD.status)
          AND NOT app.is_admin() THEN PERFORM app.rls_deny('protected_column'); -- ЦЛ-09 + АРХ-23 (переходы — RPC/A03)
    ELSIF t = 'project_participants' AND (NEW.amount IS DISTINCT FROM OLD.amount
          OR NEW.status IS DISTINCT FROM OLD.status) AND NOT app.is_admin()
    THEN PERFORM app.rls_deny('protected_column'); -- статусы — RPC apply/confirm (АРХ-23)
    ELSIF t = 'contracts' AND (NEW.overpay IS DISTINCT FROM OLD.overpay
          OR NEW.total_due IS DISTINCT FROM OLD.total_due
          OR NEW.borrower_rating IS DISTINCT FROM OLD.borrower_rating
          OR NEW.lender_id IS DISTINCT FROM OLD.lender_id
          OR NEW.status IS DISTINCT FROM OLD.status) AND NOT app.is_admin()
    THEN PERFORM app.rls_deny('protected_column'); -- ЦЛ-09/ЦЛ-10: lender_id пишет contract_accept_offer
    ELSIF t = 'entitlements' AND (NEW.feature_keys IS DISTINCT FROM OLD.feature_keys
          OR NEW.granted_by IS DISTINCT FROM OLD.granted_by
          OR NEW.kind IS DISTINCT FROM OLD.kind
          OR NEW.ref_id IS DISTINCT FROM OLD.ref_id) THEN PERFORM app.rls_deny('protected_column'); -- §14.5
    ELSIF t IN ('tens','clans','ten_members','challenge_progress')
          AND (NEW.season_points IS DISTINCT FROM OLD.season_points
               OR NEW.personal_points IS DISTINCT FROM OLD.personal_points
               OR NEW.points IS DISTINCT FROM OLD.points
               OR NEW.metrics IS DISTINCT FROM OLD.metrics) AND NOT app.is_admin()
    THEN PERFORM app.fail('POINTS_DELTA_LIMIT'); -- ЦЛ-12: баллы — score_award/A04
    ELSIF t = 'test_attempts' AND (NEW.score_pct IS DISTINCT FROM OLD.score_pct
          OR NEW.passed IS DISTINCT FROM OLD.passed) THEN PERFORM app.rls_deny('protected_column'); -- ЦЛ-09
    ELSIF t = 'payments_demo' AND (NEW.amount IS DISTINCT FROM OLD.amount
          OR NEW.status IS DISTINCT FROM OLD.status) THEN PERFORM app.rls_deny('protected_column'); -- ЦЛ-09
    ELSIF t = 'certificates' AND (NEW.number IS DISTINCT FROM OLD.number
          OR NEW.is_paid IS DISTINCT FROM OLD.is_paid OR NEW.price IS DISTINCT FROM OLD.price)
    THEN PERFORM app.rls_deny('protected_column');
    ELSIF t = 'messages' AND (NEW.body IS DISTINCT FROM OLD.body OR NEW.kind IS DISTINCT FROM OLD.kind
          OR NEW.sender_id IS DISTINCT FROM OLD.sender_id OR NEW.chat_id IS DISTINCT FROM OLD.chat_id
          OR NEW.media_url IS DISTINCT FROM OLD.media_url OR NEW.client_ref IS DISTINCT FROM OLD.client_ref)
    THEN PERFORM app.rls_deny('protected_column'); -- сообщение неизменяемо, append только read_by
    END IF;
    RETURN NEW;
  END $$;

DO $$ DECLARE t text;
  BEGIN
    FOREACH t IN ARRAY ARRAY[
      'blog_posts','comments','users','profiles','projects','project_participants',
      'contracts','entitlements','tens','clans','ten_members','challenge_progress',
      'test_attempts','payments_demo','certificates','messages']
    LOOP
      EXECUTE format('DROP TRIGGER IF EXISTS trg_protect_columns ON public.%I', t);
      EXECUTE format('CREATE TRIGGER trg_protect_columns BEFORE UPDATE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.app_protect_columns_fn()', t);
    END LOOP;
  END $$;

-- Гейтинг финансовых колонок отдельной view (матрица 04 §2.4; ТЗ-E61-L02 — контент не отдаётся клиенту вовсе).
CREATE OR REPLACE VIEW public.v_business_finance AS
SELECT b.id, b.name, b.finance
  FROM public.businesses b
 WHERE (b.owner_id = app.current_user_id() OR app.has_feature('business_finance') OR app.is_admin());
GRANT SELECT ON public.v_business_finance TO authenticated;

-- Вопросы теста без правильных ответов: таблица под RLS «только админ», выдача — этой security-definer view
-- (владелец обходит RLS таблицы, колонка correct_index в проекцию не входит — утекать нечему, ТЗ-БЕЗ-05).
CREATE OR REPLACE VIEW public.v_test_questions AS
SELECT q.id, q.article_id, q.question, q.options, q.sort_order
  FROM public.test_questions q;
REVOKE ALL ON public.v_test_questions FROM anon;
GRANT SELECT ON public.v_test_questions TO authenticated;

COMMIT;
