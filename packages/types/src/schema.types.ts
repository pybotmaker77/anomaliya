/**
 * АномалиЯ — типы схем Postgres/Supabase (сгенерировано по канону ТЗ-АН1v2-DDL, 02a).
 * ВЛАДЕЛЕЦ ТИПОВ: разработчик D2. Не править вручную без миграции.
 * 57 таблиц + views v_user_access / v_business_finance / v_test_questions. G2: enum = varchar+CHECK → union-типы ниже.
 * Timestamp'ы — ISO-строки на границе PostgREST.
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };

/** Словарь гейтинга 02d §3.2.C0.2 — ровно 14 ключей (G12, вердикт Б-8). Синхронизирован с app_features.key. */
export type FeatureKey =
  | 'premium_content'
  | 'project_financials'
  | 'project_private_chat'
  | 'project_documents_premium'
  | 'contract_full_terms'
  | 'project_participate'
  | 'contract_create'
  | 'ten_private_stats'
  | 'rating_analytics'
  | 'certificate_paid_download'
  | 'business_finance'
  | 'profile_finance_blocks'
  | 'search_advanced_filters'
  | 'knowledge_premium_article';

export type ContractStatus = 'draft' | 'proposed' | 'signed' | 'active' | 'completed' | 'overdue';

/** Роли пользователей (G2: varchar[] + CHECK role_set <@ ARRAY['R1'..'R6']). */
export type UserRole = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6';

/** Коды тарифов (subscription_plans.code). */
export type PlanCode = 'start' | 'growth' | 'syndicate';

/** G0: служебные поля каждой таблицы.  */
export interface RowBase {
  id: string;
  created_at: string;
  updated_at: string;
  is_seed: boolean;
}

/** Таблица `users` (ТЗ-АН1v2-DDL). */
export interface UsersRow extends RowBase {
  phone: string;
  display_name: string;
  avatar_url: string | null;
  role_set: UserRole[];
  status: 'active' | 'blocked';
  blocked_reason: string | null;
  last_seen_at: string | null;
  deleted_at: string | null;
}

/** Таблица `profiles` (ТЗ-АН1v2-DDL). */
export interface ProfilesRow extends RowBase {
  user_id: string;
  bio: string;
  city: string | null;
  gender: 'm' | 'f' | 'na';
  direction: string | null;
  interests: string[];
  links: JsonValue;
  onboarding_completed: boolean;
  onboarding_step: number;
  kyc_status: 'none' | 'in_progress' | 'verified';
  kyc_steps: Record<string, JsonValue>;
  kyc_provider_ref: string | null;
  verified_at: string | null;
  feed_filter_presets: Record<string, JsonValue>;
  notification_prefs: Record<string, JsonValue>;
  privacy: Record<string, JsonValue>;
}

/** Таблица `kyc_verification_steps` (ТЗ-АН1v2-DDL). */
export interface KycVerificationStepsRow extends RowBase {
  user_id: string;
  step_code: 'passport' | 'photo' | 'selfie' | 'system';
  sort_order: number;
  status: 'none' | 'in_progress' | 'passed';
  started_at: string | null;
  passed_at: string | null;
}

/** Таблица `auth_login_events` (ТЗ-АН1v2-DDL). */
export interface AuthLoginEventsRow extends RowBase {
  user_id: string | null;
  phone_attempted: string;
  outcome: 'success' | 'wrong_code' | 'new_user' | 'blocked_denied';
  method: 'code' | 'demo_preset';
  at: string;
}

/** Таблица `community_profile` (ТЗ-АН1v2-DDL). */
export interface CommunityProfileRow extends RowBase {
  single_row_guard: boolean;
  name: string;
  tagline: string;
  logo_url: string | null;
  theme_overrides: Record<string, JsonValue>;
  support_chat_id: string | null;
  legal_disclaimer_invest: string;
}

/** Таблица `subscription_plans` (ТЗ-АН1v2-DDL). */
export interface SubscriptionPlansRow extends RowBase {
  code: 'start' | 'growth' | 'syndicate';
  name: string;
  price_month: number;
  price_year: number | null;
  features: JsonValue[];
  feature_keys: string[];
  highlight: boolean;
  sort_order: number;
  active: boolean;
}

