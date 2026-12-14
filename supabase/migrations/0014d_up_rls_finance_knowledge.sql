-- 0014d UP. RLS, часть 4: займы, десятки/челленджи/рейтинги, знания, монетизация-demo, служебное
-- + BEFORE UPDATE триггер app.protect_columns (§15.1 «клиентский UPDATE служебных колонок → 403», ЦЛ-09/G0/§14 АРХ-23).
BEGIN;

CREATE POLICY pol_contracts_select ON public.contracts FOR SELECT TO authenticated USING (
  (status = 'proposed' AND is_public) OR borrower_id = app.current_user_id() OR lender_id = app.current_user_id()
  OR guarantor_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role())
  OR EXISTS (SELECT 1 FROM public.contract_offers o WHERE o.contract_id = contracts.id AND o.lender_id = app.current_user_id()));
CREATE POLICY pol_contracts_insert ON public.contracts FOR INSERT TO authenticated
  WITH CHECK (app.guard(borrower_id = app.current_user_id()
                        AND (SELECT kyc_status FROM public.profiles WHERE user_id = app.current_user_id()) = 'verified',
                        'kyc_required')); -- Р-04 + точка contract_create гейтится на экране и в RPC
CREATE POLICY pol_contracts_update ON public.contracts FOR UPDATE TO authenticated
  USING (borrower_id = app.current_user_id() OR lender_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(borrower_id = app.current_user_id() OR lender_id = app.current_user_id() OR app.is_admin(),
                        'not_participant')); -- статусные колонки дополнительно закрыты protect_columns
CREATE POLICY pol_offers_select ON public.contract_offers FOR SELECT TO authenticated
  USING (lender_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_offers.contract_id
                     AND c.borrower_id = app.current_user_id()));
CREATE POLICY pol_offers_insert ON public.contract_offers FOR INSERT TO authenticated
  WITH CHECK (app.guard(lender_id = app.current_user_id()
                        AND (SELECT kyc_status FROM public.profiles WHERE user_id = app.current_user_id()) = 'verified',
                        'kyc_required'));
CREATE POLICY pol_offers_update ON public.contract_offers FOR UPDATE TO authenticated
  USING (lender_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_offers.contract_id
                     AND c.borrower_id = app.current_user_id())) -- отзыв своего / выбор победителя ведёт RPC
  WITH CHECK (app.guard(lender_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_cevents_select ON public.contract_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_events.contract_id
                  AND (c.borrower_id = app.current_user_id() OR c.lender_id = app.current_user_id() OR app.is_admin())));
CREATE POLICY pol_cdocs_select ON public.contract_documents FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.contracts c WHERE c.id = contract_documents.contract_id
                  AND (c.borrower_id = app.current_user_id() OR c.lender_id = app.current_user_id()
                       OR (c.status = 'proposed' AND c.is_public) OR app.is_admin())));

-- Десятки: рейтинговая витрина открыта; приватная статистика — entitlement ten_private_stats (membership-точка);
-- состав/баллы пишет A04 (админ) и серверные функции.
CREATE POLICY pol_tens_select ON public.tens FOR SELECT TO authenticated
  USING ((NOT is_private_stats) OR app.has_feature('ten_private_stats') OR app.is_admin()
         OR captain_user_id = app.current_user_id()
         OR EXISTS (SELECT 1 FROM public.ten_members m WHERE m.ten_id = tens.id
                     AND m.user_id = app.current_user_id() AND m.left_at IS NULL));
CREATE POLICY pol_tens_write ON public.tens FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_clans_select ON public.clans FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_clans_write ON public.clans FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_ten_members_select ON public.ten_members FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.ten_members m2 WHERE m2.ten_id = ten_members.ten_id
                     AND m2.user_id = app.current_user_id() AND m2.left_at IS NULL));
