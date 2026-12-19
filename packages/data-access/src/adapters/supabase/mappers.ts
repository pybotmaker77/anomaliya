import type {AppSettings,
  BlogPost,
  ChatMessage,
  ChatSummary,
  CommunityProfile,
  KycStatus,
  MediaRef,
  Profile,
  UserAccessRow, ChatMode} from '../../types';

/* eslint-disable @typescript-eslint/no-explicit-any -- raw→domain маппинг изолирован в адаптере */

/**
 * REZ-11: нормализация kyc_status к G2-перечню карточки `profiles` 02a
 * ('none' | 'in_progress' | 'verified'). Неизвестное значение БД — явная ошибка в dev
 * (прежний маппер молча пропускал 'pending'/'failed', которых в CHECK нет).
 */
const KYC_VALUES: readonly KycStatus[] = ['none', 'in_progress', 'verified'];
function normKyc(raw: unknown): KycStatus {
  if (raw == null) return 'none';
  const v = String(raw);
  if ((KYC_VALUES as readonly string[]).includes(v)) return v as KycStatus;
  if (process.env.NODE_ENV !== 'production') {
    // Гейтинг KYC_REQUIRED (project_participate, contract_create) не должен
    // строиться на «тихой» ветке — падаем громко в dev, в prod откат к 'none'.
    throw new Error(`[mappers] неизвестный profiles.kyc_status из БД: ${v}`);
  }
  return 'none';
}

export function mapProfile(r: any): Profile {
  return {
    id: r.id,
    display_name: r.display_name ?? 'Без имени',
    avatar_url: r.avatar_url ?? null,
    bio: r.bio ?? null,
    kyc_status: normKyc(r.kyc_status),
    onboarding_completed: !!r.onboarding_completed,
  };
}

export function mapCommunity(r: any): CommunityProfile {
  return { name: r.name ?? 'АномалиЯ', tagline: r.tagline ?? '', logo_url: r.logo_url ?? null };
}

/** blog_posts.media — jsonb-массив по канону 02a; защищаемся от NULL/скаляра. */
function normMedia(raw: unknown): MediaRef[] {
  return Array.isArray(raw) ? (raw as MediaRef[]) : [];
}

export function mapPost(r: any): BlogPost {
  const media = normMedia(r.media);
  const title: string | null = r.title ?? null;
  const body: string = r.body ?? '';
  // Производные для UI-R0 (см. @deprecated в BlogPost): один текст + первая картинка.
  const text = title ? (body ? `${title}\n${body}` : title) : body;
  return {
    id: r.id,
    author_id: r.author_id,
    // Embed автора требует явного PostgREST-запроса `author:users(display_name,avatar_url)`
    // (REZ-12: фиксируется в контракте ленты; без embed будет undefined → дефолт).
    author_name: r.author?.display_name ?? '—',
    author_avatar_url: r.author?.avatar_url ?? null,
    title,
    body,
    media,
    text,
    image_url: media[0]?.url ?? null,
    is_premium: !!r.is_premium,
    status: r.status,
    moderation_status: r.moderation_status ?? 'approved_auto',
    likes_count: Number(r.likes_count ?? 0),
    comments_count: Number(r.comments_count ?? 0),
    liked_by_me: r.liked_by_me ?? undefined,
    created_at: r.created_at,
  };
}

/**
 * Чат-сводка. REZ-12/REZ-30: у `chats` НЕТ колонок last_message_text/unread_count —
 * контракт ленты обязан запрашивать агрегаты/embedded-строки PostgREST:
 *   ...messages(count), last:message!chat_id(body,created_at,...order(created_at.desc).limit(1))
 * Маппер читает ТОЛЬКО алиасы, возвращённые сервером, и канонический `pinned_context`
 * (jsonb `{kind,id,label}` у project/contract-чатов — ТЗ-E21-L06), а не константу null.
 */
