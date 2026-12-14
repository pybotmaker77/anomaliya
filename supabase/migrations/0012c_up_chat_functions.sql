-- 0012c UP. Чаты (02a §4): денормализация last_message_at, идемпотентные серверные входы создания чатов
-- (get_or_create_contract_chat — ТРАНЗ-3; get_or_create_direct_chat — реализация trg_chats_direct_unique как функция:
-- на BEFORE INSERT состав chat_members ещё неизвестен, поэтому «поиск существующего open-direct по паре участников»
-- исполняется в точности создания; фиксация расхождения с карточкой канона — в отчёте D2).
BEGIN;

-- Денормализация сортировки E20 триггером по messages.created_at.
CREATE OR REPLACE FUNCTION public.trg_messages_touch_chat_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  UPDATE public.chats
     SET last_message_at = greatest(coalesce(last_message_at, 'epoch'::timestamptz), NEW.created_at)
   WHERE id = NEW.chat_id;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_messages_touch_chat AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_messages_touch_chat_fn();

-- ТРАНЗ-3: чат контракта создаётся идемпотентно вне транзакции подписания (хук после перехода в signed
-- и при первом открытии E26); UNIQUE chats.linked_contract_ux — замок гонок. Подписание от успеха не зависит.
CREATE OR REPLACE FUNCTION public.get_or_create_contract_chat(p_contract_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE v_chat uuid; v_c record;
  BEGIN
    SELECT id INTO v_chat FROM public.chats WHERE linked_contract_id = p_contract_id;
    IF v_chat IS NOT NULL THEN RETURN v_chat; END IF;
    SELECT * INTO v_c FROM public.contracts WHERE id = p_contract_id;
    IF NOT FOUND THEN PERFORM app.fail('CONTRACT_NOT_FOUND'); END IF;
    PERFORM set_config('app.bypass_chat_guard', 'on', true); -- разрешить системный insert contract-чата
    INSERT INTO public.chats (type, title, linked_contract_id, visibility, created_by, pinned_context, is_seed)
    VALUES ('contract', 'Договор ' || v_c.code, p_contract_id, 'closed', v_c.borrower_id,
            jsonb_build_object('kind','contract','title',v_c.purpose,'amount',v_c.amount,'status',v_c.status), false)
    ON CONFLICT (linked_contract_id) WHERE linked_contract_id IS NOT NULL DO NOTHING
    RETURNING id INTO v_chat;
    IF v_chat IS NULL THEN -- гонка: победил параллельный вызов
      SELECT id INTO v_chat FROM public.chats WHERE linked_contract_id = p_contract_id;
      RETURN v_chat;
    END IF;
    INSERT INTO public.chat_members (chat_id, user_id, role)
    SELECT v_chat, u, 'member'
      FROM unnest(ARRAY[v_c.borrower_id, v_c.lender_id]) AS u WHERE u IS NOT NULL
    ON CONFLICT (chat_id, user_id) DO NOTHING;
    RETURN v_chat;
  END $$;

-- Идемпотентность прямого direct-чата: повтор возвращает существующий open-direct по паре участников.
CREATE OR REPLACE FUNCTION public.get_or_create_direct_chat(p_with_user uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE me uuid := app.current_user_id(); v_chat uuid;
  BEGIN
    IF me IS NULL OR p_with_user IS NULL OR me = p_with_user THEN PERFORM app.fail('DIRECT_CHAT_PARTICIPANTS'); END IF;
    SELECT c.id INTO v_chat
      FROM public.chats c
      JOIN public.chat_members a ON a.chat_id = c.id AND a.user_id = me
      JOIN public.chat_members b ON b.chat_id = c.id AND b.user_id = p_with_user
     WHERE c.type = 'direct' AND c.visibility = 'open'
     LIMIT 1;
    IF v_chat IS NOT NULL THEN RETURN v_chat; END IF;
    INSERT INTO public.chats (type, visibility, created_by) VALUES ('direct', 'open', me)
    RETURNING id INTO v_chat;
    INSERT INTO public.chat_members (chat_id, user_id) VALUES (v_chat, me), (v_chat, p_with_user)
    ON CONFLICT (chat_id, user_id) DO NOTHING;
    RETURN v_chat;
  END $$;

-- Contract-чат нельзя вставить напрямую: единственный вход — get_or_create_contract_chat (session-флаг функции).
CREATE OR REPLACE FUNCTION public.trg_chats_contract_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.type = 'contract'
     AND coalesce(current_setting('app.bypass_chat_guard', true), '') <> 'on'
     AND coalesce(app.jwt_claim('role'), '') <> 'service_role'
  THEN PERFORM app.rls_deny('own_only', NULL, 'use:get_or_create_contract_chat'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_chats_contract_guard BEFORE INSERT ON public.chats
  FOR EACH ROW EXECUTE FUNCTION public.trg_chats_contract_guard_fn();

GRANT EXECUTE ON FUNCTION public.get_or_create_contract_chat(uuid), public.get_or_create_direct_chat(uuid)
  TO authenticated, service_role;

COMMIT;
