-- 0011 UP. Вью гейтинга v_user_access (02a G12 «серверная вью v_user_access», 04 АРХ-07: единственный источник isPremium)
-- и сид словаря app_features — ровно 14 эталонных ключей 02d §3.2.C0.2 (перечень зафиксирован в карточке app_features.key 02a §2).
-- Порядок hasAccess ТЗ-LC-01: ШАГ1 blocked→пусто; ШАГ2 entitlement∪demo (membership_only демо НЕ открывает); KYC-гейт kyc_required-точек.
BEGIN;

CREATE OR REPLACE VIEW public.v_user_access AS
WITH u AS (
  SELECT usr.id AS user_id, usr.status, p.kyc_status
    FROM public.users usr
    LEFT JOIN public.profiles p ON p.user_id = usr.id
),
ent AS (
  SELECT e.user_id, fk.key
    FROM public.entitlements e
    CROSS JOIN LATERAL unnest(e.feature_keys) AS fk(key)
   WHERE e.status = 'active'
     AND (e.expires_at IS NULL OR e.expires_at > now())
),
base AS (
  SELECT u.user_id, f.key, f.kyc_required, f.membership_only,
         (u.status = 'active')                                              AS allowed_by_state, -- ШАГ1
         (e.key IS NOT NULL)                                                AS granted,           -- ШАГ3
         (s.demo_premium_mode AND NOT f.membership_only)                    AS demo_ok            -- ТЗ-LC-02
    FROM u
    CROSS JOIN public.app_features f
    LEFT JOIN ent e ON e.user_id = u.user_id AND e.key = f.key
    CROSS JOIN LATERAL (SELECT coalesce(
        (SELECT s0.demo_premium_mode FROM public.app_settings s0 LIMIT 1), false)) s
   WHERE f.active
)
SELECT b.user_id,
       bool_or(b.allowed_by_state AND (b.granted OR b.demo_ok))               AS is_premium,
       coalesce(jsonb_agg(b.key ORDER BY b.key) FILTER (
         WHERE b.allowed_by_state AND (b.granted OR b.demo_ok)
           AND (NOT b.kyc_required OR b.kyc_status = 'verified')),             -- ШАГ2 KYC
         '[]'::jsonb)                                                          AS features
  FROM base b
 -- Каждый клиент видит только свою строку доступа (view читается под правами владельца — фильтр обязателен).
 WHERE b.user_id = app.current_user_id() OR app.is_admin()
 GROUP BY b.user_id;

COMMENT ON VIEW public.v_user_access IS
  'Единая точка истины isPremium/features (G12, АРХ-07). Клиентский флаг запрещён.';

-- Сид словаря 14 ключей (детерминированные seeded-id uuidv5, G8; повторный засев идемпотентен UPSERT по key).
INSERT INTO public.app_features (id, key, title, benefit_text, lock_variant, target_screen, alt_target_screen,
                                 kyc_required, membership_only, screen_hint, active, is_seed)
SELECT uuid_generate_v5(app.anomaly_ns(), 'app_features/' || v.key),
       v.key, v.title, 'Только для подписчиков', v.lock_variant, v.target_screen,
       CASE WHEN v.kyc THEN 'E72' ELSE NULL END, v.kyc, v.member, v.hint, true, true
  FROM (VALUES
    ('premium_content','Премиум-контент','lock-blur-feed','E71',false,false,'E10'),
    ('project_financials','Финансовые показатели проекта','lock-card','E71',false,false,'E43'),
    ('project_private_chat','Приватный чат проекта','lock-banner','E71',false,true,'E43'),
    ('project_documents_premium','Документы проекта','lock-inline','E71',false,false,'E43'),
    ('contract_full_terms','Полные условия договора','lock-inline','E71',false,false,'E47'),
    ('project_participate','Участие в проекте','lock-inline','E71',true,false,'E44'),
    ('contract_create','Создание займа','lock-inline','E71',true,false,'E48'),
    ('ten_private_stats','Статистика десятки','lock-card','E71',false,true,'E49'),
    ('rating_analytics','Аналитика рейтинга','lock-card','E71',false,false,'E50'),
    ('certificate_paid_download','Платный сертификат','lock-inline','E71',false,false,'E55'),
    ('business_finance','Финансы бизнеса','lock-card','E71',false,false,'E61'),
    ('profile_finance_blocks','Финансовые блоки профиля','lock-inline','E71',false,false,'E70'),
    ('search_advanced_filters','Расширенные фильтры поиска','lock-inline','E71',false,false,'E12'),
    ('knowledge_premium_article','Премиум-материалы знаний','lock-blur-feed','E71',false,false,'E53')
  ) AS v(key,title,lock_variant,target_screen,kyc,member,hint)
ON CONFLICT (key) DO UPDATE
   SET title = EXCLUDED.title, lock_variant = EXCLUDED.lock_variant,
       target_screen = EXCLUDED.target_screen, alt_target_screen = EXCLUDED.alt_target_screen,
       kyc_required = EXCLUDED.kyc_required, membership_only = EXCLUDED.membership_only,
       screen_hint = EXCLUDED.screen_hint, active = true, is_seed = true;

COMMIT;