export function mapChat(r: any): ChatSummary {
  let pinned: ChatSummary['pinned_entity'] = null;
  const pc = r.pinned_context;
  if (pc && typeof pc === 'object' && (pc.kind === 'project' || pc.kind === 'contract') && pc.id) {
    pinned = { kind: pc.kind, id: String(pc.id), label: String(pc.label ?? '') };
  }
  return {
    id: r.id,
    type: r.type,
    title: r.title ?? 'Чат',
    last_message_text: r.last?.body ?? r.last_message?.body ?? null,
    last_message_at: r.last?.created_at ?? r.last_message?.created_at ?? r.last_message_at ?? null,
    // Серверный алиас агрегата прочитанных/всех; при отсутствии — 0 (не выдумываем).
    unread_count: Number(r.unread_count ?? 0),
    pinned_entity: pinned,
  };
}

/**
 * Сообщение. REZ-12: канон messages — `body` (не text), `client_ref` (не client_id),
 * статуса доставки как колонки нет: delivery выводится из delivered_at + read_by.
 */
export function mapMessage(r: any, viewerId?: string): ChatMessage {
  const readBy: string[] = Array.isArray(r.read_by) ? r.read_by : [];
  let delivery: ChatMessage['delivery'] = 'sent';
  if (r.delivered_at) delivery = 'delivered';
  if (viewerId && readBy.includes(viewerId)) delivery = 'read';
  return {
    id: r.id,
    chat_id: r.chat_id,
    sender_id: r.sender_id ?? null,
    kind: r.kind ?? 'text',
    body: r.body ?? null,
    media_url: r.media_url ?? null,
    client_ref: r.client_ref ?? null,
    read_by: readBy,
    delivered_at: r.delivered_at ?? null,
    created_at: r.created_at,
    // @deprecated производные для UI-R0
    text: r.body ?? null,
    delivery,
    client_id: r.client_ref ?? r.id,
  };
}

/**
 * Строка вью v_user_access. REZ-09: SELECT-лист вью (миграция 0011) отдаёт ровно
 * `user_id`, `is_premium`, `features` (jsonb массив ключей). Прежние чтения
 * plan_code / kyc_status / onboarding_completed / demo_premium_mode / feature_keys —
 * колонок во вью нет, PostgREST отвечал 400. Демо-режим учитывается СЕРВЕРОМ внутри
 * вью (шаг demo_ok из app_settings.demo_premium_mode) и отдельно читается через
 * mapSettings; KYC/onboarding берутся из profiles (mapProfile).
 */
export function mapAccess(r: any): UserAccessRow {
  return {
    user_id: r.user_id,
    is_premium: !!r.is_premium,
    features: (Array.isArray(r.features) ? r.features : []) as UserAccessRow['features'],
  };
}

/**
 * Конфиг среды показа. REZ-09: строго по колонкам app_settings (DDL 0005b / карточка
 * 02a): demo_premium_mode, show_demo_panel, auto_moderate_listings,
 * bot_replies_enabled, season_starts_at. Колонки chat_mode и kyc_demo_delay в схеме
 * НЕТ — их чтение давало 400. Режим чата поставляется конфигом сборки (АРХ-25,
 * eas channel/APP_VARIANT) и приходит параметром `buildChatMode`; задержка автоответа
 * лежит в bot_replies.delay_ms (edge-функция), а не в app_settings.
 */
