-- 0014b UP. RLS, часть 2: контент, мессенджер, календарь, уведомления/модерация (матрица 04 §2.4).
-- Чтение только опубликованного+одобренного; removed выпадает из лент ≤5 с (ТЗ-A02-01).
-- Защита служебных колонок (счётчики, статусные машины, is_seed — §15.1 «клиентский UPDATE служебных колонок → 403»)
-- реализована BEFORE UPDATE триггером app.protect_columns (0014e): в WITH CHECK политики OLD недоступен.
BEGIN;

CREATE POLICY pol_posts_select ON public.blog_posts FOR SELECT TO authenticated USING (
  author_id = app.current_user_id() OR app.is_admin()
  OR (status = 'published' AND moderation_status IN ('approved_auto','approved_human')));
CREATE POLICY pol_posts_insert ON public.blog_posts FOR INSERT TO authenticated
  WITH CHECK (app.guard(author_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_posts_update ON public.blog_posts FOR UPDATE TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()))
  WITH CHECK (app.guard(author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()),
                        'wrong_role'));
CREATE POLICY pol_posts_delete ON public.blog_posts FOR DELETE TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin());

CREATE POLICY pol_comments_select ON public.comments FOR SELECT TO authenticated
  USING (status = 'active' OR author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()));
CREATE POLICY pol_comments_insert ON public.comments FOR INSERT TO authenticated
  WITH CHECK (app.guard(author_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_comments_update ON public.comments FOR UPDATE TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()))
  WITH CHECK (app.guard(author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()),
                        'wrong_role'));
CREATE POLICY pol_likes_select ON public.likes FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_likes_write ON public.likes FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_stories_select ON public.stories FOR SELECT TO authenticated
  USING (expires_at > now() OR author_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_stories_write ON public.stories FOR ALL TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(author_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_follows_select ON public.follows FOR SELECT TO authenticated
  USING (follower_id = app.current_user_id() OR app.is_admin() OR target_type = 'project'
         OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = follows.target_id));
CREATE POLICY pol_follows_write ON public.follows FOR ALL TO authenticated
  USING (follower_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(follower_id = app.current_user_id(), 'own_only'));
-- Жалобы: чтение — автор жалобы и модератор/админ (в матрице клиентам —, оставлено автору для E41-статуса).
CREATE POLICY pol_reports_select ON public.reports FOR SELECT TO authenticated
  USING (reporter_id = app.current_user_id() OR 'R4' = ANY (app.auth_role()) OR app.is_admin());
CREATE POLICY pol_reports_insert ON public.reports FOR INSERT TO authenticated
  WITH CHECK (app.guard(reporter_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_reports_update ON public.reports FOR UPDATE TO authenticated
  USING ('R4' = ANY (app.auth_role()) OR app.is_admin())
  WITH CHECK (app.guard('R4' = ANY (app.auth_role()) OR app.is_admin(), 'wrong_role'));

-- Мессенджер: доступ строго по составу chat_members.
CREATE OR REPLACE FUNCTION app.am_member(p_chat uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM public.chat_members m
                   WHERE m.chat_id = p_chat AND m.user_id = app.current_user_id()) $$;
GRANT EXECUTE ON FUNCTION app.am_member(uuid) TO authenticated;

CREATE POLICY pol_chats_select ON public.chats FOR SELECT TO authenticated
  USING (app.am_member(id) OR app.is_admin() OR 'R4' = ANY (app.auth_role()));
CREATE POLICY pol_chats_insert ON public.chats FOR INSERT TO authenticated
  WITH CHECK (app.guard(created_by = app.current_user_id() AND type <> 'contract', 'own_only',
                        NULL, 'use:get_or_create_contract_chat'));
CREATE POLICY pol_chats_update ON public.chats FOR UPDATE TO authenticated
  USING (app.am_member(id) OR app.is_admin())
  WITH CHECK (app.guard(app.am_member(id) OR app.is_admin(), 'not_participant'));
CREATE POLICY pol_chat_members_select ON public.chat_members FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.am_member(chat_id) OR app.is_admin());
CREATE POLICY pol_chat_members_write ON public.chat_members FOR ALL TO authenticated
  USING (app.am_member(chat_id) OR user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(app.am_member(chat_id) OR user_id = app.current_user_id() OR app.is_admin(),
                        'not_participant'));
CREATE POLICY pol_messages_select ON public.messages FOR SELECT TO authenticated
  USING (app.am_member(chat_id) OR app.is_admin() OR 'R4' = ANY (app.auth_role()));
CREATE POLICY pol_messages_insert ON public.messages FOR INSERT TO authenticated
  WITH CHECK (app.guard((sender_id = app.current_user_id() OR sender_id IS NULL) AND app.am_member(chat_id),
                        'not_participant'));
CREATE POLICY pol_messages_update ON public.messages FOR UPDATE TO authenticated
  USING (app.am_member(chat_id) OR app.is_admin())          -- append read_by; содержимое закрыто protect-триггером
  WITH CHECK (app.guard(app.am_member(chat_id) OR app.is_admin(), 'not_participant'));
CREATE POLICY pol_bot_replies_select ON public.bot_replies FOR SELECT TO authenticated USING (active);
CREATE POLICY pol_bot_replies_admin ON public.bot_replies FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));

-- Календарь.
CREATE POLICY pol_events_select ON public.events_calendar FOR SELECT TO authenticated USING (
  visibility = 'public' OR owner_id = app.current_user_id() OR app.is_admin()
  OR EXISTS (SELECT 1 FROM public.event_participants ep
              WHERE ep.event_id = events_calendar.id AND ep.user_id = app.current_user_id()));
CREATE POLICY pol_events_insert ON public.events_calendar FOR INSERT TO authenticated
  WITH CHECK (app.guard(owner_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_events_update ON public.events_calendar FOR UPDATE TO authenticated
  USING (owner_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(owner_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_event_part_select ON public.event_participants FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.events_calendar e
                     WHERE e.id = event_participants.event_id AND e.visibility = 'public'));
CREATE POLICY pol_event_part_write ON public.event_participants FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));

-- Уведомления строго свои; очередь модерации — R4/R5; журнал — только админ (ТЗ-БЕЗ-05).
CREATE POLICY pol_notifications_select ON public.notifications FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_notifications_write ON public.notifications FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_modq_select ON public.moderation_queue FOR SELECT TO authenticated
  USING ('R4' = ANY (app.auth_role()) OR app.is_admin());
CREATE POLICY pol_modq_write ON public.moderation_queue FOR ALL TO authenticated
  USING ('R4' = ANY (app.auth_role()) OR app.is_admin())
  WITH CHECK (app.guard('R4' = ANY (app.auth_role()) OR app.is_admin(), 'wrong_role'));
CREATE POLICY pol_modlog_select ON public.moderation_log FOR SELECT TO authenticated USING (app.is_admin());
CREATE POLICY pol_viewevents_insert ON public.view_events FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id IS NULL OR user_id = app.current_user_id(), 'own_only'));

COMMIT;
