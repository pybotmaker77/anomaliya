-- 0004 UP. Домен «Мессенджер» (02a §4) + community_profile (домен 1, отложен из-за FK на chats).
-- FK chats.linked_project_id / linked_contract_id — отложенный ALTER в 0010 (А.1); UNIQUE contract-чата здесь.
BEGIN;

CREATE TABLE public.chats (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type                varchar(10) NOT NULL,
  title               varchar(120),
  avatar_url          text,
  linked_project_id   uuid,
  linked_contract_id  uuid,
  visibility          varchar(8) NOT NULL DEFAULT 'open',
  pinned_context      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by          uuid REFERENCES public.users(id) ON DELETE SET NULL,
  last_message_at     timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  is_seed             boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_chats_type CHECK (type IN ('direct','group','project','contract','support')),
  CONSTRAINT CK_chats_title CHECK (title IS NULL OR length(trim(title)) <= 120),
  CONSTRAINT CK_chats_visibility CHECK (visibility IN ('open','closed')),
  CONSTRAINT CK_chats_pinned_context CHECK (jsonb_typeof(pinned_context) = 'object')
);
-- Ровно один чат контракта (заммок гонок get_or_create_contract_chat, ТРАНЗ-3):
CREATE UNIQUE INDEX chats_linked_contract_ux ON public.chats(linked_contract_id) WHERE linked_contract_id IS NOT NULL;
CREATE INDEX idx_chats_project ON public.chats(linked_project_id) WHERE linked_project_id IS NOT NULL;
CREATE INDEX idx_chats_last_msg ON public.chats(last_message_at DESC NULLS LAST);

CREATE TABLE public.chat_members (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id     uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role        varchar(6) NOT NULL DEFAULT 'member',
  joined_at   timestamptz NOT NULL DEFAULT now(),
  muted_until timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_chat_members_role CHECK (role IN ('member','admin')),
  CONSTRAINT chat_members_pair_ux UNIQUE (chat_id, user_id)
);
CREATE INDEX idx_chat_members_user ON public.chat_members(user_id, chat_id);
CREATE INDEX idx_chat_members_chat ON public.chat_members(chat_id);

CREATE TABLE public.messages (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(), -- клиентский uuid (optimistic-пузырь)
  chat_id        uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_id      uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  kind           varchar(8) NOT NULL DEFAULT 'text',
  body           text,
  media_url      text,
  system_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_by        uuid[] NOT NULL DEFAULT '{}',
  delivered_at   timestamptz,
  client_ref     varchar(40),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  is_seed        boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_messages_kind CHECK (kind IN ('text','image','system')),
  CONSTRAINT CK_messages_body CHECK (kind = 'system' OR length(trim(body)) BETWEEN 1 AND 4000),
  CONSTRAINT CK_messages_media_url CHECK (kind <> 'image' OR media_url IS NOT NULL),
  CONSTRAINT CK_messages_system_payload CHECK (kind <> 'system' OR jsonb_typeof(system_payload) = 'object')
);
CREATE UNIQUE INDEX uq_messages_client_ref ON public.messages(client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX idx_messages_chat_time ON public.messages USING BTREE (chat_id, created_at DESC);

CREATE TABLE public.bot_replies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern_hint varchar(120),
  reply_text  varchar(1000) NOT NULL,
  delay_ms    integer NOT NULL DEFAULT 3000,
  scope       varchar(8) NOT NULL DEFAULT 'any',
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  is_seed     boolean NOT NULL DEFAULT false,
  CONSTRAINT CK_bot_replies_reply_text CHECK (length(trim(reply_text)) BETWEEN 1 AND 1000),
  CONSTRAINT CK_bot_replies_delay_ms CHECK (delay_ms BETWEEN 2000 AND 5000),
  CONSTRAINT CK_bot_replies_scope CHECK (scope IN ('any','direct','support'))
);
CREATE INDEX idx_bot_replies_pick ON public.bot_replies(scope, active);

-- Единственная строка бренда комьюнити (G6 single_row_guard). FK support_chat_id → chats — отложенный ALTER (А.2 п.1) в 0010.
CREATE TABLE public.community_profile (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  single_row_guard       boolean NOT NULL DEFAULT true,
  name                   varchar(120) NOT NULL,
  tagline                varchar(200) NOT NULL DEFAULT 'Эксклюзивное пространство для участников',
  logo_url               text,
  theme_overrides        jsonb NOT NULL DEFAULT '{}'::jsonb,
  support_chat_id        uuid,
  legal_disclaimer_invest varchar(500) NOT NULL DEFAULT
    'Платформа не является инвестиционной платформой и не гарантирует доходность. Расчёты участники производят напрямую между собой',
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  is_seed                boolean NOT NULL DEFAULT false,
  CONSTRAINT community_profile_single_row_ux UNIQUE (single_row_guard),
  CONSTRAINT CK_community_profile_name CHECK (length(trim(name)) > 0),
  CONSTRAINT CK_community_profile_tagline CHECK (length(trim(tagline)) > 0),
  CONSTRAINT CK_community_profile_theme_overrides CHECK (jsonb_typeof(theme_overrides) = 'object')
);

COMMIT;