export function mapSettings(r: any, buildChatMode: ChatMode = 'realtime'): AppSettings {
  return {
    demo_premium_mode: !!r.demo_premium_mode,
    show_demo_panel: !!r.show_demo_panel,
    auto_moderate_listings: !!r.auto_moderate_listings,
    bot_replies_enabled: !!r.bot_replies_enabled,
    season_starts_at: r.season_starts_at ?? '',
    // Режим чата НЕ из БД (колонок нет) — из конфигурации OTA-канала сборки.
    chatModeFromBuild: buildChatMode,
  } as AppSettings & { chatModeFromBuild: ChatMode };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * R1 EXT: календарь / комментарии постов / листинги / лидерборд / десятка /
 * подписки и сертификаты. Чистые мапперы строка→view, без `any`.
 *
 * SINK: view-типы ниже — ЛОКАЛЬНЫЕ ЗЕРКАЛА: ../../types ещё не расширен
 * (параллельный агент расширяет DataPort). После интеграции перенести эти
 * имена в ../../types, здесь оставить импорт. СВЕРИТЬ ПОСЛЕ ИНТЕГРАЦИИ.
 * Raw*-интерфейсы — структурные зеркала Row-типов packages/types/schema.types.ts
 * и миграции 0017 (только выбираемые колонки); при появлении Database-generic
 * у SupabaseClient заменить их на Row-типы пакета @типов.
 * ═══════════════════════════════════════════════════════════════════════════ */

/** Явная валидация varchar+CHECK значений (G2), образец normKyc выше. */
function oneOf<T extends string>(allowed: readonly T[], raw: unknown, fallback: T, ctx: string): T {
  const v = String(raw ?? '');
  if ((allowed as readonly string[]).includes(v)) return v as T;
  if (process.env.NODE_ENV !== 'production') {
    throw new Error(`[mappers] неизвестное значение ${ctx} из БД: ${v}`);
  }
  return fallback;
}

/** numeric из PostgREST приходит строкой; приводим к числу защищённо. */
function num(raw: string | number | null | undefined, fallback = 0): number {
  if (raw == null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}
function numOrNull(raw: string | number | null | undefined): number | null {
  return raw == null ? null : num(raw, 0);
}

/* ── словари CHECK-значений (DDL 0017 / schema.types.ts) ─────────────────── */

export const LISTING_KINDS = ['sell', 'buy', 'service'] as const;
export type ListingKind = (typeof LISTING_KINDS)[number];
export const LISTING_STATUSES = ['draft', 'published', 'closed'] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];
export const LISTING_OFFER_STATUSES = ['pending', 'accepted', 'declined'] as const;
export type ListingOfferStatus = (typeof LISTING_OFFER_STATUSES)[number];
export const EVENT_TYPES = ['meeting', 'call', 'dinner', 'event', 'deadline', 'challenge'] as const;
export type CalendarEventType = (typeof EVENT_TYPES)[number];
export const EVENT_VISIBILITIES = ['private', 'public'] as const;
export type CalendarVisibility = (typeof EVENT_VISIBILITIES)[number];
export const EVENT_RESPONSES = ['invited', 'going', 'not_going'] as const;
export type EventResponse = (typeof EVENT_RESPONSES)[number];
/** Ответ участника для rsvpEvent: `invited` — серверное состояние, клиент его не отправляет. */
export type EventRsvpResponse = Extract<EventResponse, 'going' | 'not_going'>;
export const LEADERBOARD_PERIODS = ['week', 'month', 'season'] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];
export const ENTITLEMENT_KINDS = ['subscription_plan', 'plan_option', 'qualification', 'admin_grant', 'demo_mode'] as const;
export type EntitlementKind = (typeof ENTITLEMENT_KINDS)[number];
export const ENTITLEMENT_STATUSES = ['active', 'expired', 'revoked'] as const;
export type EntitlementStatus = (typeof ENTITLEMENT_STATUSES)[number];
export const ENTITLEMENT_GRANTORS = ['self_purchase', 'qualification', 'admin', 'demo_switch'] as const;
export type EntitlementGrantor = (typeof ENTITLEMENT_GRANTORS)[number];
export const PLAN_CODES = ['start', 'growth', 'syndicate'] as const;
export type PlanCodeValue = (typeof PLAN_CODES)[number];

/* ── raw-зеркала (колонки, которые реально запрашивает адаптер) ──────────── */

export interface RawEventParticipant {
  user_id: string;
  response: string;
  responded_at: string | null;
}
export interface RawCalendarEvent {
  id: string;
  owner_id: string;
  title: string;
  type: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  is_online: boolean;
  description: string | null;
  project_id: string | null;
  business_id: string | null;
  visibility: string;
  cancelled_at: string | null;
  created_at: string;
  participants?: RawEventParticipant[] | null;
}

export interface RawPostComment {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
}

export interface RawListing {
  id: string;
  business_id: string;
  kind: string;
  title: string;
  description: string | null;
  price: string | number | null;
  status: string;
  created_at: string;
  updated_at: string;
  business?: { id: string; name: string } | null;
}

export interface RawListingOffer {
  id: string;
  listing_id: string;
  bidder_user_id: string;
  amount_offered: string | number;
  message: string | null;
  status: string;
  decided_at: string | null;
  created_at: string;
  bidder?: { display_name: string; avatar_url: string | null } | null;
}