/** Таблица `plan_options` (ТЗ-АН1v2-DDL). */
export interface PlanOptionsRow extends RowBase {
  code: 'invest_radar' | 'boosted_profile' | 'second_business' | 'early_challenges';
  name: string;
  price_month: number;
  feature_key: FeatureKey;
  available_in: PlanCode[];
  active: boolean;
  sort_order: number;
}

/** Таблица `app_features` (ТЗ-АН1v2-DDL). */
export interface AppFeaturesRow extends RowBase {
  key: FeatureKey;
  title: string;
  benefit_text: string;
  lock_variant: 'lock-card' | 'lock-banner' | 'lock-inline' | 'lock-blur-feed' | 'lock-empty';
  target_screen: 'E71' | 'E72' | 'E02';
  alt_target_screen: string | null;
  kyc_required: boolean;
  membership_only: boolean;
  screen_hint: string | null;
  active: boolean;
}

/** Таблица `entitlements` (ТЗ-АН1v2-DDL). */
export interface EntitlementsRow extends RowBase {
  user_id: string;
  kind: 'subscription_plan' | 'plan_option' | 'qualification' | 'admin_grant' | 'demo_mode';
  ref_id: string | null;
  feature_keys: string[];
  status: 'active' | 'expired' | 'revoked';
  starts_at: string;
  expires_at: string | null;
  granted_by: 'self_purchase' | 'qualification' | 'admin' | 'demo_switch';
  amount_snapshot: number | null;
  revoked_at: string | null;
}

/** Таблица `subscription_changes` (ТЗ-АН1v2-DDL). */
export interface SubscriptionChangesRow extends RowBase {
  user_id: string;
  action: 'subscribe' | 'change_plan' | 'cancel' | 'add_option' | 'remove_option' | 'admin_grant' | 'revoke' | 'demo_reset';
  from_plan_code: string | null;
  to_plan_code: string | null;
  option_code: string | null;
  entitlement_id: string | null;
  actor_id: string | null;
  at: string;
}

/** Таблица `blog_posts` (ТЗ-АН1v2-DDL). */
export interface BlogPostsRow extends RowBase {
  /** Клиентский дедуп-ключ публикации (миграция 0016, REZ-04). Канон идемпотентности ТЗ-E14-L07 — клиентский uuid в PK id; колонка до вердикта архитектора (Журнал сшивки 02a). */
  id_client: string;
  author_id: string;
  business_id: string | null;
  project_id: string | null;
  kind: 'post' | 'announcement';
  title: string | null;
  body: string;
  media: Array<{ url: string; w?: number; h?: number }>;
  is_premium: boolean;
  status: 'draft' | 'published' | 'deleted';
  deleted_at: string | null;
  moderation_status: 'pending_ai' | 'approved_auto' | 'approved_human' | 'flagged_ai' | 'removed';
  ai_verdict: JsonValue | null;
  moderation_reason: string | null;
  likes_count: number;
  comments_count: number;
  edited_at: string | null;
  published_at: string | null;
}

/** Таблица `comments` (ТЗ-АН1v2-DDL). */
export interface CommentsRow extends RowBase {
  post_id: string;
  author_id: string;
  parent_id: string | null;
  body: string;
  status: 'active' | 'removed';
  removed_reason: string | null;
}

/** Таблица `likes` (ТЗ-АН1v2-DDL). */
export interface LikesRow extends RowBase {
  post_id: string;
  user_id: string;
}

/** Таблица `stories` (ТЗ-АН1v2-DDL). */
export interface StoriesRow extends RowBase {
  author_id: string;
  media: { url: string; w?: number; h?: number };
  expires_at: string;
  views_count: number;
}

/** Таблица `follows` (ТЗ-АН1v2-DDL). */
export interface FollowsRow extends RowBase {
  follower_id: string;
  target_type: 'user' | 'project';
  target_id: string;
}

