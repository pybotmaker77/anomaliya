/**
 * Доменные типы слоя данных. Имена коллекций — канон ТЗ v2 модель данных (02a):
 * profiles, blog_posts, likes, comments, follows, chats, chat_members, messages,
 * entitlements, app_settings, projects, contracts, tens, ratings, events_calendar…
 * Типы — минимум для R0-каркаса; полная генерация типов из DDL — задача D2-01 (контракт
 * коллекций дни 1–2 Ф0), после неё эти интерфейсы заменяются сгенерированными.
 */

import type { FeatureKey as SchemaFeatureKey } from '@anomaliya/types';

export type UUID = string;
export type IsoDateTime = string;

/**
 * Словарь гейтинга — 14 ключей app_features.key (вердикт Б-8).
 * REZ-02/REZ-10: локальный литерал удалён — единственный носитель истины
 * `@anomaliya/types` (packages/types/src/features.ts + union в schema.types.ts),
 * эталон значений — миграция 0011 (INSERT INTO app_features). Прежние
 * ten_private_data / certificate_download_watermark / challenge_early_access /
 * investment_radar / profile_boost / second_business — коды plan_options, к
 * словарю фич отношения не имеют.
 */
export { FEATURE_KEYS } from '@anomaliya/types';
export type FeatureKey = SchemaFeatureKey;

/**
 * Канон SLA/режима чата — АРХ-25.
 * ВНИМАНИЕ (REZ-09): колонки `chat_mode` в `app_settings` НЕТ ни в DDL 0005b
 * (карточка app_settings канала 02a), ни в types. Значение режима поставляется
 * конфигом сборки OTA (eas channel / APP_VARIANT, АРХ-25), а НЕ из БД — см.
 * mapSettings в adapters/supabase/mappers.ts.
 */
export type ChatMode = 'realtime' | 'polling';

/** G2-перечень kyc_status карточки `profiles` 02a: none | in_progress | verified. */
export type KycStatus = 'none' | 'in_progress' | 'verified';

export interface Profile {
  id: UUID;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  /** REZ-11: union синхронизирован с каноном G2 (были pending/failed — их нет в CHECK). */
  kyc_status: KycStatus;
  onboarding_completed: boolean;
  is_premium_badge?: boolean;
}

export interface CommunityProfile {
  name: string;
  tagline: string;
  logo_url: string | null;
}

/** Медиа-элемент карточек `blog_posts.media` / `stories.media` (jsonb[] по канону 02a). */
export interface MediaRef {
  url: string;
  w?: number;
  h?: number;
}

export interface BlogPost {
  id: UUID;
  author_id: UUID;
  author_name: string;
  author_avatar_url: string | null;
  /** REZ-12: канон blog_posts — title + body (не text); media — массив jsonb (не image_url). */
  title: string | null;
  body: string;
  media: MediaRef[];
  /**
   * @deprecated производные от канона для UI-R0 (лента рендерит один текст и первую
   * картинку): text = [title + '\n' + body], image_url = media[0]?.url. Убрать после
   * миграции экранов на title/body/media.
   */
  text: string;
  /** @deprecated см. text — производное от media[0].url. */
  image_url: string | null;
  is_premium: boolean;
  status: 'draft' | 'published' | 'deleted';
  moderation_status: string;
  likes_count: number;
  comments_count: number;
  liked_by_me?: boolean;
  created_at: IsoDateTime;
}

export interface ChatSummary {
  id: UUID;
  type: 'direct' | 'group' | 'project' | 'contract' | 'support';
  title: string;
  last_message_text: string | null;
  last_message_at: IsoDateTime | null;
  unread_count: number;
  /** Плашка сделки для проектовых/контрактных чатов (ТЗ-E21-L06, один запрос при открытии). */
  pinned_entity?: { kind: 'project' | 'contract'; id: UUID; label: string } | null;
}

export interface ChatMessage {
  id: UUID;
  chat_id: UUID;
  sender_id: UUID | null;
  kind: 'text' | 'image' | 'system';
  /** REZ-12: канон messages.body (не text); read_by → delivery-статус считает маппер. */
  body: string | null;
  media_url: string | null;
  /** client-generated id для дедупликации эха WAL (АРХ-24) — канон messages.client_ref. */
  client_ref: string | null;
  read_by: UUID[];
  delivered_at: IsoDateTime | null;
  created_at: IsoDateTime;
  /**
   * @deprecated производные от канона для UI-R0: text = body; delivery выводится
   * маппером из delivered_at/read_by (канальной колонки delivery в messages нет);
   * client_id = client_ref ?? id. Убрать после миграции экранов на канонические поля.
   */
  text: string | null;
  /** @deprecated см. text — статус считается из delivered_at + read_by. */
  delivery: 'sending' | 'sent' | 'delivered' | 'read';
  /** @deprecated см. client_ref. */
  client_id: string;
}

/**
 * Одна строка вью v_user_access — единая точка истины isPremium/has_feature (G12).
 * REZ-09: состав строго по SELECT-листу вью из миграции 0011:
 * `user_id`, `is_premium`, `features` (jsonb массив ключей). Полей plan_code,
 * kyc_status, onboarding_completed, demo_premium_mode, feature_keys во вью НЕТ.
 */
export interface UserAccessRow {
  user_id: UUID;
  is_premium: boolean;
  features: FeatureKey[];
}

/**
 * Конфиг среды показа — строго по колонкам app_settings (DDL 0005b / карточка 02a):
 * demo_premium_mode, show_demo_panel, auto_moderate_listings, bot_replies_enabled,
 * season_starts_at. Колонки chat_mode и kyc_demo_delay в схеме ОТСУТСТВУЮТ (REZ-09):
 * режим чата даёт конфиг сборки (АРХ-25), задержка автоответа берётся из
 * bot_replies.delay_ms на стороне запроса/edge-функции.
 * demo_cron_enabled (REZ-29) здесь не отражён: колонка есть только в типе D2 без
 * подтверждения каналом 02a — UI её не читает до фиксации в журнале сшивки.
 */
export interface AppSettings {
  demo_premium_mode: boolean;
  show_demo_panel: boolean;
  auto_moderate_listings: boolean;
  bot_replies_enabled: boolean;
  /** REZ-40: канон timestamptz NOT NULL — был ложный `| null`. */
  season_starts_at: IsoDateTime;
}
