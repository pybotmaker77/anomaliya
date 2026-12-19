/**
 * Доменные типы слоя данных. Имена коллекций — канон ТЗ v2 модель данных (02a):
 * profiles, blog_posts, likes, comments, follows, chats, chat_members, messages,
 * entitlements, app_settings, projects, contracts, tens, ratings, events_calendar…
 * Типы — минимум для R0-каркаса; полная генерация типов из DDL — задача D2-01 (контракт
 * коллекций дни 1–2 Ф0), после неё эти интерфейсы заменяются сгенерированными.
 */

import type { FeatureKey as SchemaFeatureKey, PlanCode } from '@anomaliya/types';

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

/* ==================================================================== */
/* Доменные View-типы волн Ф1 — проекции для методов DataPort.          */
/* НЕ Row-типы: это подготовленные к рендеру проекции таблиц/вью схемы  */
/* (02a), зеркальные ext-модулям волны Ф1 (src/ext/*) — мок-адаптер     */
/* порта отдаёт те же данные, что ext-моки, чтобы экраны не мигали      */
/* при переключении экрана с прямого мока на порт.                      */
/* ==================================================================== */

/* ---------------- Календарь / События (E30) ---------------- */

/** Формат проведения события (зеркало ext/calendar.CalendarEventKind). */
export type CalendarEventKindView = 'offline' | 'online' | 'mixer';

/** Доменный RSVP текущего пользователя (зеркало ext/calendar.RsvpStatus). */
export type RsvpStatusView = 'invited' | 'accepted' | 'declined';

/**
 * Каноничное значение ответа участника для порта rsvpEvent:
 * CHECK event_participants.response ∈ invited | going | not_going (G2);
 * от порт-метода принимаются только осознанные ответы going / not_going.
 */
export type RsvpDecision = 'going' | 'not_going';

/** Участник события: строка event_participants + имя из profiles/users. */
export interface CalendarParticipantView {
  user_id: UUID;
  display_name: string;
  response: RsvpStatusView;
}

/** Событие дня: проекция events_calendar + участники + мой RSVP. */
export interface CalendarEventView {
  id: UUID;
  calendar_id: string;
  title: string;
  kind: CalendarEventKindView;
  starts_at: IsoDateTime;
  ends_at: IsoDateTime | null;
  all_day: boolean;
  location: string | null;
  description: string | null;
  project_id: UUID | null;
  /** events_calendar.cancelled_at != null. */
  cancelled: boolean;
  my_rsvp: RsvpStatusView;
  participants: CalendarParticipantView[];
}

/** Одна ячейка сетки месяца (включая добивку краями соседних месяцев). */
export interface CalendarDayView {
  /** Локальная дата 'YYYY-MM-DD'. */
  dateISO: string;
  inMonth: boolean;
  events: CalendarEventView[];
}

/** Месяц календаря для E30 (результат будущего RPC calendar_month). */
export interface CalendarMonthView {
  year: number;
  /** 1–12 (человекочисленная нумерация; НЕ Date.getMonth()). */
  month: number;
  /** Полная сетка недель (Пн…Вс). */
  days: CalendarDayView[];
  /** Плоский список событий месяца по starts_at. */
  dayEvents: CalendarEventView[];
}

/* ---------------- Комментарии ленты (E14) ---------------- */

/**
 * Комментарий к посту: comments +Join имени автора (profiles.display_name).
 * Статус removed в проекцию не попадает — маппер отсекает его на границе
 * (RLS политики comments, карточка 02a).
 */
export interface PostCommentView {
  id: UUID;
  post_id: UUID;
  author_id: UUID;
  author_name: string;
  author_avatar_url: string | null;
  /** Тред-ответ на другой комментарий (comments.parent_id). */
  parent_id: UUID | null;
  body: string;
  created_at: IsoDateTime;
}

/* ---------------- Биржа листингов (проекты / контракты) ---------------- */

/** Что выставлено на биржу: проект (projects) или контракт-займ (contracts). */
/// DDL 0017 CK_listings_kind.
export type ListingKindView = 'sell' | 'buy' | 'service';

/**
 * Доменный статус листинга — укрупнённая проекция статусов источников:
 * projects.status (draft/moderating/rejected/collecting/…) и
 * contracts.status + published_at → единая шкала витрины «Мои листинги».
 */
/// DDL 0017 CK_listings_status.
export type ListingStatusView = 'draft' | 'published' | 'closed';

/** Листинг в витрине «Мои листинги» (проекция projects | contracts). */
export interface ListingView {
  id: UUID;
  kind: ListingKindView;
  title: string;
  description: string;
  /** Цена/цель: projects.raise_amount либо contracts.amount (₽). */
  price: number;
  status: ListingStatusView;
  author_id: UUID;
  author_name: string;
  offers_count: number;
  created_at: IsoDateTime;
}

/** Черновик нового листинга для createListing (до прохождения модерации). */
export interface ListingDraft {
  title: string;
  kind: ListingKindView;
  description: string;
  price: number;
}

/** Статус оффера: CHECK contract_offers.status (G2). */
/// DDL 0017 CK_listing_offers_status.
export type ListingOfferStatusView = 'pending' | 'accepted' | 'declined';

