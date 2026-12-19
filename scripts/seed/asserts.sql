-- asserts.sql — пост-seed ассерт-сьют D3 (Р-D3-2): ~20 проверок целостности синтетики.
-- Каждая проверка возвращает строку (name, ok|fail, detail). Обёртка в DO-блоке: при любом fail —
-- RAISE EXCEPTION, то есть пайплайн засева ПАДАЕТ, а не предупреждает (Д3-N04 / Р-D3-2 приём).
-- Запуск после seed.sql: psql "$DATABASE_URL" -f asserts.sql
BEGIN;
CREATE TEMP TABLE _assert_results(name text, passed boolean, detail text) ON COMMIT DROP;

-- A01 счётчики постов = фактический COUNT(likes)
INSERT INTO _assert_results SELECT 'A01_post_likes_count_eq_actual',
  NOT EXISTS (SELECT 1 FROM blog_posts p WHERE p.is_seed AND p.likes_count <>
    (SELECT count(*) FROM likes l WHERE l.post_id=p.id)), 'likes_count рассинхрон с likes';

-- A02 счётчики постов = фактический COUNT(comments active)
INSERT INTO _assert_results SELECT 'A02_post_comments_count_eq_actual',
  NOT EXISTS (SELECT 1 FROM blog_posts p WHERE p.is_seed AND p.comments_count <>
    (SELECT count(*) FROM comments c WHERE c.post_id=p.id AND c.status='active')), 'comments_count рассинхрон';

-- A03 норматив likes §3.5.1: ≥1200 на полном пресете
INSERT INTO _assert_results SELECT 'A03_likes_norm_1200', count(*)>=1200, 'likes='||count(*) FROM likes WHERE is_seed;

-- A04 рейтинг десятки (season) = Σ ten_events.points_delta (R-1, единственный источник правды)
INSERT INTO _assert_results SELECT 'A04_ratings_season_eq_ten_events',
  NOT EXISTS (SELECT 1 FROM ratings r JOIN tens t ON t.id=r.subject_id
    WHERE r.period='season' AND r.subject_type='ten' AND t.is_seed
      AND r.total_points <> COALESCE((SELECT sum(e.points_delta) FROM ten_events e WHERE e.ten_id=t.id),0)),
  'ratings.season ≠ Σ ten_events';

-- A05 tens.season_points = Σ ten_events (согласование двух носителей балла)
INSERT INTO _assert_results SELECT 'A05_tens_season_points_eq_events',
  NOT EXISTS (SELECT 1 FROM tens t WHERE t.is_seed AND t.season_points <>
    COALESCE((SELECT sum(e.points_delta) FROM ten_events e WHERE e.ten_id=t.id),0)), 'season_points рассинхрон';

-- A06 ratings.season.total_points = tens.season_points (R-4 из ТК)
INSERT INTO _assert_results SELECT 'A06_cross_R4',
  NOT EXISTS (SELECT 1 FROM ratings r JOIN tens t ON t.id=r.subject_id
    WHERE r.period='season' AND t.is_seed AND r.total_points<>t.season_points), 'R4 сходимость';

-- A07 personal_points участника = Σ его событий в десятке (пересчёт запрещён — только вывод)
INSERT INTO _assert_results SELECT 'A07_personal_points_eq_events',
  NOT EXISTS (SELECT 1 FROM ten_members m WHERE m.is_seed AND m.personal_points <>
    COALESCE((SELECT sum(e.points_delta) FROM ten_events e
      WHERE e.ten_id=m.ten_id AND e.user_id=m.user_id),0)), 'personal_points рассинхрон';

-- A08 ≤10 активных членов в десятке (ЦЛ-01 правило «до 10»)
INSERT INTO _assert_results SELECT 'A08_active_members_le_10',
  NOT EXISTS (SELECT 1 FROM ten_members WHERE left_at IS NULL AND is_seed
    GROUP BY ten_id HAVING count(*)>10), '>10 активных';

-- A09 витринные составы: есть ровно 10/10 и ровно 7/10 (§3.5.1)
INSERT INTO _assert_results SELECT 'A09_showcase_10_and_7',
  (SELECT bool_or(c=10) FROM (SELECT count(*) c FROM ten_members WHERE left_at IS NULL AND is_seed GROUP BY ten_id) x)
  AND (SELECT bool_or(c=7) FROM (SELECT count(*) c FROM ten_members WHERE left_at IS NULL AND is_seed GROUP BY ten_id) y),
  'нет витринных 10/10 и 7/10';