/** Таблица `reports` (ТЗ-АН1v2-DDL). */
export interface ReportsRow extends RowBase {
  reporter_id: string;
  target_type: 'post' | 'comment' | 'user' | 'subscription';
  target_id: string;
  reason_code: 'spam' | 'misleading' | 'rules_violation' | 'other';
  comment: string | null;
  status: 'open' | 'reviewing' | 'resolved_keep' | 'resolved_removed' | 'archived';
  resolved_by: string | null;
  resolved_at: string | null;
}

/** Таблица `chats` (ТЗ-АН1v2-DDL). */
export interface ChatsRow extends RowBase {
  type: 'direct' | 'group' | 'project' | 'contract' | 'support';
  title: string | null;
  avatar_url: string | null;
  linked_project_id: string | null;
  linked_contract_id: string | null;
  visibility: 'open' | 'closed';
  pinned_context: Record<string, JsonValue>;
  created_by: string | null;
  last_message_at: string | null;
}

/** Таблица `chat_members` (ТЗ-АН1v2-DDL). */
export interface ChatMembersRow extends RowBase {
  chat_id: string;
  user_id: string;
  role: 'member' | 'admin';
  joined_at: string;
  muted_until: string | null;
}

/** Таблица `messages` (ТЗ-АН1v2-DDL). */
export interface MessagesRow extends RowBase {
  chat_id: string;
  sender_id: string | null;
  kind: 'text' | 'image' | 'system';
  body: string | null;
  media_url: string | null;
  system_payload: Record<string, JsonValue>;
  read_by: string[];
  delivered_at: string | null;
  client_ref: string | null;
}

/** Таблица `bot_replies` (ТЗ-АН1v2-DDL). */
export interface BotRepliesRow extends RowBase {
  pattern_hint: string | null;
  reply_text: string;
  delay_ms: number;
  scope: 'any' | 'direct' | 'support';
  active: boolean;
}

/** Таблица `events_calendar` (ТЗ-АН1v2-DDL). */
export interface EventsCalendarRow extends RowBase {
  owner_id: string;
  title: string;
  type: 'meeting' | 'call' | 'dinner' | 'event' | 'deadline' | 'challenge';
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  is_online: boolean;
  description: string | null;
  project_id: string | null;
  business_id: string | null;
  visibility: 'private' | 'public';
  cancelled_at: string | null;
}

/** Таблица `event_participants` (ТЗ-АН1v2-DDL). */
export interface EventParticipantsRow extends RowBase {
  event_id: string;
  user_id: string;
  response: 'invited' | 'going' | 'not_going';
  responded_at: string | null;
}

/** Таблица `notifications` (ТЗ-АН1v2-DDL). */
export interface NotificationsRow extends RowBase {
  user_id: string;
  type: 'like' | 'comment' | 'message' | 'challenge' | 'application' | 'broadcast' | 'kyc' | 'moderation';
  payload: Record<string, JsonValue> & { deep_link: string };
  read_at: string | null;
  actor_id: string | null;
}

/** Таблица `moderation_queue` (ТЗ-АН1v2-DDL). */
export interface ModerationQueueRow extends RowBase {
  item_type: 'post' | 'comment' | 'listing_project' | 'listing_contract' | 'report';
  item_id: string;
  source: 'manual' | 'ai' | 'report';
  status: 'pending' | 'approved' | 'removed' | 'returned' | 'approved_auto';
  ai_verdict: JsonValue | null;
  reviewer_id: string | null;
  decision_note: string | null;
  decided_at: string | null;
}

/** Таблица `moderation_log` (ТЗ-АН1v2-DDL). */
export interface ModerationLogRow extends RowBase {
  actor_id: string;
  action: 'approve' | 'remove' | 'return' | 'restore' | 'approve_auto' | 'report_resolve';
  item_type: 'post' | 'comment' | 'listing_project' | 'listing_contract' | 'report' | 'user_block';
  item_id: string;
  reason: string | null;
}

