-- 0014c UP. RLS, часть 3: бизнесы, проекты, займы (матрица 04 §2.4). Гейтинг данных — политиками (G9):
-- finance-колонки и залоченные строки не отдаются клиенту вовсе; проверки критичны и на запись (Р-04).
BEGIN;

-- Хелпер предиката entitlement по вью v_user_access (G12/АРХ-07).
CREATE OR REPLACE FUNCTION app.has_feature(p_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM public.v_user_access v
                   WHERE v.user_id = app.current_user_id() AND v.features ? p_key) $$;
GRANT EXECUTE ON FUNCTION app.has_feature(text) TO authenticated;

-- Бизнесы: чужие читаются публично; пишет владелец; финансы скрыты колонковой политикой невозможно —
-- колонки policy нет, поэтому finance закрывается отдельной view v_business_finance (гейтинг business_finance).
CREATE POLICY pol_businesses_select ON public.businesses FOR SELECT TO authenticated USING (true);
CREATE POLICY pol_businesses_insert ON public.businesses FOR INSERT TO authenticated
  WITH CHECK (app.guard(owner_id = app.current_user_id(), 'own_only'));
CREATE POLICY pol_businesses_update ON public.businesses FOR UPDATE TO authenticated
  USING (owner_id = app.current_user_id() OR app.is_admin())
  WITH CHECK (app.guard(owner_id = app.current_user_id() OR app.is_admin(), 'own_only'));
CREATE POLICY pol_businesses_delete ON public.businesses FOR DELETE TO authenticated
  USING (owner_id = app.current_user_id() OR app.is_admin());

-- Проекты: витрина collecting/funded/running открыта всем аутентифицированным; черновики — автору/админу.
CREATE POLICY pol_projects_select ON public.projects FOR SELECT TO authenticated USING (
  status IN ('collecting','funded','running') OR author_id = app.current_user_id()
  OR app.is_admin() OR 'R4' = ANY (app.auth_role())
  OR EXISTS (SELECT 1 FROM public.project_participants pp
              WHERE pp.project_id = projects.id AND pp.user_id = app.current_user_id()));
CREATE POLICY pol_projects_insert ON public.projects FOR INSERT TO authenticated
  WITH CHECK (app.guard(author_id = app.current_user_id()
                        AND (SELECT kyc_status FROM public.profiles WHERE user_id = app.current_user_id()) = 'verified',
                        'kyc_required')); -- Р-04: KYC-гейт на запись финансовых сущностей
CREATE POLICY pol_projects_update ON public.projects FOR UPDATE TO authenticated
  USING (author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()))
  WITH CHECK (app.guard(author_id = app.current_user_id() OR app.is_admin() OR 'R4' = ANY (app.auth_role()),
                        'wrong_role'));
CREATE POLICY pol_metrics_select ON public.project_metrics FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_metrics.project_id
                  AND (p.status IN ('collecting','funded','running') OR p.author_id = app.current_user_id())));
CREATE POLICY pol_metrics_write ON public.project_metrics FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_metrics.project_id
                  AND (p.author_id = app.current_user_id() OR app.is_admin())))
  WITH CHECK (app.guard(EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_metrics.project_id
                  AND (p.author_id = app.current_user_id() OR app.is_admin())), 'own_only'));
CREATE POLICY pol_pevents_select ON public.project_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_events.project_id
                  AND (p.status IN ('collecting','funded','running') OR p.author_id = app.current_user_id()
                       OR app.is_admin())));
CREATE POLICY pol_pevents_insert ON public.project_events FOR INSERT TO authenticated
  WITH CHECK (app.guard(app.is_admin() OR EXISTS (SELECT 1 FROM public.projects p
                    WHERE p.id = project_events.project_id AND p.author_id = app.current_user_id()), 'own_only'));

-- Участие: пишет только свой ряд (заявку создаёт RPC project_apply), читает свои + автор проекта свои заявки.
CREATE POLICY pol_pp_select ON public.project_participants FOR SELECT TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_participants.project_id
                     AND p.author_id = app.current_user_id()));
CREATE POLICY pol_pp_insert ON public.project_participants FOR INSERT TO authenticated
  WITH CHECK (app.guard(user_id = app.current_user_id()
                        AND (SELECT kyc_status FROM public.profiles WHERE user_id = app.current_user_id()) = 'verified',
                        'kyc_required')); -- Р-04
CREATE POLICY pol_pp_update ON public.project_participants FOR UPDATE TO authenticated
  USING (user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_participants.project_id
                     AND p.author_id = app.current_user_id()))
  WITH CHECK (app.guard(user_id = app.current_user_id() OR app.is_admin()
         OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_participants.project_id
                     AND p.author_id = app.current_user_id()), 'own_only'));

-- Документы проекта: публичные видны, premium — только с entitlement; личные — адресату.
CREATE POLICY pol_pdocs_select ON public.project_documents FOR SELECT TO authenticated USING (
  (for_user_id IS NULL AND (NOT is_premium OR app.has_feature('project_documents_premium') OR app.is_admin()))
  OR for_user_id = app.current_user_id() OR app.is_admin());
CREATE POLICY pol_pdocs_write ON public.project_documents FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_documents.project_id
                  AND (p.author_id = app.current_user_id() OR app.is_admin())))
  WITH CHECK (app.guard(EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_documents.project_id
                  AND (p.author_id = app.current_user_id() OR app.is_admin())), 'own_only'));

COMMIT;
