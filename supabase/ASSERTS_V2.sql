-- ASSERTS_V2.sql — ассерт-сьют D3, ОДИН DO-блок (без temp-таблиц и без внешних запросов).
-- V2.1: деталь A03 очищена от вложенных кавычек (причина синтаксической ошибки V2).
-- При любом fail — RAISE EXCEPTION со списком. Успех = NOTICE «ASSERTS OK».
DO $$
DECLARE t text; n bigint; miss text := ''; bad text := '';
BEGIN
  IF NOT (NOT EXISTS (SELECT 1 FROM blog_posts p WHERE p.is_seed AND p.likes_count <>
    (SELECT count(*) FROM likes l WHERE l.post_id=p.id))) THEN bad := bad || E'\n  '||'A01_post_likes_count_eq_actual: likes_count рассинхрон с likes'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM blog_posts p WHERE p.is_seed AND p.comments_count <>
    (SELECT count(*) FROM comments c WHERE c.post_id=p.id AND c.status='active'))) THEN bad := bad || E'\n  '||'A02_post_comments_count_eq_actual: comments_count рассинхрон'; END IF;
  IF NOT ((SELECT count(*)>=1200 FROM likes WHERE is_seed)) THEN bad := bad || E'\n  '||'A03_likes_norm_1200: всего лайков меньше 1200'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM tens t WHERE t.is_seed AND t.season_points <>
    COALESCE((SELECT sum(e.points_delta) FROM ten_events e WHERE e.ten_id=t.id),0))) THEN bad := bad || E'\n  '||'A05_tens_season_points_eq_events: season_points рассинхрон'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM ratings r JOIN tens t ON t.id=r.subject_id
    WHERE r.period='season' AND t.is_seed AND r.total_points<>t.season_points)) THEN bad := bad || E'\n  '||'A06_cross_R4: R4 сходимость'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM ten_members m WHERE m.is_seed AND m.personal_points <>
    COALESCE((SELECT sum(e.points_delta) FROM ten_events e
      WHERE e.ten_id=m.ten_id AND e.user_id=m.user_id),0))) THEN bad := bad || E'\n  '||'A07_personal_points_eq_events: personal_points рассинхрон'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM ten_members WHERE left_at IS NULL AND is_seed
    GROUP BY ten_id HAVING count(*)>10)) THEN bad := bad || E'\n  '||'A08_active_members_le_10: >10 активных'; END IF;
  IF NOT ((SELECT bool_or(c=10) FROM (SELECT count(*) c FROM ten_members WHERE left_at IS NULL AND is_seed GROUP BY ten_id) x)
  AND (SELECT bool_or(c=7) FROM (SELECT count(*) c FROM ten_members WHERE left_at IS NULL AND is_seed GROUP BY ten_id) y)) THEN bad := bad || E'\n  '||'A09_showcase_10_and_7: нет витринных 10/10 и 7/10'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM projects pr WHERE pr.is_seed AND NOT EXISTS (
    SELECT 1 FROM project_participants pp WHERE pp.project_id=pr.id AND pp.role='author' AND pp.user_id=pr.author_id))) THEN bad := bad || E'\n  '||'A10_project_author_in_participants: author отсутствует в participants'; END IF;
  IF NOT ((SELECT count(*) FROM blog_posts WHERE is_seed AND status='published' AND published_at > now()-interval '14 days')::numeric
   / greatest((SELECT count(*) FROM blog_posts WHERE is_seed AND status='published'),1) >= 0.8) THEN bad := bad || E'\n  '||'A11_posts_freshness_window: менее 80% постов свежее 14 дней'; END IF;
  IF NOT ((SELECT count(*) FROM stories WHERE is_seed AND expires_at > now()) >= 8) THEN bad := bad || E'\n  '||'A12_live_stories_ge_8: живых stories <8'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM contracts WHERE is_seed AND
    (amount NOT BETWEEN 50000 AND 500000 OR rate_pct NOT BETWEEN 15 AND 25))) THEN bad := bad || E'\n  '||'A13_loans_ranges: займ вне витринного диапазона'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM contracts WHERE is_seed AND
    abs(overpay - round(amount*rate_pct/100*term_days/365)) > 1)) THEN bad := bad || E'\n  '||'A14_overpay_formula: overpay ≠ формуле ЦЛ-09'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM (SELECT period, position,
      lag(position) OVER (PARTITION BY period ORDER BY total_points DESC, subject_id) prev
    FROM ratings r WHERE r.subject_type='ten' AND is_seed) q
    WHERE prev IS NOT NULL AND position NOT IN (prev, prev+1))) THEN bad := bad || E'\n  '||'A15_rating_dense_positions: позиции не плотные'; END IF;
  IF NOT (NOT EXISTS (SELECT post_id,user_id FROM likes WHERE is_seed GROUP BY 1,2 HAVING count(*)>1)) THEN bad := bad || E'\n  '||'A16_no_duplicate_likes: дубли лайков'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM comments c JOIN blog_posts p ON p.id=c.post_id
    WHERE c.is_seed AND p.is_seed AND c.created_at < p.published_at)) THEN bad := bad || E'\n  '||'A17_comments_after_post: комментарий раньше поста'; END IF;
  IF NOT ((SELECT count(*) FROM chats ch WHERE ch.is_seed AND ch.last_message_at > now()-interval '6 hours') >= 20) THEN bad := bad || E'\n  '||'A18_chats_recent_activity: мало чатов с активностью ≤6ч'; END IF;
  IF NOT ((SELECT count(*) FROM events_calendar WHERE is_seed AND cancelled_at IS NULL
     AND starts_at BETWEEN now() AND now()+interval '14 days') >= 5) THEN bad := bad || E'\n  '||'A19_upcoming_events_5_plus: предстоящих событий <5'; END IF;
  IF NOT (EXISTS (SELECT 1 FROM challenge_progress cp JOIN challenges ch ON ch.id=cp.challenge_id
    JOIN users u ON u.id=cp.user_id AND u.phone='+790000000001'
    WHERE cp.is_seed AND ch.status='active'
      AND cp.points::numeric / nullif((ch.rules->0->>'target_points')::numeric,0) BETWEEN 0.6 AND 0.8)) THEN bad := bad || E'\n  '||'A20_demo_investor_challenge_70pct: нет прогресса инвестора ~70%'; END IF;
  IF NOT (EXISTS (SELECT 1 FROM contracts c JOIN users u ON u.id=c.borrower_id
    WHERE c.is_seed AND c.status='draft' AND u.phone='+790000000002')) THEN bad := bad || E'\n  '||'A21_author_has_draft_loan: у автора нет draft-займа'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM certificates WHERE is_seed AND number !~ '^AN-CERT-[0-9]{6}$')
  AND (SELECT count(*) FROM certificates ct JOIN users u ON u.id=ct.user_id
       WHERE ct.is_seed AND u.phone IN ('+790000000001','+790000000002','+790000000003','+790000000004')) >= 2) THEN bad := bad || E'\n  '||'A22_certificates_format_demo: сертификаты/демо-норма'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM chat_members m LEFT JOIN chats c ON c.id=m.chat_id
              WHERE m.is_seed AND c.id IS NULL)
  AND NOT EXISTS (SELECT 1 FROM messages msg LEFT JOIN chats c ON c.id=msg.chat_id
              WHERE msg.is_seed AND c.id IS NULL)
  AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.is_seed AND msg.sender_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM chat_members cm
                              WHERE cm.chat_id=msg.chat_id AND cm.user_id=msg.sender_id))
  AND NOT EXISTS (SELECT 1 FROM chats ch WHERE ch.is_seed
              AND NOT EXISTS (SELECT 1 FROM chat_members cm WHERE cm.chat_id=ch.id))) THEN bad := bad || E'\n  '||'A23_chat_fk_closure: chat FK замкнутость нарушена'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM projects p WHERE p.is_seed AND p.raised_amount <> COALESCE(
    (SELECT sum(pp.amount) FROM project_participants pp
      WHERE pp.project_id=p.id AND pp.status IN ('signed','approved','topped_up')),0))) THEN bad := bad || E'\n  '||'A24_raised_eq_sum_participants: raised_amount ≠ Σ участников'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM projects p JOIN (
      SELECT project_id, count(*) c FROM project_participants
       WHERE status IN ('signed','approved','topped_up') AND role <> 'author'
       GROUP BY project_id) x ON x.project_id=p.id
    WHERE p.is_seed AND x.c > p.slots_total)) THEN bad := bad || E'\n  '||'A25_active_members_le_slots: перебор слотов участия'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM (SELECT period, position FROM ratings
      WHERE subject_type='ten' AND is_seed GROUP BY period, position HAVING count(*)>1) d)) THEN bad := bad || E'\n  '||'A26_position_unique_per_period: дубли позиций рейтинга'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM contracts c WHERE c.is_seed AND c.guarantor_id IS NOT NULL
     AND (c.guarantor_id::text !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id=c.guarantor_id)))) THEN bad := bad || E'\n  '||'A27_guarantor_uuid_or_null: guarantor_id не uuid|NULL'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM qualification_requirements qr
    WHERE qr.is_seed AND NOT EXISTS (SELECT 1 FROM qualifications q WHERE q.id=qr.qualification_id))) THEN bad := bad || E'\n  '||'B31_qualification_req_fk: висячие qualification_requirements.qualification_id'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM contracts c WHERE c.is_seed AND c.status <> 'draft'
    AND c.id IN (SELECT contract_id FROM contract_events WHERE is_seed)
    AND (SELECT e.to_status FROM contract_events e WHERE e.contract_id=c.id
         ORDER BY e.event_date DESC, e.created_at DESC LIMIT 1) IS DISTINCT FROM c.status)) THEN bad := bad || E'\n  '||'B33_contract_state_machine_closed: разрыв машины состояний договора'; END IF;
  IF NOT (NOT EXISTS (SELECT 1 FROM entitlements WHERE is_seed AND status='active'
              AND expires_at < now() + interval '30 days')
  AND EXISTS (SELECT 1 FROM entitlements WHERE is_seed AND status='expired')) THEN bad := bad || E'\n  '||'B34_entitlement_dates_meaningful: истекающие/истекшие entitlements вне регламента'; END IF;
  IF NOT ((SELECT bool_or('R1'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R2'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R3'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R4'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R5'=ANY(role_set)) FROM users WHERE is_seed)
  AND (SELECT bool_or('R6'=ANY(role_set)) FROM users WHERE is_seed)) THEN bad := bad || E'\n  '||'B37_roles_R1_R6_present: нет представителей части ролей'; END IF;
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
    IF to_regclass(t) IS NULL THEN miss := miss || t || '(нет таблицы) '; CONTINUE; END IF;
    EXECUTE format('SELECT count(*) FROM %I WHERE is_seed', t) INTO n;
    IF n = 0 THEN miss := miss || t || ' '; END IF;
  END LOOP;
  IF miss <> '' THEN bad := bad || E'\n  A28_schema_table_coverage: '||miss; END IF;
  IF bad <> '' THEN RAISE EXCEPTION 'SEED ASSERTS FAILED:%', bad; END IF;
  RAISE NOTICE 'ASSERTS OK';
END $$;