export interface RawRatingRow {
  period: string;
  subject_id: string;
  total_points: string | number;
  breakdown: Record<string, number> | null;
  position: string | number;
  computed_at: string;
  ten?: { id: string; name: string; emblem_url: string | null; color: string } | null;
}

export interface RawTenMembership {
  ten_id: string;
  user_id: string;
  joined_at: string;
  role: string;
  personal_points: number;
  ten?: { id: string; name: string; emblem_url: string | null; color: string; season_points: number } | null;
}

export interface RawEntitlementRow {
  id: string;
  user_id: string;
  kind: string;
  ref_id: string | null;
  feature_keys: string[] | null;
  status: string;
  starts_at: string;
  expires_at: string | null;
  granted_by: string;
  amount_snapshot: string | number | null;
  created_at: string;
}

export interface RawPlanRow {
  id: string;
  code: string;
  name: string;
  price_month: string | number;
  price_year: string | number | null;
  active: boolean;
  highlight: boolean;
  sort_order: number;
}

export interface RawCertificateRow {
  id: string;
  user_id: string;
  article_id: string;
  number: string;
  title: string;
  issued_at: string;
  is_paid: boolean;
  price: string | number | null;
  pdf_url: string | null;
  status: string;
}

/* ── view-типы (SINK: перенести в ../../types после интеграции) ──────────── */

export interface EventParticipantView {
  user_id: string;
  response: EventResponse;
  responded_at: string | null;
}

export interface CalendarEventView {
  id: string;
  owner_id: string;
  title: string;
  type: CalendarEventType;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  is_online: boolean;
  description: string | null;
  project_id: string | null;
  business_id: string | null;
  visibility: CalendarVisibility;
  cancelled_at: string | null;
  created_at: string;
  participants: EventParticipantView[];
}

export interface PostCommentView {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
}

export interface ListingView {
  id: string;
  business_id: string;
  business_name: string;
  kind: ListingKind;
  title: string;
  description: string | null;
  /** null — «цена договорная» (CK_listings_price допускает NULL). */
  price: number | null;
  status: ListingStatus;
  created_at: string;
  updated_at: string;
}

/** Черновик для createListing — ровно вставляемые колонки listings (0017). */
export interface ListingDraft {
  business_id: string;
  kind: ListingKind;
  title: string;
  description?: string | null;
  price?: number | null;
}

export interface ListingOfferView {
  id: string;
  listing_id: string;
  bidder_user_id: string;
  bidder_name: string;
  bidder_avatar_url: string | null;
  amount_offered: number;
  message: string | null;
  status: ListingOfferStatus;
  decided_at: string | null;
  created_at: string;
}

export interface LeaderboardEntryView {
  period: LeaderboardPeriod;
  ten_id: string;
  ten_name: string;
  ten_emblem_url: string | null;
  ten_color: string;
  total_points: number;
  breakdown: Record<string, number>;
  position: number;
  computed_at: string;
}

export interface MyTenView {
  ten_id: string;
  ten_name: string;
  emblem_url: string | null;
  color: string;
  season_points: number;
  role: 'member' | 'captain';
  joined_at: string;
  personal_points: number;
}

export interface SubscriptionView {
  id: string;
  kind: EntitlementKind;
  ref_id: string | null;
  feature_keys: string[];
  status: EntitlementStatus;
  starts_at: string;
  expires_at: string | null;
  granted_by: EntitlementGrantor;
  amount_snapshot: number | null;
  created_at: string;
  /** Тариф по ref_id при kind='subscription_plan'; null — план не подтянулся/другой kind. */
  plan: {
    code: PlanCodeValue;
    name: string;
    price_month: number;
    price_year: number | null;
  } | null;
}

/** Витрина тарифов (subscription_plans для tariffPlans). SINK: перенести в ../../types. */
export interface TariffPlanView {
  id: string;
  code: PlanCodeValue;
  name: string;
  price_month: number;
  price_year: number | null;
  highlight: boolean;
  sort_order: number;
}

export interface CertificateView {
  id: string;
  article_id: string;
  number: string;
  title: string;
  issued_at: string;
  is_paid: boolean;
  price: number | null;
  pdf_url: string | null;
  status: 'issued' | 'revoked';
}

