import type {
  AppSettings,
  BlogPost,
  CalendarMonthView,
  CertificateView,
  ChatMessage,
  ChatSummary,
  CommunityProfile,
  CreatePostInput,
  KnowledgeArticleView,
  LeaderboardPeriod,
  LeaderRowView,
  ListingDraft,
  ListingOfferView,
  ListingStatusView,
  ListingView,
  MySubscriptionsView,
  PostCommentView,
  Profile,
  RsvpDecision,
  TariffPlanView,
  TenDetailView,
  UUID,
  UserAccessRow,
} from './types';

/** Единый формат ошибки слоя (АРХ-26: различаем «нет прав» / «нет данных» / сеть). */
export type DataErrorKind = 'network' | 'server' | 'rls_denied' | 'config';

export interface DataError {
  kind: DataErrorKind;
  /** code из JSON-payload Postgres 42501 (ARX-26), если это RLS/RPC-отказ. */
  code?: string;
  reason?: string;
  featureKey?: string;
  actionHint?: string;
  message: string;
}

export function isRlsDenied(e: unknown): e is DataError & { kind: 'rls_denied' } {
  return typeof e === 'object' && e !== null && (e as DataError).kind === 'rls_denied';
}

/** Пагинация «загрузить ещё» (G-8: без автодогрузки бесконечным скроллом на показе). */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * Порт доступа к данным — единственная граница между UI и BaaS (документ 04 §2.5:
 * замена Supabase = переписать адаптер, экраны не знают о существовании Supabase).
 * Все методы возвращают доменные типы; ошибки нормализуются в DataError.
 */
export interface AuthPort {
  /** Вход демо-кодом/паролем по телефону-как-email (итог auth-спайка, АРХ-20). */
  signInWithDemoCode(phone: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  currentUser(): Promise<{ id: UUID } | null>;
}

export interface DataPort {
  readonly auth: AuthPort;

  communityProfile(): Promise<CommunityProfile>;
  profile(userId: UUID): Promise<Profile>;

  /** Лента рекомендаций E10: посты + гейтинг post_locked(p) решается на клиенте по entitlement. */
  feed(cursor?: string | null, limit?: number): Promise<Page<BlogPost>>;
  postById(id: UUID): Promise<BlogPost>;
  toggleLike(postId: UUID, liked: boolean): Promise<void>;

  /**
   * Опубликовать пост и вернуть сохранённую проекцию (E11/E12, «Что нового»).
   * Источник: INSERT `blog_posts` (author_id = auth.uid(), body/title/is_premium,
   * media = jsonb-массив {url} из input.media_urls — URL уже загружены в бакет
   * `media` через storage.uploadMedia, повторная загрузка здесь не делается);
   * id — клиентский uuid (канон идемпотентности REZ-04), status='published',
   * moderation_status решает auto_moderate_listings/app_settings.
   * Возвращает тот же объект, что отдаст ближайший feed() (общий источник данных).
   */
  createPost(input: CreatePostInput): Promise<BlogPost>;

  chats(): Promise<ChatSummary[]>;
  messages(chatId: UUID, before?: string | null, limit?: number): Promise<Page<ChatMessage>>;
  sendMessage(chatId: UUID, clientId: string, text: string): Promise<ChatMessage>;
  markRead(chatId: UUID): Promise<void>;

  /** Единая точка истины гейтинга: одна строка v_user_access (АРХ-22). */
  userAccess(): Promise<UserAccessRow>;
  appSettings(): Promise<AppSettings>;

  /** Подписка на изменения v_user_access+app_settings (реактивность гейтинга ≤2 с). */
  subscribeUserAccess(onChange: (row: UserAccessRow | null) => void): () => void;
  subscribeAppSettings(onChange: (s: AppSettings | null) => void): () => void;

  /** Сетевой probe для net_ok (02b §0.2): последний успешный запрос ≤ 15 с. */
  networkProbe(): Promise<boolean>;

  /* ================================================================ */
  /* Домены волн Ф1 (календарь, комментарии, биржа, десятки,            */
  /* подписки, знания). Контракт зафиксирован для сшивки: экраны        */
  /* переходят с прямых ext-модулей на порт без смены возвращаемых      */
  /* типов; адаптер Supabase реализует те же сигнатуры поверх RPC/таблиц*/
  /* (указаны в JSDoc каждого метода).                                  */
  /* ================================================================ */

  /**
   * Календарь: сетка месяца + плоский список событий (экран E30).
   * Будущий источник: RPC `calendar_month(year, month)` (SELECT из
   * events_calendar + event_participants c RLS-фильтром видимости),
   * карточки 02a `events_calendar` / `event_participants`.
   * @param year полный год (2026)
   * @param month 1–12 (человекочисленная нумерация)
   */
  getCalendarMonth(year: number, month: number): Promise<CalendarMonthView>;

  /**
   * RSVP текущего пользователя на событие (E30).
   * Будущий источник: UPSERT `event_participants` (PK event_id+user_id) со
   * значением response ∈ going | not_going (CHECK G2); идемпотентен.
   * @param status каноничный ответ схемы: 'going' | 'not_going'
   */
  rsvpEvent(eventId: UUID, status: RsvpDecision): Promise<void>;

