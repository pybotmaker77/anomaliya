-- 0014a UP. RPC гонок Ф1 «первые дни» (07 D2-24/АРХ-23): project_apply(), contract_accept_offer().
-- SECURITY DEFINER, один транзакционный вход с блокировкой; коды отказов точно по §15.1 (ERRCODE 23514, код — начало сообщения).
BEGIN;

-- E44-L03 / ЦЛ-04/ЦЛ-05: заявка на участие. Гонка снимается SELECT ... FOR UPDATE на projects.
CREATE OR REPLACE FUNCTION public.project_apply(p_project_id uuid, p_amount numeric,
                                               p_share_pct numeric DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_p record; v_me uuid := app.current_user_id(); v_pp uuid; v_cnt int; v_sum numeric;
  BEGIN
    IF v_me IS NULL THEN PERFORM app.rls_deny('own_only'); END IF;
    PERFORM set_config('app.server_write', 'on', true); -- серверный контекст: защищённые колонки (0014e) доступны функции
    SELECT * INTO v_p FROM public.projects WHERE id = p_project_id FOR UPDATE; -- замок гонки ЦЛ-04
    IF NOT FOUND THEN PERFORM app.fail('PROJECT_NOT_FOUND'); END IF;
    IF v_p.status <> 'collecting' THEN PERFORM app.fail('GATE_LOCKED'); END IF;   -- §15.1
    IF coalesce((SELECT kyc_status FROM public.profiles WHERE user_id = v_me),'none') <> 'verified'
    THEN PERFORM app.fail('KYC_REQUIRED'); END IF;                                 -- §15.1
    IF NOT (SELECT bool_or(v_me = e.user_id) FROM public.entitlements e
             WHERE e.status = 'active' AND (e.expires_at IS NULL OR e.expires_at > now())
               AND 'project_participate' = ANY (e.feature_keys))
       -- demo_premium_mode НЕ открывает точки с membership_only=true; project_participate к ним не относится (02d словарь)
       AND NOT coalesce((SELECT demo_premium_mode FROM public.app_settings LIMIT 1), false)
    THEN PERFORM app.fail('GATE_LOCKED'); END IF;                                  -- hasAccess ШАГ4
    IF p_amount < v_p.min_ticket THEN PERFORM app.fail('MIN_TICKET'); END IF;      -- §15.1
    SELECT count(*), coalesce(sum(amount),0) INTO v_cnt, v_sum
      FROM public.project_participants
     WHERE project_id = p_project_id AND status IN ('requested','approved','signed','topped_up');
    IF v_cnt >= v_p.slots_total THEN PERFORM app.fail('SLOTS_FULL'); END IF;       -- §15.1
    IF v_sum + p_amount > v_p.raise_amount                                          -- множитель 1.0, оверфан запрещён (DDL-2)
    THEN PERFORM app.fail('RAISE_EXCEEDED'); END IF;                                -- §15.1
    INSERT INTO public.project_participants (project_id, user_id, role, amount, share_pct, status)
    VALUES (p_project_id, v_me, 'investor', p_amount, p_share_pct, 'requested')
    RETURNING id INTO v_pp;
    INSERT INTO public.project_events (project_id, event_type, title, delta_json)
    VALUES (p_project_id, 'participant', 'Новая заявка на участие',
            jsonb_build_object('amount', p_amount, 'user_id', v_me));
    RETURN v_pp;
  END $$;

-- E47-L04 / ЦЛ-10: выбор кредитора. Одна транзакция: FOR UPDATE при lender_id IS NULL → accepted/остальные rejected.
CREATE OR REPLACE FUNCTION public.contract_accept_offer(p_contract_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_c record; v_me uuid := app.current_user_id();
  BEGIN
    IF v_me IS NULL THEN PERFORM app.rls_deny('own_only'); END IF;
    SELECT * INTO v_c FROM public.contracts WHERE id = p_contract_id FOR UPDATE; -- гонка выбора (ЦЛ-10)
    IF NOT FOUND THEN PERFORM app.fail('CONTRACT_NOT_FOUND'); END IF;
    IF v_c.borrower_id <> v_me THEN PERFORM app.rls_deny('wrong_role'); END IF; -- победителя выбирает заёмщик (E47-L04)
    IF v_c.lender_id IS NOT NULL THEN PERFORM app.fail('OFFER_ALREADY_ACCEPTED','23505'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.contract_offers o
                    WHERE o.contract_id = p_contract_id AND o.lender_id = v_me AND o.status = 'pending')
    THEN PERFORM app.fail('OFFER_NOT_PENDING'); END IF;
    UPDATE public.contract_offers
       SET status = CASE WHEN lender_id = v_me THEN 'accepted' ELSE 'rejected' END,
           decided_at = now()
     WHERE contract_id = p_contract_id AND status = 'pending';                   -- частичный unique accepted_ux — третий замок
    UPDATE public.contracts SET lender_id = v_me WHERE id = p_contract_id AND lender_id IS NULL;
    INSERT INTO public.contract_events (contract_id, from_status, to_status, actor_id, note)
    VALUES (p_contract_id, v_c.status, v_c.status, v_me, 'Кредитор выбран из откликов');
  END $$;

GRANT EXECUTE ON FUNCTION public.project_apply(uuid,numeric,numeric), public.contract_accept_offer(uuid)
  TO authenticated, service_role;

COMMIT;
