-- 0013b UP. Машины состояний §14: guard-триггеры переходов (02a §14.1–14.6, §15.1 FORBIDDEN_TRANSITION:<from>→<to>).
-- Прямой UPDATE статуса клиентом дополнительно закрыт политиками (0014); здесь — второй контур целостности для service-role/seed.
BEGIN;

-- §14.1 projects.status
CREATE OR REPLACE FUNCTION public.trg_projects_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'draft'      AND NEW.status = 'moderating') -- §14.1: draft→collecting запрещён (минует модерацию);
                                                                 -- при auto_moderate_listings=true цепочку moderating→collecting ведёт RPC публикации
    OR (OLD.status = 'moderating' AND NEW.status IN ('collecting','rejected'))
    OR (OLD.status = 'rejected'   AND NEW.status = 'moderating')
    OR (OLD.status = 'collecting' AND NEW.status IN ('funded','moderating'))
    OR (OLD.status = 'funded'     AND NEW.status = 'running')
    OR (OLD.status = 'running'    AND NEW.status = 'completed')
  ) THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  IF NEW.status = 'rejected' AND (NEW.reject_reason IS NULL OR char_length(NEW.reject_reason) < 5)
  THEN PERFORM app.fail('REJECT_REASON_REQUIRED'); END IF;
  IF NEW.status = 'collecting' AND OLD.listed_at IS NULL THEN NEW.listed_at := now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_projects_status_guard BEFORE UPDATE OF status ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.trg_projects_status_guard_fn();

-- §14.2 project_participants.status (терминальные declined/withdrawn/exited; requested→signed запрещён)
CREATE OR REPLACE FUNCTION public.trg_pp_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'requested' AND NEW.status IN ('approved','declined','withdrawn'))
    OR (OLD.status = 'approved'  AND NEW.status = 'signed')
    OR (OLD.status = 'signed'    AND NEW.status IN ('topped_up','exited'))
    OR (OLD.status = 'topped_up' AND NEW.status = 'exited')
  ) THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  IF NEW.status = 'declined' AND (NEW.decision_note IS NULL OR char_length(NEW.decision_note) < 5)
  THEN PERFORM app.fail('DECISION_NOTE_REQUIRED'); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_pp_status_guard BEFORE UPDATE OF status ON public.project_participants
  FOR EACH ROW EXECUTE FUNCTION public.trg_pp_status_guard_fn();

-- §14.3 contracts.status (+ промежуточные события подписи allowed как from=to='proposed' не через UPDATE статуса)
CREATE OR REPLACE FUNCTION public.trg_contracts_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'draft'     AND NEW.status = 'proposed')
    OR (OLD.status = 'proposed'  AND NEW.status = 'signed')
    OR (OLD.status = 'signed'    AND NEW.status = 'active')
    OR (OLD.status = 'active'    AND NEW.status IN ('completed','overdue'))
    OR (OLD.status = 'overdue'   AND NEW.status = 'completed')
  ) THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  -- note>=5 для ручных active→completed/overdue обеспечивает actor_id+note RPC contract_transition (§14.3);
  -- контракт журнала задан CHECK contract_events.note (char_length>=5).
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contracts_status_guard BEFORE UPDATE OF status ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.trg_contracts_status_guard_fn();

-- §14.5 entitlements.status (revoked → active запрещён тем же рядом)
CREATE OR REPLACE FUNCTION public.trg_entitlements_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT (
       (OLD.status = 'active'  AND NEW.status IN ('expired','revoked'))
    OR (OLD.status = 'expired' AND NEW.status = 'active')
  ) THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  IF OLD.status = 'active' AND NEW.status = 'revoked' AND NEW.revoked_at IS NULL
  THEN NEW.revoked_at := now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_entitlements_status_guard BEFORE UPDATE OF status ON public.entitlements
  FOR EACH ROW EXECUTE FUNCTION public.trg_entitlements_status_guard_fn();

-- §14.6 challenges.status (finished → active запрещён)
CREATE OR REPLACE FUNCTION public.trg_challenges_status_guard_fn() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  IF NOT ((OLD.status = 'upcoming' AND NEW.status = 'active')
       OR (OLD.status = 'active'   AND NEW.status = 'finished'))
  THEN PERFORM app.fail_transition(OLD.status, NEW.status); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_challenges_status_guard BEFORE UPDATE OF status ON public.challenges
  FOR EACH ROW EXECUTE FUNCTION public.trg_challenges_status_guard_fn();

COMMIT;