  /**
   * Комментарии поста по возрастанию created_at (E14, ТЗ-E14-L0x).
   * Будущий источник: SELECT `comments` WHERE post_id = postId AND
   * status = 'active' + Join profiles.display_name (политика comments, 02a).
   */
  postComments(postId: UUID): Promise<PostCommentView[]>;

  /**
   * Добавить комментарий к посту; возвращает сохранённую проекцию
   * (клиентский uuid в PK id — канон идемпотентности как у blog_posts, REZ-04).
   * Будущий источник: INSERT `comments` (post_id, author_id=auth.uid(), body).
   */
  addPostComment(postId: UUID, body: string): Promise<PostCommentView>;

  /**
   * Витрина «Мои листинги»: проекты автора (projects) и контракты
   * (contracts.is_public) в единой проекции ListingView.
   * Будущий источник: SELECT `projects` + `contracts` WHERE author/borrower =
   * auth.uid() (@param status — необязательная фильтрация по доменному статусу).
   */
  myListings(status?: ListingStatusView): Promise<ListingView[]>;

  /**
   * Создать листинг из черновика; возвращается проекция со статусом
   * 'draft'/'moderating' (auto_moderate_listings из app_settings решает путь).
   * Будущий источник: RPC `create_listing(draft)` → INSERT `projects`
   * (kind='project') либо `contracts` (kind='contract', is_public=true) +
   * запись в moderation_queue.
   */
  createListing(draft: ListingDraft): Promise<ListingView>;

  /**
   * Офферы на мой листинг (для решения автора).
   * Будущий источник: SELECT `contract_offers` (kind='contract') либо
   * `project_participants` WHERE status='requested' (kind='project')
   * WHERE listing owner = auth.uid().
   */
  listingOffers(listingId: UUID): Promise<ListingOfferView[]>;

  /**
   * Принять/отклонить оффер автором листинга; отклонение последнего
   * pending не меняет статус листинга, принятие переводит остальные в
   * 'rejected' (ON OFFER_ALREADY_ACCEPTED — машинный код §15.1).
   * Будущий источник: RPC `decide_offer(offer_id, accept)` → UPDATE
   * `contract_offers.status/decided_at` (+ переход contracts.status).
   */
  decideOffer(offerId: UUID, accept: boolean): Promise<void>;

  /**
   * Лидерборд: рейтинг десят/кланов за период; при tenId — внутренний
   * рейтинг участников десятки (ten_members.personal_points).
   * Будущий источник: SELECT `ratings` WHERE period = :period
   * [AND subject_type='ten' AND subject_id = :tenId] ORDER BY position;
   * feature rating_analytics гейтит breakdown (матрица 02d).
   */
  leaderboard(period: LeaderboardPeriod, tenId?: UUID): Promise<LeaderRowView[]>;

  /**
   * Карточка «моя десятка» (E50/E51); null — пользователь не состоит ни в
   * одной активной десятке (ten_members.left_at IS NULL).
   * Будущий источник: RPC `my_ten()` → tens + ten_members + ratings(season).
   */
  myTen(): Promise<TenDetailView | null>;

  /**
   * Витрина «Мои подписки» (E71): активный план + платные опции из
   * entitlements со status='active'.
   * Будущий источник: RPC `my_subscriptions()` → entitlements + Join
   * subscription_plans / plan_options.
   */
  mySubscriptions(): Promise<MySubscriptionsView>;

  /**
   * Каталог тарифов для экрана выбора (E72); только active=true,
   * сортировка sort_order (публичная политика subscription_plans, 02a).
   */
  tariffPlans(): Promise<TariffPlanView[]>;

  /**
   * Мои сертификаты (E64): certificates пользователя с Join заголовков
   * knowledge_articles; выдача за money-гейтом certificate_paid_download
   * решается UI по entitlement, здесь — только данные.
   * Будущий источник: SELECT `certificates` WHERE user_id = auth.uid().
   */
  myCertificates(): Promise<CertificateView[]>;

  /**
   * Список статей базы знаний (E90), отсортирован по популярности (views desc,
   * как в ext-моке); при category !== null и !== undefined — фильтр по
   * машинному коду категории ('finance' | 'marketing' | 'legal' | 'scaling',
   * словарь KbCategoryCode). Источник: SELECT `knowledge_articles`
   * (+ knowledge_sections для метки категории); в моке — делегирование в
   * ext/knowledge.getArticles() с перепроецированием
   * KbArticlesRow → KnowledgeArticleView.
   * @param category машинный код категории либо null/undefined — без фильтра.
   */
  knowledgeArticles(category?: string | null): Promise<KnowledgeArticleView[]>;

  /**
   * Статья знаний по id; null — если не найдена (E60/E90 детальные экраны).
   * Источник: SELECT `knowledge_articles` WHERE id = :id; в моке —
   * делегирование в ext/knowledge.getArticleById(). Гейтинг is_premium
   * (feature knowledge_premium_article) решает UI по entitlement.
   */
  knowledgeArticleById(id: string): Promise<KnowledgeArticleView | null>;
}