/** Таблица `app_settings` (ТЗ-АН1v2-DDL; chat_mode/demo_cron_enabled — миграция 0016, АРХ-21/АРХ-28, REZ-09/REZ-29). */
export interface AppSettingsRow extends RowBase {
  single_row_guard: boolean;
  demo_premium_mode: boolean;
  show_demo_panel: boolean;
  auto_moderate_listings: boolean;
  bot_replies_enabled: boolean;
  season_starts_at: string;
  /** Тумблер АРХ-21 (миграция 0016): 'realtime' | 'polling'. */
  chat_mode: 'realtime' | 'polling';
  /** Флаг фонового продления seeded-правок, АРХ-28 (миграция 0016). */
  demo_cron_enabled: boolean;
  updated_by: string | null;
}

/** Таблица `view_events` (ТЗ-АН1v2-DDL). */
export interface ViewEventsRow extends RowBase {
  user_id: string | null;
  screen: string;
  at: string;
}

/** Таблица `businesses` (ТЗ-АН1v2-DDL). */
export interface BusinessesRow extends RowBase {
  owner_id: string;
  name: string;
  industry: 'ho.reca' | 'retail' | 'it' | 'production' | 'construction' | 'education' | 'services' | 'finance' | 'logistics' | 'other';
  city: string | null;
  stage: 'idea' | 'u1m' | '1_10m' | 'over_10m';
  description: string | null;
  finance: Record<string, JsonValue>;
  logo_url: string | null;
  site_url: string | null;
  tg_url: string | null;
  project_id: string | null;
}

/** Таблица `projects` (ТЗ-АН1v2-DDL). */
export interface ProjectsRow extends RowBase {
  author_id: string;
  business_id: string | null;
  title: string;
  cover_url: string | null;
  description: string;
  sector: string;
  raise_amount: number;
  raised_amount: number;
  min_ticket: number;
  term_months: number;
  expected_return_pct: number | null;
  risks: string[];
  collateral: string | null;
  slots_total: number;
  status: 'draft' | 'moderating' | 'rejected' | 'collecting' | 'funded' | 'running' | 'completed';
  reject_reason: string | null;
  listed_at: string | null;
}

/** Таблица `project_metrics` (ТЗ-АН1v2-DDL). */
export interface ProjectMetricsRow extends RowBase {
  project_id: string;
  name: string;
  plan: string | null;
  fact: string | null;
  sort_order: number;
}

/** Таблица `project_events` (ТЗ-АН1v2-DDL). */
export interface ProjectEventsRow extends RowBase {
  project_id: string;
  event_type: 'status' | 'milestone' | 'funding' | 'participant' | 'blog';
  title: string;
  detail: string | null;
  event_date: string;
  delta_json: Record<string, JsonValue>;
}

/** Таблица `project_participants` (ТЗ-АН1v2-DDL). */
export interface ProjectParticipantsRow extends RowBase {
  project_id: string;
  user_id: string;
  role: 'author' | 'investor' | 'partner';
  amount: number;
  share_pct: number | null;
  status: 'requested' | 'approved' | 'signed' | 'topped_up' | 'exited' | 'declined' | 'withdrawn';
  decision_note: string | null;
  decided_by: string | null;
  decided_at: string | null;
  signed_at: string | null;
}

/** Таблица `project_documents` (ТЗ-АН1v2-DDL). */
export interface ProjectDocumentsRow extends RowBase {
  project_id: string;
  doc_type: 'offer' | 'agreement' | 'appendix' | 'report' | 'other';
  title: string;
  file_url: string;
  size_bytes: number | null;
  is_premium: boolean;
  for_user_id: string | null;
}

/** Таблица `contracts` (ТЗ-АН1v2-DDL). */
export interface ContractsRow extends RowBase {
  code: string;
  borrower_id: string;
  lender_id: string | null;
  guarantor_id: string | null;
  amount: number;
  term_days: number;
  rate_pct: number;
  overpay: number;
  total_due: number;
  schedule: 'end_of_term' | 'monthly';
  purpose: string;
  conditions: string | null;
  collateral_type: 'none' | 'surety' | 'pledge' | 'personal';
  collateral_detail: string | null;
  due_date: string;
  status: 'draft' | 'proposed' | 'signed' | 'active' | 'completed' | 'overdue';
  is_public: boolean;
  signed_at_borrower: string | null;
  signed_at_lender: string | null;
  borrower_rating: number | null;
  published_at: string | null;
}