-- A10 у каждого проекта автор состоит в participants с role=author (ФТ-65/66)
INSERT INTO _assert_results SELECT 'A10_project_author_in_participants',
  NOT EXISTS (SELECT 1 FROM projects pr WHERE pr.is_seed AND NOT EXISTS (
    SELECT 1 FROM project_participants pp WHERE pp.project_id=pr.id AND pp.role='author' AND pp.user_id=pr.author_id)),
  'author отсутствует в participants';

-- A11 даты постов в окне свежести: ≥80% опубликованы за последние 14 суток (ТЗ-SYN-04/A07-L05)
INSERT INTO _assert_results SELECT 'A11_posts_freshness_window',
  (SELECT count(*) FROM blog_posts WHERE is_seed AND status='published' AND published_at > now()-interval '14 days')::numeric
   / greatest((SELECT count(*) FROM blog_posts WHERE is_seed AND status='published'),1) >= 0.8,
  'менее 80% постов свежее 14 дней';

-- A12 живых историй ≥8 и все неистёкшие (stories.expires_at > now())
INSERT INTO _assert_results SELECT 'A12_live_stories_ge_8',
  (SELECT count(*) FROM stories WHERE is_seed AND expires_at > now()) >= 8, 'живых stories <8';

-- A13 займы в CHECK-диапазонах витрины: сумма 50–500 тыс, ставка 15–25% (§3.5.3)
INSERT INTO _assert_results SELECT 'A13_loans_ranges',
  NOT EXISTS (SELECT 1 FROM contracts WHERE is_seed AND
    (amount NOT BETWEEN 50000 AND 500000 OR rate_pct NOT BETWEEN 15 AND 25)), 'займ вне витринного диапазона';

-- A14 overpay/total_due консистентны серверной формуле round(amount*rate/100*days/365) ±1₽ округления
INSERT INTO _assert_results SELECT 'A14_overpay_formula',
  NOT EXISTS (SELECT 1 FROM contracts WHERE is_seed AND
    abs(overpay - round(amount*rate_pct/100*term_days/365)) > 1), 'overpay ≠ формуле ЦЛ-09';

-- A15 позиции рейтинга: плотная ранжировка без дыр и детерминированный порядок total DESC→subject_id (D3-N11)
INSERT INTO _assert_results SELECT 'A15_rating_dense_positions',
  NOT EXISTS (SELECT 1 FROM (SELECT period, position,
      lag(position) OVER (PARTITION BY period ORDER BY total_points DESC, subject_id) prev
    FROM ratings r WHERE r.subject_type='ten' AND is_seed) q
    WHERE prev IS NOT NULL AND position NOT IN (prev, prev+1)), 'позиции не плотные';

-- A16 у участников лайков нет дублей пары (UNIQUE должен, проверяем данные засевом)
INSERT INTO _assert_results SELECT 'A16_no_duplicate_likes',
  NOT EXISTS (SELECT post_id,user_id FROM likes WHERE is_seed GROUP BY 1,2 HAVING count(*)>1), 'дубли лайков';

-- A17 комментарии датированы позже поста (правдоподобие ТЗ-SYN-04)
INSERT INTO _assert_results SELECT 'A17_comments_after_post',
  NOT EXISTS (SELECT 1 FROM comments c JOIN blog_posts p ON p.id=c.post_id
    WHERE c.is_seed AND p.is_seed AND c.created_at < p.published_at), 'комментарий раньше поста';

-- A18 живой диалог: у большинства seeded-чатов последний запрос к ленте ≤6 ч (ТЗ-A07-L05)
INSERT INTO _assert_results SELECT 'A18_chats_recent_activity',
  (SELECT count(*) FROM chats ch WHERE ch.is_seed AND ch.last_message_at > now()-interval '6 hours') >= 20,
  'мало чатов с активностью ≤6ч';

-- A19 будущие события календаря в окне 14 дней (5–8 шт.)
INSERT INTO _assert_results SELECT 'A19_upcoming_events_5_plus',
  (SELECT count(*) FROM events_calendar WHERE is_seed AND cancelled_at IS NULL
     AND starts_at BETWEEN now() AND now()+interval '14 days') >= 5, 'предстоящих событий <5';

