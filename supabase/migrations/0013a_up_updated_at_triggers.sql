-- 0013a UP. G0: пакетная навеска триггера set_updated_at на все таблицы схемы + current_profile()
-- (тип public.profiles теперь существует).
BEGIN;

-- Текущий профиль участника (строка profiles или NULL).
CREATE OR REPLACE FUNCTION app.current_profile() RETURNS public.profiles
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT p.* FROM public.profiles p WHERE p.user_id = app.current_user_id() $$;
GRANT EXECUTE ON FUNCTION app.current_profile() TO authenticated, anon, service_role;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users','profiles','kyc_verification_steps','auth_login_events','community_profile',
    'subscription_plans','plan_options','app_features','entitlements','subscription_changes',
    'blog_posts','comments','likes','stories','follows','reports',
    'chats','chat_members','messages','bot_replies',
    'events_calendar','event_participants',
    'notifications','moderation_queue','moderation_log','app_settings','view_events',
    'businesses',
    'projects','project_metrics','project_events','project_participants','project_documents',
    'contracts','contract_offers','contract_events','contract_documents',
    'tens','clans','ten_members','ten_invites','ten_events','challenges','challenge_progress','ratings','awards',
    'knowledge_sections','knowledge_articles','article_progress','test_questions','test_attempts',
    'qualifications','qualification_requirements','qualification_progress','certificates',
    'payments_demo','audit_log'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON public.%I
                      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t);
  END LOOP;
END $$;

COMMIT;
