-- 0002c UP. Домен гейтинга (продолжение, 02a §2): entitlements, subscription_changes.
BEGIN;

CREATE TABLE public.entitlements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL,
  kind            varchar(20) NOT NULL,
  ref_id          uuid,
  feature_keys    varchar[] NOT NULL DEFAULT '{}',
  status          varchar(10) NOT NULL DEFAULT 'active',
  starts_at       timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz,
  granted_by      varchar(20) NOT NULL,
  amount_snapshot numeric(12,0),
  revoked_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  is_seed         boolean NOT NULL DEFAULT false,
  CONSTRAINT FK_entitlements_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  CONSTRAINT CK_entitlements_kind CHECK (kind IN ('subscription_plan','plan_option','qualification','admin_grant','demo_mode')),
  CONSTRAINT CK_entitlements_feature_keys CHECK (cardinality(feature_keys) >= 1),
  CONSTRAINT CK_entitlements_status CHECK (status IN ('active','expired','revoked')),
  CONSTRAINT CK_entitlements_granted_by CHECK (granted_by IN ('self_purchase','qualification','admin','demo_switch')),
  CONSTRAINT CK_entitlements_expires_at CHECK (expires_at IS NULL OR expires_at > starts_at),
  CONSTRAINT CK_entitlements_amount_snapshot CHECK (amount_snapshot IS NULL OR amount_snapshot >= 0),
  CONSTRAINT CK_entitlements_revoked_at CHECK (revoked_at IS NULL OR status = 'revoked')
);
-- ref_id полиморфная ссылка без FK (Д-4); существование цели — триггер ЦЛ-15 (0012).
CREATE INDEX idx_entitlements_user_active ON public.entitlements(user_id) WHERE status = 'active' AND (expires_at IS NULL OR expires_at > now());
CREATE INDEX idx_entitlements_ref ON public.entitlements(kind, ref_id) WHERE ref_id IS NOT NULL;
CREATE INDEX idx_entitlements_expires ON public.entitlements(id) WHERE status = 'active' AND expires_at IS NOT NULL;
-- Частичные уникальности активных выдач [СШИВКА из ч2]:
CREATE UNIQUE INDEX entitlements_one_active_plan_ux ON public.entitlements(user_id) WHERE kind = 'subscription_plan' AND status = 'active';
CREATE UNIQUE INDEX entitlements_one_active_option_ux ON public.entitlements(user_id, ref_id) WHERE kind = 'plan_option' AND status = 'active';
CREATE UNIQUE INDEX entitlements_one_active_qualification_ux ON public.entitlements(user_id, ref_id) WHERE kind = 'qualification' AND status = 'active';

CREATE TABLE public.subscription_changes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL,
  action         varchar(20) NOT NULL,
  from_plan_code varchar(30),
  to_plan_code   varchar(30),
  option_code    varchar(40),
  entitlement_id uuid REFERENCES public.entitlements(id) ON DELETE SET NULL,
  actor_id       uuid REFERENCES public.users(id) ON DELETE SET NULL,
  at             timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  is_seed        boolean NOT NULL DEFAULT false,
  CONSTRAINT FK_subscription_changes_user FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  CONSTRAINT CK_subscription_changes_action CHECK (action IN
    ('subscribe','change_plan','cancel','add_option','remove_option','admin_grant','revoke','demo_reset')),
  CONSTRAINT CK_subscription_changes_from_plan_code CHECK (from_plan_code IS NULL OR from_plan_code IN ('start','growth','syndicate')),
  CONSTRAINT CK_subscription_changes_to_plan_code CHECK (to_plan_code IS NULL OR to_plan_code IN ('start','growth','syndicate'))
);
CREATE INDEX idx_subs_changes_user ON public.subscription_changes(user_id, at DESC);
CREATE INDEX idx_subs_changes_action ON public.subscription_changes(action, at);

COMMIT;