-- A20 инвестор-демо: личный прогресс активного челленджа ≈70% цели (D3-N14 «вау»-кадр)
INSERT INTO _assert_results SELECT 'A20_demo_investor_challenge_70pct',
  EXISTS (SELECT 1 FROM challenge_progress cp JOIN challenges ch ON ch.id=cp.challenge_id
    JOIN users u ON u.id=cp.user_id AND u.phone='+790000000001'
    WHERE cp.is_seed AND ch.status='active'
      AND cp.points::numeric / nullif((ch.rules->0->>'target_points')::numeric,0) BETWEEN 0.6 AND 0.8),
  'нет прогресса инвестора ~70%';

-- A21 подписки демо-автора: хотя бы один draft-займ у автора (UC-08 вход в E48)
INSERT INTO _assert_results SELECT 'A21_author_has_draft_loan',
  EXISTS (SELECT 1 FROM contracts c JOIN users u ON u.id=c.borrower_id
    WHERE c.is_seed AND c.status='draft' AND u.phone='+790000000002'), 'у автора нет draft-займа';

-- A22 сертификаты: номер по формату и ≥2 у демо-пользователей (КП-04)
INSERT INTO _assert_results SELECT 'A22_certificates_format_demo',
  NOT EXISTS (SELECT 1 FROM certificates WHERE is_seed AND number !~ '^AN-CERT-[0-9]{6}$')
  AND (SELECT count(*) FROM certificates ct JOIN users u ON u.id=ct.user_id
       WHERE ct.is_seed AND u.phone IN ('+790000000001','+790000000002','+790000000003','+790000000004')) >= 2, 'сертификаты/демо-норма';

-- ══ hotfix-2: межтабличные FK и инварианты, которые раньше НЕ проверялись (A23…A28) ══

-- A23 замкнутость FK чатов: chat_members/messages ссылаются на существующие chats,
-- отправитель состоит в чате, у каждого seeded-чата есть участники (дефект D3-FIX-1:
-- 31/31 висячих chat_id проходили старый набор проверок).
INSERT INTO _assert_results SELECT 'A23_chat_fk_closure',
  NOT EXISTS (SELECT 1 FROM chat_members m LEFT JOIN chats c ON c.id=m.chat_id
              WHERE m.is_seed AND c.id IS NULL)
  AND NOT EXISTS (SELECT 1 FROM messages msg LEFT JOIN chats c ON c.id=msg.chat_id
              WHERE msg.is_seed AND c.id IS NULL)
  AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.is_seed AND msg.sender_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM chat_members cm
                              WHERE cm.chat_id=msg.chat_id AND cm.user_id=msg.sender_id))
  AND NOT EXISTS (SELECT 1 FROM chats ch WHERE ch.is_seed
              AND NOT EXISTS (SELECT 1 FROM chat_members cm WHERE cm.chat_id=ch.id)),
  'chat FK замкнутость нарушена';

-- A24 raised_amount проекта == Σ сумм учтённых участников (signed/approved/topped_up).
INSERT INTO _assert_results SELECT 'A24_raised_eq_sum_participants',
  NOT EXISTS (SELECT 1 FROM projects p WHERE p.is_seed AND p.raised_amount <> COALESCE(
    (SELECT sum(pp.amount) FROM project_participants pp
      WHERE pp.project_id=p.id AND pp.status IN ('signed','approved','topped_up')),0)),
  'raised_amount ≠ Σ участников';

-- A25 учтённых инвесторов не больше slots_total (автор слот не занимает).
INSERT INTO _assert_results SELECT 'A25_active_members_le_slots',
  NOT EXISTS (SELECT 1 FROM projects p JOIN (
      SELECT project_id, count(*) c FROM project_participants
       WHERE status IN ('signed','approved','topped_up') AND role <> 'author'
       GROUP BY project_id) x ON x.project_id=p.id
    WHERE p.is_seed AND x.c > p.slots_total), 'перебор слотов участия';

-- A26 позиция рейтинга уникальна внутри периода (дубль ломает витрину топ-N).
INSERT INTO _assert_results SELECT 'A26_position_unique_per_period',
  NOT EXISTS (SELECT 1 FROM (SELECT period, position FROM ratings
      WHERE subject_type='ten' AND is_seed GROUP BY period, position HAVING count(*)>1) d),
  'дубли позиций рейтинга';

