-- 0015 UP. Сид справочников (G8: детерминированные uuidv5-id, UPSERT по PK/уникальному коду, is_seed=true):
-- тарифы 3900/7900/14900, опции, квалификации 4 кода, конфигурация-один-ряд, пример челленджа с target_points.
BEGIN;

INSERT INTO public.subscription_plans (id, code, name, price_month, price_year, features, feature_keys, highlight, sort_order, active, is_seed)
VALUES
 (uuid_generate_v5(app.anomaly_ns(),'plan/start'),'start','Старт',3900,3900*12,
  '["Лента и блог сообщества","Каталог проектов и займов","Базовый профиль участника","Уведомления о новых листингах"]'::jsonb,
  ARRAY['premium_content'],false,10,true,true),
 (uuid_generate_v5(app.anomaly_ns(),'plan/growth'),'growth','Рост',7900,7900*10,
  '["Всё из «Старта»","Финансовые показатели проектов","Полные условия договоров","Приватный чат проектов","Аналитика рейтинга"]'::jsonb,
  ARRAY['premium_content','project_financials','contract_full_terms','project_documents_premium','rating_analytics','business_finance','profile_finance_blocks','search_advanced_filters','knowledge_premium_article','certificate_paid_download'],true,20,true,true),
 (uuid_generate_v5(app.anomaly_ns(),'plan/syndicate'),'syndicate','Синдикат',14900,14900*10,
  '["Всё из «Роста»","Участие в проектах без ограничений каталога","Создание займов и сделок","Статистика десяток","Приоритетная поддержка"]'::jsonb,
  ARRAY['premium_content','project_financials','project_private_chat','project_documents_premium','contract_full_terms','project_participate','contract_create','ten_private_stats','rating_analytics','certificate_paid_download','business_finance','profile_finance_blocks','search_advanced_filters','knowledge_premium_article'],false,30,true,true)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, price_month = EXCLUDED.price_month, price_year = EXCLUDED.price_year,
  features = EXCLUDED.features, feature_keys = EXCLUDED.feature_keys, highlight = EXCLUDED.highlight,
  sort_order = EXCLUDED.sort_order, active = true, is_seed = true;

INSERT INTO public.plan_options (id, code, name, price_month, feature_key, available_in, active, sort_order, is_seed)
VALUES
 (uuid_generate_v5(app.anomaly_ns(),'option/invest_radar'),'invest_radar','Инвестиционный радар',1900,'search_advanced_filters','{start,growth}',true,10,true),
 (uuid_generate_v5(app.anomaly_ns(),'option/boosted_profile'),'boosted_profile','Усиленный профиль',990,'profile_finance_blocks','{start,growth,syndicate}',true,20,true),
 (uuid_generate_v5(app.anomaly_ns(),'option/second_business'),'second_business','Второй бизнес',1490,'business_finance','{start,growth}',true,30,true),
 (uuid_generate_v5(app.anomaly_ns(),'option/early_challenges'),'early_challenges','Ранний доступ к челленджам',790,'rating_analytics','{start}',true,40,true)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, price_month = EXCLUDED.price_month,
  feature_key = EXCLUDED.feature_key, available_in = EXCLUDED.available_in, active = true, is_seed = true;

-- Четыре трека квалификации (DDL-6 канон). community_moderator финансовых функций не открывает (полномочия — role_set).
INSERT INTO public.qualifications (id, code, name, description, requires_qualification_id, alt_paid_plan, feature_keys, sort_order, is_seed)
VALUES
 (uuid_generate_v5(app.anomaly_ns(),'qualification/investor_basic'),'investor_basic','Инвестор: базовый',
  'Основы оценки проектов и рисков',NULL,'start',ARRAY['project_financials'],10,true),
 (uuid_generate_v5(app.anomaly_ns(),'qualification/investor_loans'),'investor_loans','Инвестор: займы',
  'Как читать договор займа и оценивать заёмщика',
  uuid_generate_v5(app.anomaly_ns(),'qualification/investor_basic'),'growth',ARRAY['contract_full_terms'],20,true),
 (uuid_generate_v5(app.anomaly_ns(),'qualification/project_author'),'project_author','Автор проекта',
  'Упаковка листинга, слоты, отчётность',NULL,'syndicate',ARRAY['project_participate','contract_create'],30,true),
 (uuid_generate_v5(app.anomaly_ns(),'qualification/community_moderator'),'community_moderator','Модератор сообщества',
  'Правила сообщества и модерация контента. Полномочие A02 живёт в profiles.role_set, НЕ в entitlement (зафиксировано для ТК)',
  NULL,NULL,ARRAY['premium_content'],40,true)
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
  requires_qualification_id = EXCLUDED.requires_qualification_id, alt_paid_plan = EXCLUDED.alt_paid_plan,
  feature_keys = EXCLUDED.feature_keys, sort_order = EXCLUDED.sort_order, is_seed = true;

-- Единственные строки конфига (G6/G8 seeded-id).
INSERT INTO public.app_settings (id, single_row_guard, demo_premium_mode, show_demo_panel, auto_moderate_listings,
                                 bot_replies_enabled, season_starts_at, demo_cron_enabled, is_seed)
VALUES (uuid_generate_v5(app.anomaly_ns(),'app_settings/main'), true, false, false, true, true,
        '2026-01-01T00:00:00+03', true, true)
ON CONFLICT (single_row_guard) DO NOTHING;

INSERT INTO public.community_profile (id, single_row_guard, name, tagline, is_seed)
VALUES (uuid_generate_v5(app.anomaly_ns(),'community_profile/main'), true, 'АномалиЯ',
        'Эксклюзивное пространство для участников', true)
ON CONFLICT (single_row_guard) DO NOTHING;

-- Пример активного челленджа: цель хранится в rules (соглашение @> {"target_points": N}, ТЗ-E49-L05).
INSERT INTO public.challenges (id, title, description, rules, starts_at, ends_at, scoring, prize, status, scope, is_seed)
VALUES (uuid_generate_v5(app.anomaly_ns(),'challenge/winter_sprint'), 'Зимний спринт',
        'Накопите 1000 баллов десятки за месяц: сделки, обучение, встречи.',
        '[{"text":"Деals, обучение, встречи"},{"target_points":1000}]'::jsonb,
        now() - interval '1 day', now() + interval '29 days',
        '{"deal":80,"course":40,"post":5,"meeting":20}'::jsonb,
        'Золото сезона S01', 'active', 'ten', true)
ON CONFLICT DO NOTHING;

COMMIT;