CREATE POLICY pol_ten_members_write ON public.ten_members FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_invites_select ON public.ten_invites FOR SELECT TO authenticated
  USING (to_user_id = app.current_user_id() OR from_user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_invites_insert ON public.ten_invites FOR INSERT TO authenticated
  WITH CHECK (app.guard(from_user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_invites_update ON public.ten_invites FOR UPDATE TO authenticated
  USING (to_user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(to_user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_ten_events_select ON public.ten_events FOR SELECT TO authenticated
  USING (app.is_admin() OR user_id = app.current_user_id()
         OR EXISTS (SELECT 1 FROM public.ten_members m WHERE m.ten_id = ten_events.ten_id
                     AND m.user_id = app.current_user_id() AND m.left_at IS NULL));
CREATE POLICY pol_challenges_select ON public.challenges FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_challenges_write ON public.challenges FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_cprog_select ON public.challenge_progress FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_ratings_select ON public.ratings FOR SELECT TO authenticated
  USING (app.has_feature('rating_analytics') OR app.is_admin()
         OR position <= 10); -- топ-лист E50 виден всем, аналитика breakdown — под замком
CREATE POLICY pol_awards_select ON public.awards FOR SELECT TO authenticated USING (true);

-- Знания: каталог открыт; premium-материал — только с entitlement (lock-blur превью отдаёт клиент отдельный read-only view);
-- correct_index скрыт от всех клиентов (ТЗ-БЕЗ-05): SELECT-политика не отдаёт строку без права на тест.
CREATE POLICY pol_ksections_select ON public.knowledge_sections FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_karticles_select ON public.knowledge_articles FOR SELECT TO authenticated USING (
  NOT is_premium OR app.has_feature('knowledge_premium_article') OR app.is_admin()
  OR EXISTS (SELECT 1 FROM public.article_progress ap
              WHERE ap.article_id = knowledge_articles.id AND ap.user_id = app.current_user_id()));
CREATE POLICY pol_karticles_write ON public.knowledge_articles FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_aprog_rw ON public.article_progress FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only'));
-- correct_index скрыт от клиентов полностью (ТЗ-БЕЗ-05): строка с колонкой не отдаётся; выдача теста —
-- через v_test_questions (security_invoker, без correct_index), сама таблица — только админ/service-role.
CREATE POLICY pol_tq_select ON public.test_questions FOR SELECT TO authenticated USING (app.is_admin());
-- Вопросы теста до сдачи недоступны клиенту вовсе (correct_index утёк бы вместе со строкой);
-- выдача теста идёт edge-функцией service-role, это осознанная форма сокрытия (ТЗ-БЕЗ-05).
CREATE POLICY pol_ta_select ON public.test_attempts FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_ta_insert ON public.test_attempts FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only')); -- score/passed закрывает protect_columns
CREATE POLICY pol_quals_select ON public.qualifications FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_qualreq_select ON public.qualification_requirements FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY pol_qual_write ON public.qualifications FOR ALL TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));
CREATE POLICY pol_qprog_rw ON public.qualification_progress FOR ALL TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_certs_select ON public.certificates FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_certs_insert ON public.certificates FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin(), 'own_only'));

-- Монетизация-demo: клиент читает свою историю, пишет через сервисный путь (имитацию проводит edge-функция);
-- прямое чтение чужих платежей запрещено (ТЗ-БЕЗ-05).
CREATE POLICY pol_paydemo_select ON public.payments_demo FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_paydemo_insert ON public.payments_demo FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id(), 'own_only'));
-- Служебный журнал: клиентам закрыт полностью (service-role пишет напрямую, обходя RLS).
CREATE POLICY pol_audit_select ON public.audit_log FOR SELECT TO authenticated USING (app.is_admin());

-- Единственная строка конфига: чтение всем аутентифицированным (realtime-подписка клиентов),
-- запись — только админ (A07/E76 через сервисный путь); смена демо-флагов пишется в audit_log сервером.
CREATE POLICY pol_app_settings_select ON public.app_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_app_settings_update ON public.app_settings FOR UPDATE TO authenticated
  USING (app.is_admin()) WITH CHECK (app.guard(app.is_admin(), 'wrong_role'));

COMMIT;