/** Таблица `contract_offers` (ТЗ-АН1v2-DDL). */
export interface ContractOffersRow extends RowBase {
  contract_id: string;
  lender_id: string;
  amount_offered: number;
  message: string | null;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  decided_at: string | null;
}

/** Таблица `contract_events` (ТЗ-АН1v2-DDL). */
export interface ContractEventsRow extends RowBase {
  contract_id: string;
  from_status: ContractStatus | null;
  to_status: ContractStatus;
  actor_id: string | null;
  note: string | null;
  event_date: string;
}

/** Таблица `contract_documents` (ТЗ-АН1v2-DDL). */
export interface ContractDocumentsRow extends RowBase {
  contract_id: string;
  doc_type: 'loan_agreement' | 'receipt' | 'act' | 'other';
  title: string;
  file_url: string;
  version: number;
  generated_at: string;
  quality_flag: 'partial_names' | null;
  watermark: 'project_draft' | null;
}

/** Таблица `tens` (ТЗ-АН1v2-DDL). */
export interface TensRow extends RowBase {
  name: string;
  emblem_url: string | null;
  color: string;
  clan_id: string | null;
  bio: string | null;
  season_points: number;
  metrics: Record<string, JsonValue>;
  is_private_stats: boolean;
  captain_user_id: string | null;
}

/** Таблица `clans` (ТЗ-АН1v2-DDL). */
export interface ClansRow extends RowBase {
  name: string;
  emblem_url: string | null;
  points: number;
}

/** Таблица `ten_members` (ТЗ-АН1v2-DDL). */
export interface TenMembersRow extends RowBase {
  ten_id: string;
  user_id: string;
  joined_at: string;
  left_at: string | null;
  personal_points: number;
  role: 'member' | 'captain';
}

/** Таблица `ten_invites` (ТЗ-АН1v2-DDL). */
export interface TenInvitesRow extends RowBase {
  ten_id: string;
  from_user_id: string;
  to_user_id: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  expires_at: string;
  responded_at: string | null;
}

/** Таблица `ten_events` (ТЗ-АН1v2-DDL). */
export interface TenEventsRow extends RowBase {
  ten_id: string;
  kind: 'deal' | 'learning' | 'challenge' | 'member_join' | 'member_leave' | 'rating_move';
  title: string;
  points_delta: number | null;
  user_id: string | null;
  event_date: string;
}

/** Таблица `challenges` (ТЗ-АН1v2-DDL). */
export interface ChallengesRow extends RowBase {
  title: string;
  description: string;
  rules: JsonValue[];
  starts_at: string;
  ends_at: string;
  scoring: Record<string, number>;
  prize: string | null;
  status: 'upcoming' | 'active' | 'finished';
  scope: 'ten' | 'clan';
}

/** Таблица `challenge_progress` (ТЗ-АН1v2-DDL). */
export interface ChallengeProgressRow extends RowBase {
  challenge_id: string;
  ten_id: string;
  user_id: string | null;
  points: number;
}

/** Таблица `ratings` (ТЗ-АН1v2-DDL). */
export interface RatingsRow extends RowBase {
  period: 'week' | 'month' | 'season';
  subject_type: 'ten' | 'clan';
  subject_id: string;
  total_points: number;
  breakdown: Record<string, number>;
  position: number;
  computed_at: string;
}

/** Таблица `awards` (ТЗ-АН1v2-DDL). */
export interface AwardsRow extends RowBase {
  season: string;
  place: number;
  subject_type: 'ten' | 'clan';
  subject_id: string;
  prize_title: string;
}

/** Таблица `knowledge_sections` (ТЗ-АН1v2-DDL). */
export interface KnowledgeSectionsRow extends RowBase {
  title: string;
  cover_url: string | null;
  description: string | null;
  sort_order: number;
}

