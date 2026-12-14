-- 0014a UP. RLS, часть 1 (матрица 04 §2.4; G9; АРХ-26). Deny-by-default: включён RLS на всех таблицах,
-- политики только перечисленные. SELECT — фильтрация (пустая выборка при отсутствии прав, §15.1);
-- INSERT/UPDATE/DELETE — WITH CHECK через guard() → 42501 + JSON-payload {code,reason,feature_key,action_hint}.
BEGIN;

-- Guard для WITH CHECK: истинно — пропускает, ложно — канонический отказ 42501+payload.
CREATE OR REPLACE FUNCTION app.guard(p_ok boolean, p_reason text,
                                     p_feature_key text DEFAULT NULL, p_action_hint text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql STABLE AS
$$ BEGIN
  IF coalesce(p_ok, false) THEN RETURN true; END IF;
  RETURN app.rls_deny(p_reason, p_feature_key, p_action_hint);
END $$;
GRANT EXECUTE ON FUNCTION app.guard(boolean,text,text,text) TO authenticated, anon, service_role;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','profiles','kyc_verification_steps','auth_login_events','community_profile',
    'subscription_plans','plan_options','app_features','entitlements','subscription_changes',
    'blog_posts','comments','likes','stories','follows','reports',
    'chats','chat_members','messages','bot_replies',
    'events_calendar','event_participants','notifications','moderation_queue','moderation_log',
    'app_settings','view_events','businesses','projects','project_metrics','project_events',
    'project_participants','project_documents','contracts','contract_offers','contract_events',
    'contract_documents','tens','clans','ten_members','ten_invites','ten_events','challenges',
    'challenge_progress','ratings','awards','knowledge_sections','knowledge_articles',
    'article_progress','test_questions','test_attempts','qualifications','qualification_requirements',
    'qualification_progress','certificates','payments_demo','audit_log']
  LOOP EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t); END LOOP;
END $$;
-- Защита вычисляемых колонок (ЦЛ-09/G0 счётчики) и статусных машин (§14, АРХ-23 «прямой UPDATE статусов
-- политиками запрещён») реализуется политиками UPDATE вида new.col IS NOT DISTINCT FROM old.col в 0015b/c/d;
-- service_role обходит RLS (bypassrls), guard-триггеры 0013b — второй контур для seed.

-- FORCE ROW LEVEL SECURITY намеренно НЕ включается: таблицы владеет миграционная роль, FORCE сломал бы
-- штатный seed/db-reset; клиенты (anon/authenticated) не являются владельцами и подчиняются RLS всегда,
-- service_role обходит RLS штатным bypassrls (ТЗ-БЕЗ-06: ключ только в seed/edge).

-- Идентичность: публичные поля читают все аутентифицированные; пишет только владелец (или админ).
CREATE POLICY pol_users_select ON public.users FOR SELECT TO authenticated
  USING (deleted_at IS NULL);
CREATE POLICY pol_users_write ON public.users FOR UPDATE TO authenticated
  USING (id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_profiles_select ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_profiles_write ON public.profiles FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_kyc_steps_rw ON public.kyc_verification_steps FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_auth_events_insert ON public.auth_login_events FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id IS NULL OR user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_community_read ON public.community_profile FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_community_write ON public.community_profile FOR UPDATE TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));

-- Гейтинг: справочники читаются всеми, пишутся только из админки (ТЗ-БЕЗ-05).
CREATE POLICY pol_plans_read ON public.subscription_plans FOR SELECT TO authenticated, anon
  USING (active OR app.is_admin());
CREATE POLICY pol_plans_admin ON public.subscription_plans FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_options_read ON public.plan_options FOR SELECT TO authenticated, anon
  USING (active OR app.is_admin());
CREATE POLICY pol_options_admin ON public.plan_options FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_features_read ON public.app_features FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_features_admin ON public.app_features FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_entitlements_select ON public.entitlements FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_entitlements_admin ON public.entitlements FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_subs_changes_select ON public.subscription_changes FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_subs_changes_insert ON public.subscription_changes FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));

COMMIT;
