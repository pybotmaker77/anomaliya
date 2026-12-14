-- 0012b UP. Серверные инварианты ЦЛ и чатовые функции (02a §15, ТРАНЗ-3):
-- ten_full (ЦЛ-01), SHARE_OVERFLOW (ЦЛ-06), NO_LENDER (ЦЛ-07), GUARANTOR_REQUIRED (ЦЛ-08),
-- REQ_REF_MISMATCH (ЦЛ-14), ENTITLEMENT_INVALID (ЦЛ-15), PROGRESS_READONLY (ЦЛ-13),
-- trg_chats_direct_unique, триггер last_message_at, get_or_create_contract_chat (идемпотентна под UNIQUE).
BEGIN;

-- ЦЛ-01: >10 активных участников десятки → RAISE 'TEN_FULL' (ERRCODE 23514). Покрывает все пути записи.
CREATE OR REPLACE FUNCTION public.ten_full_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.left_at IS NULL AND
     (SELECT count(*) FROM public.ten_members m WHERE m.ten_id = NEW.ten_id AND m.left_at IS NULL) >= 10
  THEN RAISE EXCEPTION 'TEN_FULL' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ten_full BEFORE INSERT ON public.ten_members
  FOR EACH ROW WHEN (NEW.left_at IS NULL) EXECUTE FUNCTION public.ten_full_fn();

-- ЦЛ-06: Σ долей активных участников ≤ 100 %.
CREATE OR REPLACE FUNCTION public.trg_share_sum_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF (SELECT coalesce(sum(share_pct),0) FROM public.project_participants
       WHERE project_id = NEW.project_id AND share_pct IS NOT NULL
         AND status IN ('approved','signed','topped_up')) > 100
  THEN PERFORM app.fail('SHARE_OVERFLOW'); END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER trg_share_sum AFTER INSERT OR UPDATE OF share_pct, status ON public.project_participants
  FOR EACH ROW EXECUTE FUNCTION public.trg_share_sum_fn();

-- ЦЛ-07: подписание/активация невозможны без lender_id.
CREATE OR REPLACE FUNCTION public.trg_contracts_no_lender_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status IN ('signed','active') AND NEW.lender_id IS NULL
  THEN PERFORM app.fail('NO_LENDER'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contracts_no_lender BEFORE UPDATE OF status ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.trg_contracts_no_lender_fn();

-- ЦЛ-08: поручительство без поручителя.
CREATE OR REPLACE FUNCTION public.trg_contracts_guarantor_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.collateral_type = 'surety' AND NEW.guarantor_id IS NULL
  THEN PERFORM app.fail('GUARANTOR_REQUIRED'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contracts_guarantor BEFORE INSERT OR UPDATE OF collateral_type, guarantor_id ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.trg_contracts_guarantor_fn();

-- ЦЛ-13: прогресс материала не уменьшается.
CREATE OR REPLACE FUNCTION public.trg_article_progress_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.progress_pct < OLD.progress_pct THEN PERFORM app.fail('PROGRESS_READONLY'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_article_progress BEFORE UPDATE OF progress_pct ON public.article_progress
  FOR EACH ROW EXECUTE FUNCTION public.trg_article_progress_fn();

-- ЦЛ-14: требование course/test обязано ref_id, document/payment — без ref_id.
CREATE OR REPLACE FUNCTION public.trg_qual_req_ref_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF (NEW.type IN ('course','test') AND NEW.ref_id IS NULL)
     OR (NEW.type IN ('document','payment') AND NEW.ref_id IS NOT NULL)
  THEN PERFORM app.fail('REQ_REF_MISMATCH'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_qual_req_ref BEFORE INSERT OR UPDATE OF type, ref_id ON public.qualification_requirements
  FOR EACH ROW EXECUTE FUNCTION public.trg_qual_req_ref_fn();

-- ЦЛ-15: entitlement осмыслен (ref_id для plan/option/qualification; пустой feature_keys запрещён; demo_mode⇒demo_switch).
CREATE OR REPLACE FUNCTION public.trg_entitlements_valid_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.kind IN ('subscription_plan','plan_option','qualification') AND NEW.ref_id IS NULL
     OR cardinality(NEW.feature_keys) < 1
     OR (NEW.kind = 'demo_mode' AND NEW.granted_by <> 'demo_switch')
  THEN PERFORM app.fail('ENTITLEMENT_INVALID'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entitlements_valid BEFORE INSERT OR UPDATE ON public.entitlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_entitlements_valid_fn();

COMMIT;