export interface MySubscriptionsView {
  subscriptions: SubscriptionView[];
  certificates: CertificateView[];
}

/* ── мапперы ──────────────────────────────────────────────────────────────── */

export function mapCalendarEvent(r: RawCalendarEvent): CalendarEventView {
  const parts = Array.isArray(r.participants) ? r.participants : [];
  return {
    id: r.id,
    owner_id: r.owner_id,
    title: r.title,
    type: oneOf(EVENT_TYPES, r.type, 'event', 'events_calendar.type'),
    starts_at: r.starts_at,
    ends_at: r.ends_at ?? null,
    all_day: !!r.all_day,
    location: r.location ?? null,
    is_online: !!r.is_online,
    description: r.description ?? null,
    project_id: r.project_id ?? null,
    business_id: r.business_id ?? null,
    visibility: oneOf(EVENT_VISIBILITIES, r.visibility, 'private', 'events_calendar.visibility'),
    cancelled_at: r.cancelled_at ?? null,
    created_at: r.created_at,
    participants: parts.map((p): EventParticipantView => ({
      user_id: p.user_id,
      response: oneOf(EVENT_RESPONSES, p.response, 'invited', 'event_participants.response'),
      responded_at: p.responded_at ?? null,
    })),
  };
}

export function mapPostComment(r: RawPostComment): PostCommentView {
  return {
    id: r.id,
    post_id: r.post_id,
    user_id: r.user_id,
    body: r.body ?? '',
    created_at: r.created_at,
  };
}

