-- 0010 UP. Приложение А (02a §17): перекрёстные FK доменов 1–6 → 7–13 и отложенные ALTER А.2.
-- Единый приём циклических FK (вердикт DDL-7): ADD CONSTRAINT ... NOT VALID + VALIDATE в конце миграции; DEFERRABLE не используется.
BEGIN;

-- А.1: прямые FK, ставятся после появления целевых таблиц.
ALTER TABLE public.blog_posts
  ADD CONSTRAINT FK_blog_posts_business FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL,
  ADD CONSTRAINT FK_blog_posts_project  FOREIGN KEY (project_id)  REFERENCES public.projects(id)  ON DELETE SET NULL;
ALTER TABLE public.chats
  ADD CONSTRAINT FK_chats_linked_project  FOREIGN KEY (linked_project_id)  REFERENCES public.projects(id)  ON DELETE CASCADE,
  ADD CONSTRAINT FK_chats_linked_contract FOREIGN KEY (linked_contract_id) REFERENCES public.contracts(id) ON DELETE CASCADE;
ALTER TABLE public.events_calendar
  ADD CONSTRAINT FK_events_calendar_project  FOREIGN KEY (project_id)  REFERENCES public.projects(id)  ON DELETE SET NULL,
  ADD CONSTRAINT FK_events_calendar_business FOREIGN KEY (business_id) REFERENCES public.businesses(id) ON DELETE SET NULL;

-- А.2 п.1: цикл бренд↔чат.
ALTER TABLE public.community_profile
  ADD CONSTRAINT FK_community_profile_support_chat FOREIGN KEY (support_chat_id) REFERENCES public.chats(id) ON DELETE SET NULL NOT VALID;

-- А.2 п.2: реестр фич должен жить до опций.
ALTER TABLE public.plan_options
  ADD CONSTRAINT FK_plan_options_feature FOREIGN KEY (feature_key) REFERENCES public.app_features(key) ON DELETE RESTRICT NOT VALID;

-- А.2 п.3: цикл businesses ↔ projects.
ALTER TABLE public.businesses
  ADD CONSTRAINT FK_businesses_project FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL NOT VALID;

-- А.2 п.4: цикл knowledge_articles ↔ qualification_requirements.
ALTER TABLE public.knowledge_articles
  ADD CONSTRAINT FK_knowledge_articles_qual_req FOREIGN KEY (qualification_requirement_id) REFERENCES public.qualification_requirements(id) ON DELETE SET NULL NOT VALID;

-- А.2 п.5: feature_keys entitlement ⊆ словарь app_features.key (FEATURE_KEY_UNKNOWN, §15.1).
CREATE OR REPLACE FUNCTION public.trg_entitlements_feature_keys_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF EXISTS (SELECT 1 FROM unnest(NEW.feature_keys) k
              WHERE NOT EXISTS (SELECT 1 FROM public.app_features f WHERE f.key = k))
  THEN PERFORM app.fail('FEATURE_KEY_UNKNOWN'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entitlements_feature_keys BEFORE INSERT OR UPDATE OF feature_keys ON public.entitlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_entitlements_feature_keys_fn();

-- А.2 п.6 / Д-4: существование цели полиморфной ссылки entitlements.ref_id (REF_TARGET_MISSING).
CREATE OR REPLACE FUNCTION public.trg_entitlements_ref_exists_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.kind = 'subscription_plan' AND NOT EXISTS (SELECT 1 FROM public.subscription_plans p WHERE p.id = NEW.ref_id)
    OR NEW.kind = 'plan_option'     AND NOT EXISTS (SELECT 1 FROM public.plan_options o WHERE o.id = NEW.ref_id)
    OR NEW.kind = 'qualification'   AND NOT EXISTS (SELECT 1 FROM public.qualifications q WHERE q.id = NEW.ref_id)
  THEN PERFORM app.fail('REF_TARGET_MISSING'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entitlements_ref_exists BEFORE INSERT OR UPDATE OF ref_id, kind ON public.entitlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_entitlements_ref_exists_fn();

-- VALIDATE всех NOT VALID-констрейнтов этой миграции (данные на момент миграции пусты — проходит всегда).
ALTER TABLE public.community_profile        VALIDATE CONSTRAINT FK_community_profile_support_chat;
ALTER TABLE public.plan_options             VALIDATE CONSTRAINT FK_plan_options_feature;
ALTER TABLE public.businesses               VALIDATE CONSTRAINT FK_businesses_project;
ALTER TABLE public.knowledge_articles       VALIDATE CONSTRAINT FK_knowledge_articles_qual_req;

-- А.1: полиморфная связь follows.target_id (user→users / project→projects) — существование цели триггером.
CREATE OR REPLACE FUNCTION public.trg_follows_target_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF (NEW.target_type = 'user'    AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.target_id))
     OR (NEW.target_type = 'project' AND NOT EXISTS (SELECT 1 FROM public.projects p WHERE p.id = NEW.target_id))
  THEN PERFORM app.fail('REF_TARGET_MISSING'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_follows_target BEFORE INSERT OR UPDATE ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.trg_follows_target_fn();

COMMIT;