/** Таблица `knowledge_articles` (ТЗ-АН1v2-DDL). */
export interface KnowledgeArticlesRow extends RowBase {
  section_id: string;
  kind: 'article' | 'course' | 'test';
  title: string;
  cover_url: string | null;
  body: Array<Record<string, JsonValue>>;
  read_minutes: number | null;
  is_premium: boolean;
  qualification_requirement_id: string | null;
  pass_threshold_pct: number;
  sort_order: number;
}

/** Таблица `article_progress` (ТЗ-АН1v2-DDL). */
export interface ArticleProgressRow extends RowBase {
  article_id: string;
  user_id: string;
  progress_pct: number;
  completed_at: string | null;
}

/** Таблица `test_questions` (ТЗ-АН1v2-DDL). */
export interface TestQuestionsRow extends RowBase {
  article_id: string;
  question: string;
  options: string[];
  correct_index: number;
  sort_order: number;
}

/** Таблица `test_attempts` (ТЗ-АН1v2-DDL). */
export interface TestAttemptsRow extends RowBase {
  test_id: string;
  user_id: string;
  score_pct: number;
  passed: boolean;
  answers: Record<string, number>;
  attempted_at: string;
}

/** Таблица `qualifications` (ТЗ-АН1v2-DDL). */
export interface QualificationsRow extends RowBase {
  code: 'investor_basic' | 'investor_loans' | 'project_author' | 'community_moderator';
  name: string;
  description: string | null;
  requires_qualification_id: string | null;
  alt_paid_plan: string | null;
  feature_keys: string[];
  sort_order: number;
}

/** Таблица `qualification_requirements` (ТЗ-АН1v2-DDL). */
export interface QualificationRequirementsRow extends RowBase {
  qualification_id: string;
  type: 'course' | 'test' | 'document' | 'payment';
  ref_id: string | null;
  label: string;
  sort_order: number;
}

/** Таблица `qualification_progress` (ТЗ-АН1v2-DDL). */
export interface QualificationProgressRow extends RowBase {
  user_id: string;
  requirement_id: string;
  status: 'todo' | 'done';
  score: number | null;
  completed_at: string | null;
}

/** Таблица `certificates` (ТЗ-АН1v2-DDL). */
export interface CertificatesRow extends RowBase {
  user_id: string;
  article_id: string;
  number: string;
  title: string;
  issued_at: string;
  is_paid: boolean;
  price: number | null;
  pdf_url: string | null;
  status: 'issued' | 'revoked';
}

/** Таблица `payments_demo` (ТЗ-АН1v2-DDL). */
export interface PaymentsDemoRow extends RowBase {
  user_id: string;
  plan_code: string | null;
  option_code: string | null;
  period: 'month' | 'year' | 'option';
  amount: number;
  status: 'simulated' | 'failed';
  simulated_at: string;
}

/** Таблица `audit_log` (ТЗ-АН1v2-DDL). */
export interface AuditLogRow extends RowBase {
  actor_id: string | null;
  action: 'demo_mode_on' | 'demo_mode_off' | 'manual_points' | 'admin_grant' | 'env_reset' | 'user_block' | 'admin_login_denied';
  payload: Record<string, JsonValue>;
}

/** View v_user_access — единая точка истины isPremium/features (G12/АРХ-07). */
export interface VUserAccessRow {
  user_id: string;
  is_premium: boolean;
  features: FeatureKey[];
}

/** View v_business_finance — гейтинг business_finance (матрица 04 §2.4). */
export interface VBusinessFinanceRow {
  id: string;
  name: string;
  finance: Record<string, JsonValue>;
}

/** View v_test_questions — вопросы теста без correct_index (ТЗ-БЕЗ-05). */
export interface VTestQuestionsRow {
  id: string;
  article_id: string;
  question: string;
  options: string[];
  sort_order: number;
}