export function mapListing(r: RawListing): ListingView {
  return {
    id: r.id,
    business_id: r.business_id,
    business_name: r.business?.name ?? '—',
    kind: oneOf(LISTING_KINDS, r.kind, 'sell', 'listings.kind'),
    title: r.title,
    description: r.description ?? null,
    price: numOrNull(r.price),
    status: oneOf(LISTING_STATUSES, r.status, 'draft', 'listings.status'),
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

export function mapListingOffer(r: RawListingOffer): ListingOfferView {
  return {
    id: r.id,
    listing_id: r.listing_id,
    bidder_user_id: r.bidder_user_id,
    bidder_name: r.bidder?.display_name ?? '—',
    bidder_avatar_url: r.bidder?.avatar_url ?? null,
    amount_offered: num(r.amount_offered),
    message: r.message ?? null,
    status: oneOf(LISTING_OFFER_STATUSES, r.status, 'pending', 'listing_offers.status'),
    decided_at: r.decided_at ?? null,
    created_at: r.created_at,
  };
}

export function mapLeaderboardEntry(r: RawRatingRow): LeaderboardEntryView {
  return {
    period: oneOf(LEADERBOARD_PERIODS, r.period, 'week', 'ratings.period'),
    ten_id: r.subject_id,
    ten_name: r.ten?.name ?? '—',
    ten_emblem_url: r.ten?.emblem_url ?? null,
    ten_color: r.ten?.color ?? '#000000',
    total_points: num(r.total_points),
    breakdown: r.breakdown && typeof r.breakdown === 'object' ? r.breakdown : {},
    position: num(r.position),
    computed_at: r.computed_at,
  };
}

export function mapMyTen(r: RawTenMembership): MyTenView {
  return {
    ten_id: r.ten_id,
    ten_name: r.ten?.name ?? 'Десятка',
    emblem_url: r.ten?.emblem_url ?? null,
    color: r.ten?.color ?? '#000000',
    season_points: num(r.ten?.season_points ?? 0),
    role: oneOf(['member', 'captain'] as const, r.role, 'member', 'ten_members.role'),
    joined_at: r.joined_at,
    personal_points: num(r.personal_points),
  };
}

export function mapSubscription(r: RawEntitlementRow, plan: RawPlanRow | null): SubscriptionView {
  return {
    id: r.id,
    kind: oneOf(ENTITLEMENT_KINDS, r.kind, 'admin_grant', 'entitlements.kind'),
    ref_id: r.ref_id ?? null,
    feature_keys: Array.isArray(r.feature_keys) ? r.feature_keys : [],
    status: oneOf(ENTITLEMENT_STATUSES, r.status, 'active', 'entitlements.status'),
    starts_at: r.starts_at,
    expires_at: r.expires_at ?? null,
    granted_by: oneOf(ENTITLEMENT_GRANTORS, r.granted_by, 'admin', 'entitlements.granted_by'),
    amount_snapshot: numOrNull(r.amount_snapshot),
    created_at: r.created_at,
    plan: plan
      ? {
          code: oneOf(PLAN_CODES, plan.code, 'start', 'subscription_plans.code'),
          name: plan.name,
          price_month: num(plan.price_month),
          price_year: numOrNull(plan.price_year),
        }
      : null,
  };
}

export function mapCertificate(r: RawCertificateRow): CertificateView {
  return {
    id: r.id,
    article_id: r.article_id,
    number: r.number,
    title: r.title,
    issued_at: r.issued_at,
    is_paid: !!r.is_paid,
    price: numOrNull(r.price),
    pdf_url: r.pdf_url ?? null,
    status: oneOf(['issued', 'revoked'] as const, r.status, 'issued', 'certificates.status'),
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * BLOG-CREATE / KNOWLEDGE (контракт параллельного агента DataPort:
 * createPost / knowledgeArticles / knowledgeArticleById).
 *
 * SINK: KnowledgeArticleView и CreatePostInput — ЛОКАЛЬНЫЕ ЗЕРКАЛА ожидаемых
 * имён из ../../types (параллельный агент их туда добавляет). После мержа
 * заменить зеркала на импорт из ../../types и СВЕРИТЬ поля.
 * RawKnowledgeArticle — структурное зеркало KnowledgeArticlesRow
 * (packages/types/src/schema.types.ts) + embed knowledge_sections.
 * ВНИМАНИЕ: у knowledge_sections НЕТ колонки slug (проверено по
 * KnowledgeSectionsRow: title, cover_url, description, sort_order + RowBase) —
 * «категория» фильтрается по knowledge_sections.title; СВЕРИТЬ ПОСЛЕ МЕРЖА.
 * ═══════════════════════════════════════════════════════════════════════════ */

export const KNOWLEDGE_KINDS = ['article', 'course', 'test'] as const;
export type KnowledgeArticleKind = (typeof KNOWLEDGE_KINDS)[number];

/** Блок контента статьи: элементы jsonb-массива body (в Row-типе — Record<string, JsonValue>). */
export type KnowledgeBlock = Record<string, unknown>;

/** Строка knowledge_articles + embed секции (только выбираемые адаптером колонки). */
export interface RawKnowledgeArticle {
  id: string;
  section_id: string;
  kind: string;
  title: string;
  cover_url: string | null;
  body: unknown;
  read_minutes: string | number | null;
  is_premium: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  section?: { id: string; title: string; sort_order: number } | null;
}

/** View статьи базы знаний. SINK: перенести в ../../types после мержа. */
export interface KnowledgeArticleView {
  id: string;
  section_id: string;
  /** Заголовок секции; он же ключ «категории» (колонки slug в схеме нет — см. шапку блока). */
  section_title: string;
  kind: KnowledgeArticleKind;
  title: string;
  cover_url: string | null;
  /** jsonb body — всегда массив блоков; скаляр/NULL нормализуем в [] (как normMedia). */
  body: KnowledgeBlock[];
  read_minutes: number | null;
  is_premium: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

/** Вход createPost. SINK: перенести в ../../types после мержа. */
export interface CreatePostInput {
  body: string;
  title?: string | null;
  is_premium: boolean;
  media_urls: string[];
}

export function mapKnowledgeArticle(r: RawKnowledgeArticle): KnowledgeArticleView {
  const body: KnowledgeBlock[] = Array.isArray(r.body) ? (r.body as KnowledgeBlock[]) : [];
  return {
    id: r.id,
    section_id: r.section_id,
    section_title: r.section?.title ?? '—',
    kind: oneOf(KNOWLEDGE_KINDS, r.kind, 'article', 'knowledge_articles.kind'),
    title: r.title,
    cover_url: r.cover_url ?? null,
    body,
    read_minutes: numOrNull(r.read_minutes),
    is_premium: !!r.is_premium,
    sort_order: num(r.sort_order),
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}