/** Оффер на листинг: проекция contract_offers / project_participants(requested). */
export interface ListingOfferView {
  id: UUID;
  listing_id: UUID;
  bidder_id: UUID;
  bidder_name: string;
  /** offered amount: contract_offers.amount_offered / project_participants.amount (₽). */
  amount: number;
  message: string | null;
  status: ListingOfferStatusView;
  created_at: IsoDateTime;
  decided_at: IsoDateTime | null;
}

/* ---------------- Десятки / Рейтинг (E50/E51) ---------------- */

/** Период рейтинга: CHECK ratings.period (G2). */
export type LeaderboardPeriod = 'week' | 'month' | 'season';

/**
 * Строка лидерборда: ratings (субъект ten|clan) либо ten_members.personal_points
 * при запросе внутреннего рейтинга десятки (tenId задан → subject_type='user').
 */
export interface LeaderRowView {
  /** ratings.position (1-based). */
  position: number;
  subject_type: 'ten' | 'clan' | 'user';
  subject_id: UUID;
  name: string;
  /** tens.color / clans эмблема-цвет для аватара; для user — null. */
  color: string | null;
  total_points: number;
  /** ratings.breakdown (kind → очки) / пустой объект для user-строк. */
  breakdown: Record<string, number>;
}

/** Участник десятки: ten_members + Join профиля. */
export interface TenMemberView {
  user_id: UUID;
  display_name: string;
  role: 'member' | 'captain';
  personal_points: number;
  joined_at: IsoDateTime;
}

/** Карточка «моя десятка»: tens + состав участников + моя позиция. */
export interface TenDetailView {
  id: UUID;
  name: string;
  emblem_url: string | null;
  color: string;
  bio: string | null;
  /** tens.season_points. */
  season_points: number;
  captain_user_id: UUID | null;
  /** Рейтинговая позиция десятки сезона (ratings.subject_type='ten'), если есть. */
  season_position: number | null;
  members: TenMemberView[];
  /** Мои personal_points в ten_members. */
  my_personal_points: number;
}

/* ---------------- Подписки / Тарифы (E71/E72) ---------------- */

/** Активный тариф пользователя: проекция subscription_plans через entitlements. */
export interface SubscriptionPlanRefView {
  code: PlanCode;
  name: string;
  price_month: number;
  price_year: number | null;
  feature_keys: FeatureKey[];
}

/** Активная платная опция (plan_options через entitlement kind='plan_option'). */
export interface SubscriptionOptionView {
  code: string;
  name: string;
  price_month: number;
  feature_key: FeatureKey;
}

/** Витрина «Мои подписки»: базовый план + надстройки (entitlements active). */
export interface MySubscriptionsView {
  plan: SubscriptionPlanRefView | null;
  options: SubscriptionOptionView[];
  /** Окончание активного плана; null — бессрочно (start/demo). */
  expires_at: IsoDateTime | null;
  auto_renews: boolean;
}

/** Строка каталога тарифов: subscription_plans (active=true, публичная политика). */
export interface TariffPlanView {
  code: PlanCode;
  name: string;
  price_month: number;
  price_year: number | null;
  /** Человекочитаемые тезисы выгод (jsonb subscription_plans.features). */
  features: string[];
  feature_keys: FeatureKey[];
  highlight: boolean;
  sort_order: number;
}

/* ---------------- Знания / Сертификаты (E60/E64) ---------------- */

/* ---------------- Публикация поста (лента, blog_posts insert) ---------- */

/**
 * Вход `DataPort.createPost`: черновик публикации. Поля повторяют колонки
 * `blog_posts` (карточка 02a / schema.types.ts BlogPostsRow), которые клиент
 * вправе задать сам: body/title/is_premium/media. `media_urls` — уже загруженные
 * публичные URL бакета `media` (storage.uploadMedia вернул { path, url };
 * в БД пишется path, в порт приходит url для мгновенного превью).
 */
export interface CreatePostInput {
  body: string;
  title?: string;
  is_premium: boolean;
  /** Уже загруженные публичные URL (бакет media); порядок = порядок в карусели. */
  media_urls: string[];
}

/* ---------------- Статьи базы знаний (knowledge_articles) -------------- */

/**
 * Статья библиотеки знаний для порта (E90/E60): проекция Row-контракта
 * `kb_articles` из ext/knowledge (provisional; канон канала 02a —
 * knowledge_articles, перенос типов — задача D2). `body` — блок-массив
 * (структура как knowledge_articles.body: [{kind:'h'|'p', text}]).
 */
export interface KnowledgeArticleView {
  id: UUID;
  title: string;
  excerpt: string;
  /** Блоки текста статьи; каждый блок — плоский объект (kind/text). */
  body: readonly Record<string, unknown>[];
  is_premium: boolean;
  views: number;
  /** Оценку времени чтения даёт источник; null-колонка спроецирована в 0. */
  read_minutes: number;
  tags: readonly string[];
  /** Человекочитаемая метка категории (KB_CATEGORY_LABELS ext/knowledge). */
  category: string;
  created_at: IsoDateTime;
}

/** Мой сертификат: certificates + Join заголовка статьи knowledge_articles. */
export interface CertificateView {
  id: UUID;
  /** certificates.number — реестровый номер. */
  number: string;
  title: string;
  article_id: UUID;
  article_title: string;
  issued_at: IsoDateTime;
  /** Скачивание за деньги (feature certificate_paid_download гейтит is_paid). */
  is_paid: boolean;
  price: number | null;
  pdf_url: string | null;
  status: 'issued' | 'revoked';
}