/** Карта «таблица → row» для supabase-js / data-access порта (РИСК-07). */
export interface DatabaseTables {
  users: UsersRow;
  profiles: ProfilesRow;
  kyc_verification_steps: KycVerificationStepsRow;
  auth_login_events: AuthLoginEventsRow;
  community_profile: CommunityProfileRow;
  subscription_plans: SubscriptionPlansRow;
  plan_options: PlanOptionsRow;
  app_features: AppFeaturesRow;
  entitlements: EntitlementsRow;
  subscription_changes: SubscriptionChangesRow;
  blog_posts: BlogPostsRow;
  comments: CommentsRow;
  likes: LikesRow;
  stories: StoriesRow;
  follows: FollowsRow;
  reports: ReportsRow;
  chats: ChatsRow;
  chat_members: ChatMembersRow;
  messages: MessagesRow;
  bot_replies: BotRepliesRow;
  events_calendar: EventsCalendarRow;
  event_participants: EventParticipantsRow;
  notifications: NotificationsRow;
  moderation_queue: ModerationQueueRow;
  moderation_log: ModerationLogRow;
  app_settings: AppSettingsRow;
  view_events: ViewEventsRow;
  businesses: BusinessesRow;
  projects: ProjectsRow;
  project_metrics: ProjectMetricsRow;
  project_events: ProjectEventsRow;
  project_participants: ProjectParticipantsRow;
  project_documents: ProjectDocumentsRow;
  contracts: ContractsRow;
  contract_offers: ContractOffersRow;
  contract_events: ContractEventsRow;
  contract_documents: ContractDocumentsRow;
  tens: TensRow;
  clans: ClansRow;
  ten_members: TenMembersRow;
  ten_invites: TenInvitesRow;
  ten_events: TenEventsRow;
  challenges: ChallengesRow;
  challenge_progress: ChallengeProgressRow;
  ratings: RatingsRow;
  awards: AwardsRow;
  knowledge_sections: KnowledgeSectionsRow;
  knowledge_articles: KnowledgeArticlesRow;
  article_progress: ArticleProgressRow;
  test_questions: TestQuestionsRow;
  test_attempts: TestAttemptsRow;
  qualifications: QualificationsRow;
  qualification_requirements: QualificationRequirementsRow;
  qualification_progress: QualificationProgressRow;
  certificates: CertificatesRow;
  payments_demo: PaymentsDemoRow;
  audit_log: AuditLogRow;
  v_user_access: VUserAccessRow;
  v_business_finance: VBusinessFinanceRow;
  v_test_questions: VTestQuestionsRow;
}

export type TableName = keyof DatabaseTables;

/** Машинные коды отказов (§15.1) — контракт негативных ТК и rls-probe. */
export type FailureCode =
  | 'INVALID_STATUS_VALUE' | 'TEN_FULL' | 'ALREADY_IN_TEN' | 'DUP_PARTICIPANT' | 'SLOTS_FULL'
  | 'RAISE_EXCEEDED' | 'GATE_LOCKED' | 'KYC_REQUIRED' | 'MIN_TICKET' | 'SHARE_OVERFLOW'
  | 'NO_LENDER' | 'GUARANTOR_REQUIRED' | 'OFFER_ALREADY_ACCEPTED' | 'REQ_REF_MISMATCH'
  | 'ENTITLEMENT_INVALID' | 'REF_TARGET_MISSING' | 'FEATURE_KEY_UNKNOWN' | 'CHALLENGE_SLOT_BUSY'
  | 'PROGRESS_READONLY' | 'POINTS_DELTA_LIMIT' | 'OFFER_WITHDRAWN_LOCKED' | 'FILE_TOO_LARGE'
  | 'TEN_NAME_TAKEN' | 'RLS_DENIED' | 'FORBIDDEN_TRANSITION';

/** ARX-26 payload отказа RLS/RPC. */
export interface RlsDenyPayload {
  code: 'RLS_DENIED';
  reason: 'kyc_required' | 'not_participant' | 'entitlement_locked' | 'wrong_role' | 'own_only' | 'protected_column';
  feature_key?: FeatureKey;
  action_hint?: string;
}
