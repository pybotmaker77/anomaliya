-- 0001 UP. Расширения и служебные функции. Канон: 02a G0/G2/G8, 04 §2.4, 07 §5.2 (АРХ-26).
BEGIN;

-- Тела функций ссылаются на таблицы более поздних миграций — анализ тела отложен до первого вызова.
SET LOCAL check_function_bodies = off;

CREATE EXTENSION IF NOT EXISTS pgcrypto;        -- gen_random_uuid() (G0)
CREATE EXTENSION IF NOT EXISTS pg_trgm;         -- GIN-поиск blog_posts.body / events_calendar.title
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";     -- uuid_generate_v5 для детерминированных seeded-id (G8)

CREATE SCHEMA IF NOT EXISTS app;

-- Namespace «АномалиЯ» для name-based uuidv5 (G8). Фиксирован, не меняется.
CREATE OR REPLACE FUNCTION app.anomaly_ns() RETURNS uuid
LANGUAGE sql IMMUTABLE AS
$$ SELECT 'a7b1c2d3-0a2a-4a11-9c0f-0de11a000001'::uuid $$;

-- G0: единый триггер updated_at для всех 57 таблиц.
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS
$$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- Текущий пользователь по JWT (auth.uid()-эквивалент).
CREATE OR REPLACE FUNCTION app.jwt_claim(p_claim text) RETURNS text
LANGUAGE sql STABLE SET search_path = public, pg_temp AS
$$ SELECT nullif(current_setting('request.jwt.claims', true), '')::json ->> p_claim $$;

CREATE OR REPLACE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE SET search_path = public, pg_temp AS
$$ SELECT nullif(app.jwt_claim('sub'), '')::uuid $$;

-- 04 §2.4: helper ролей (security definer, чтобы не тянуть profiles в каждую политику).
CREATE OR REPLACE FUNCTION app.auth_role() RETURNS varchar[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT coalesce((SELECT p.role_set FROM public.profiles p WHERE p.user_id = app.current_user_id()), '{}') $$;

-- Р-5 админ: R5 в role_set либо service_role JWT.
CREATE OR REPLACE FUNCTION app.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT coalesce(app.jwt_claim('role') IN ('service_role','supabase_admin'), false)
          OR 'R5' = ANY (app.auth_role()) $$;

-- 07 §5.2 АРХ-26: канонический отказ RLS — 42501 + JSON-payload {code,reason,feature_key,action_hint}.
CREATE OR REPLACE FUNCTION app.rls_deny(p_reason text, p_feature_key text DEFAULT NULL,
                                        p_action_hint text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql AS
$$ BEGIN
  RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = json_build_object(
    'code','RLS_DENIED','reason',p_reason,
    'feature_key',p_feature_key,'action_hint',p_action_hint)::text;
END $$;

-- 02a §15.1: машинный код отказа ветки (CHECK-подобный, SQLSTATE 23514, код — начало сообщения).
CREATE OR REPLACE FUNCTION app.fail(p_code text, p_sqlstate text DEFAULT '23514')
RETURNS boolean LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION USING ERRCODE = p_sqlstate, MESSAGE = p_code; END $$;

-- 02a §15.1: отказ запрещённого перехода машины состояний.
CREATE OR REPLACE FUNCTION app.fail_transition(p_from text, p_to text)
RETURNS boolean LANGUAGE plpgsql AS
$$ BEGIN PERFORM app.fail('FORBIDDEN_TRANSITION:' || coalesce(p_from,'null') || E'\2264' || coalesce(p_to,'null')); END $$;

GRANT USAGE ON SCHEMA app TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION app.anomaly_ns(), app.jwt_claim(text), app.is_admin(), app.auth_role(), app.current_user_id(),
     app.rls_deny(text,text,text), app.fail(text,text), app.fail_transition(text,text)
  TO authenticated, anon, service_role;

COMMENT ON SCHEMA app IS 'Служебные функции гейтинга/отказов (02a G9, 04 §2.4, 07 АРХ-26).';

COMMIT;