-- A27 guarantor_id — uuid существующего пользователя либо NULL (раньше: сериализованный JSON).
INSERT INTO _assert_results SELECT 'A27_guarantor_uuid_or_null',
  NOT EXISTS (SELECT 1 FROM contracts c WHERE c.is_seed AND c.guarantor_id IS NOT NULL
     AND (c.guarantor_id::text !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id=c.guarantor_id))),
  'guarantor_id не uuid|NULL';

-- A28 покрытие всех канонических таблиц схемы хотя бы одной seeded-строкой.
DO $$
DECLARE t text; n bigint; missing text := '';
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'app_features','subscription_plans','plan_options','community_profile','app_settings',
    'users','profiles','businesses','projects','project_participants','project_metrics',
    'project_documents','blog_posts','comments','likes','stories','follows','contracts',
    'contract_offers','contract_events','tens','ten_members','ten_events','ratings','challenges',
    'challenge_progress','awards','ten_invites','knowledge_sections','knowledge_articles',
    'test_questions','qualifications','qualification_requirements','article_progress',
    'test_attempts','certificates','chats','chat_members','messages','entitlements',
    'payments_demo','view_events','events_calendar','event_participants','notifications',
    'moderation_queue','reports','bot_replies']
  LOOP
    IF to_regclass(t) IS NULL THEN missing := missing || t || '(нет таблицы) '; CONTINUE; END IF;
    EXECUTE format('SELECT count(*) FROM %I WHERE is_seed', t) INTO n;
    IF n = 0 THEN missing := missing || t || ' '; END IF;
  END LOOP;
  INSERT INTO _assert_results VALUES ('A28_schema_table_coverage', missing = '',
    coalesce(nullif(trim(missing),''),'все 48 таблиц покрыты'));
END $$;

-- B31 требования квалификаций ссылаются на существующие квалификации (PK уникальны —
-- сам факт загрузки докажет уникальность id, здесь ловим висячие FK).
INSERT INTO _assert_results SELECT 'B31_qualification_req_fk',
  NOT EXISTS (SELECT 1 FROM qualification_requirements qr
    WHERE qr.is_seed AND NOT EXISTS (SELECT 1 FROM qualifications q WHERE q.id=qr.qualification_id)),
  'висячие qualification_requirements.qualification_id';

-- B33 машина состояний договоров замкнута: последнее событие ведёт в текущий status.
INSERT INTO _assert_results SELECT 'B33_contract_state_machine_closed',
  NOT EXISTS (SELECT 1 FROM contracts c WHERE c.is_seed AND c.status <> 'draft'
    AND c.id IN (SELECT contract_id FROM contract_events WHERE is_seed)
    AND (SELECT e.to_status FROM contract_events e WHERE e.contract_id=c.id
         ORDER BY e.event_date DESC, e.created_at DESC LIMIT 1) IS DISTINCT FROM c.status),
  'разрыв машины состояний договора';

-- B34 entitlements осмысленны: ни один active не истекает раньше чем через 30 дней,
-- и хотя бы один истёкший существует (гейтинг-демо «подписка закончилась»).
INSERT INTO _assert_results SELECT 'B34_entitlement_dates_meaningful',
  NOT EXISTS (SELECT 1 FROM entitlements WHERE is_seed AND status='active'
              AND expires_at < now() + interval '30 days')
  AND EXISTS (SELECT 1 FROM entitlements WHERE is_seed AND status='expired'),
  'истекающие/истекшие entitlements вне регламента';

-- B37 аккаунты-представители всех ролей Р-1…Р-6 (RLS-ТК требует вход под каждым рангом).
INSERT INTO _assert_results SELECT 'B37_roles_R1_R6_present',
  (SELECT bool_or('R1'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R2'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R3'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R4'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R5'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R6'=ANY(role_set)) FROM users WHERE is_seed),
  'нет представителей части ролей';

-- ИТОГ: падение при любом fail (не предупреждение)
DO $$
DECLARE bad text; cnt int;
BEGIN
  SELECT count(*) INTO cnt FROM _assert_results WHERE NOT passed;
  IF cnt > 0 THEN
    SELECT string_agg(name||': '||detail, E'\n  ') INTO bad FROM _assert_results WHERE NOT passed;
    RAISE EXCEPTION 'SEED ASSERTS FAILED (%):\n  %', cnt, bad;
  END IF;
END $$;
SELECT name, CASE WHEN passed THEN 'ok' ELSE 'fail' END AS result, detail FROM _assert_results ORDER BY name;
ROLLBACK;
