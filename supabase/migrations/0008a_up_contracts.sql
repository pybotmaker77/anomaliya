-- 0008a UP. Домен «Короткие контракты (займы)» (02a §9): contracts, contract_offers.
BEGIN;

CREATE TABLE public.contracts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code               varchar(20) NOT NULL,
  borrower_id        uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  lender_id          uuid REFERENCES public.users(id) ON DELETE SET NULL, -- NULL до выбора отклика (ЦЛ-07)
  guarantor_id       uuid REFERENCES public.users(id) ON DELETE SET NULL,
  amount             numeric(12,0) NOT NULL,
  term_days          int NOT NULL DEFAULT 30,
  rate_pct           numeric(5,2) NOT NULL DEFAULT 10,
  overpay            numeric(12,0) NOT NULL DEFAULT 0,  -- только сервер (ЦЛ-09)
  total_due          numeric(12,0) NOT NULL DEFAULT 0,  -- только сервер (ЦЛ-09)
  schedule           varchar(12) NOT NULL DEFAULT 'end_of_term',
  purpose            varchar(140) NOT NULL,
  conditions         varchar(500),
  collateral_type    varchar(12) NOT NULL DEFAULT 'none',
  collateral_detail  varchar(300),
  due_date           date NOT NULL,
  status             varchar(12) NOT NULL DEFAULT 'draft',
  is_public          boolean NOT NULL DEFAULT true,
  signed_at_borrower timestamptz,
  signed_at_lender   timestamptz,
  borrower_rating    numeric(3,2),
  published_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  is_seed            boolean NOT NULL DEFAULT false,
  CONSTRAINT contracts_code_ux UNIQUE (code),
  CONSTRAINT CK_contracts_code CHECK (code ~ '^AN-[0-9]{4}-[0-9]{3,6}$'),
  CONSTRAINT CK_contracts_amount CHECK (amount BETWEEN 10000 AND 1000000),
  CONSTRAINT CK_contracts_term_days CHECK (term_days BETWEEN 1 AND 730),
  CONSTRAINT CK_contracts_rate_pct CHECK (rate_pct BETWEEN 1 AND 50),
  CONSTRAINT CK_contracts_overpay CHECK (overpay >= 0),
  CONSTRAINT CK_contracts_total_due CHECK (total_due >= amount),
  CONSTRAINT CK_contracts_schedule CHECK (schedule IN ('end_of_term','monthly')),
  CONSTRAINT CK_contracts_purpose CHECK (char_length(btrim(purpose)) BETWEEN 3 AND 140),
  CONSTRAINT CK_contracts_collateral_type CHECK (collateral_type IN ('none','surety','pledge','personal')),
  CONSTRAINT CK_contracts_status CHECK (status IN ('draft','proposed','signed','active','completed','overdue')),
  CONSTRAINT CK_contracts_borrower_rating CHECK (borrower_rating IS NULL OR borrower_rating BETWEEN 0 AND 5)
);
CREATE INDEX contracts_showcase_idx ON public.contracts(due_date, amount DESC) WHERE status = 'proposed' AND is_public = true;
CREATE INDEX contracts_borrower_idx ON public.contracts(borrower_id, status);
CREATE INDEX contracts_lender_idx ON public.contracts(lender_id, status) WHERE lender_id IS NOT NULL;
CREATE INDEX contracts_overdue_scan_idx ON public.contracts(due_date) WHERE status = 'active';

CREATE TABLE public.contract_offers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id    uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  lender_id      uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount_offered numeric(12,0) NOT NULL,
  message        varchar(300),
  status         varchar(12) NOT NULL DEFAULT 'pending',
  decided_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  is_seed        boolean NOT NULL DEFAULT false,
  -- DDL-3: повторный отклик после withdrawn невозможен на Э1 (осознанно).
  CONSTRAINT contract_offers_pair_ux UNIQUE (contract_id, lender_id),
  CONSTRAINT CK_contract_offers_amount_offered CHECK (amount_offered BETWEEN 10000 AND 1000000),
  CONSTRAINT CK_contract_offers_status CHECK (status IN ('pending','accepted','rejected','withdrawn'))
);
CREATE INDEX contract_offers_contract_idx ON public.contract_offers(contract_id, status);
-- ЦЛ-10 третья линия: ровно один accepted-отклик на контракт.
CREATE UNIQUE INDEX contract_offers_accepted_ux ON public.contract_offers(contract_id) WHERE status = 'accepted';

COMMIT;
