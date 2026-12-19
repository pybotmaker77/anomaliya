import { supabase, isSupabaseConfigured } from './client';

export { isSupabaseConfigured };
import {
  mapAccess,
  mapCalendarEvent,
  mapCertificate,
  mapChat,
  mapCommunity,
  mapKnowledgeArticle,
  mapLeaderboardEntry,
  mapListing,
  mapListingOffer,
  mapMessage,
  mapMyTen,
  mapPost,
  mapPostComment,
  mapProfile,
  mapSettings,
  mapSubscription,
  mapTariffPlan,
} from './mappers';
import { normalizeError } from '../../errors';
import type {
  CalendarEventView,
  CertificateView,
  CreatePostInput,
  EventRsvpResponse,
  KnowledgeArticleView,
  LeaderboardEntryView,
  LeaderboardPeriod,
  ListingDraft,
  ListingOfferView,
  ListingStatus,
  ListingView,
  MySubscriptionsView,
  MyTenView,
  PostCommentView,
  RawCalendarEvent,
  RawCertificateRow,
  RawEntitlementRow,
  RawKnowledgeArticle,
  RawListing,
  RawListingOffer,
  RawPlanRow,
  RawPostComment,
  RawRatingRow,
  RawTenMembership,
  TariffPlanView,
} from './mappers';
import type { AuthPort, DataPort, Page } from '../../port';
import type { AppSettings, BlogPost, UUID, UserAccessRow } from '../../types';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Сетевой probe для предиката net_ok (02b §0.2): HEAD-запрос лёгкого view. */
let lastOkAt = 0;
async function probe(): Promise<boolean> {
  try {
    const { error } = await supabase().from('view_events').select('id', { head: true, count: 'exact' }).limit(1);
    if (!error) lastOkAt = Date.now();
    return !error;
  } catch {
    return false;
  }
}

const auth: AuthPort = {
  /**
   * Демо-вход (итог auth-спайка, АРХ-20): телефон нормализуем в псевдо-email
   * `<digits>@demo.anomaliya.app`, пароль = демо-код. Реальный SMS-OTP — Этап 2.
   * Контракт refresh/session фиксируется здесь: supabase-js autoRefreshToken +
   * подписка onAuthStateChange в RealtimeProvider.
   */
  async signInWithDemoCode(phone, code) {
    const pseudoEmail = `${phone.replace(/\D/g, '')}@demo.anomaliya.app`;
    const { error } = await supabase().auth.signInWithPassword({ email: pseudoEmail, password: code });
    if (error) throw normalizeError(error);
  },
  async signOut() {
    await supabase().auth.signOut();
  },
  async currentUser() {
    const { data } = await supabase().auth.getUser();
    return data.user ? { id: data.user.id } : null;
  },
};

export function createSupabaseDataPort(): DataPort {
  return {
    auth,

    async communityProfile() {
      try {
        const { data, error } = await supabase().from('community_profile').select('*').eq('single_row_guard', true).maybeSingle();
        if (error) throw error;
        return mapCommunity(data);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async profile(userId: UUID) {
      try {
        const { data, error } = await supabase().from('profiles').select('*').eq('id', userId).single();
        if (error) throw error;
        return mapProfile(data);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async feed(cursor, limit = 20): Promise<Page<any>> {
      try {
        let q = supabase()
          .from('blog_posts')
          .select('*, author:profiles(id, display_name, avatar_url)')
          .eq('status', 'published')
          .in('moderation_status', ['approved_auto', 'approved_human'])
          .order('created_at', { ascending: false })
          .limit(limit);
        if (cursor) q = q.lt('created_at', cursor);
        const { data, error } = await q;
        if (error) throw error;
        const items = (data ?? []).map(mapPost);
        return { items, nextCursor: items.length === limit ? items[items.length - 1]!.created_at : null };
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async postById(id: UUID) {
      try {
        const { data, error } = await supabase()
          .from('blog_posts')
          .select('*, author:profiles(id, display_name, avatar_url)')
          .eq('id', id)
          .single();
        if (error) throw error;
        return mapPost(data);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async toggleLike(postId: UUID, liked: boolean) {
      try {
        const sb = supabase();
        const { data: meData } = await sb.auth.getUser();
        const uid = meData.user?.id;
        if (!uid) throw new Error('no-session');
        if (liked) {
          const { error } = await sb.from('likes').delete().eq('post_id', postId).eq('user_id', uid);
          if (error) throw error;
        } else {
          const { error } = await sb.from('likes').insert({ post_id: postId, user_id: uid });
          if (error) throw error;
        }
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async chats() {
      try {
        // Витрина R0: чаты участника с последним сообщением; плашка сделки — отдельным
        // запросом при открытии диалога (ТЗ-E21-L06), здесь null.
        const { data, error } = await supabase()
          .from('chats')
          .select('*, last_message:messages!chats_last_message_id_fkey(id, text, created_at)')
          .order('last_message_at', { ascending: false });
        if (error) throw error;
        return (data ?? []).map(mapChat);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async messages(chatId: UUID, before, limit = 50): Promise<Page<any>> {
      try {
        let q = supabase()
          .from('messages')
          .select('*')
          .eq('chat_id', chatId)
          .order('created_at', { ascending: false })
          .limit(limit);
        if (before) q = q.lt('created_at', before);
        const { data, error } = await q;
        if (error) throw error;
        const items = (data ?? []).map((r) => mapMessage(r)).reverse();
        return { items, nextCursor: items.length === limit ? items[0]!.created_at : null };
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async sendMessage(chatId: UUID, clientId: string, text: string) {
      try {
        const { data, error } = await supabase()
          .from('messages')
          .insert({ chat_id: chatId, body: text, client_ref: clientId, kind: 'text' })
          .select()
          .single();
        if (error) throw error;
        return mapMessage(data);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async markRead(chatId: UUID) {
      try {
        // Серверная отметка прочтения — RPC в контракте D2-01; R0: no-op с меткой времени.
        void chatId;
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async userAccess(): Promise<UserAccessRow> {
      try {
        const { data, error } = await supabase().from('v_user_access').select('*').maybeSingle();
        if (error) throw error;
        if (!data) throw Object.assign(new Error('RLS_DENIED'), { code: '42501' });
        return mapAccess(data);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async appSettings(): Promise<AppSettings> {
      try {
        const { data, error } = await supabase().from('app_settings').select('*').eq('single_row_guard', true).single();
        if (error) throw error;
        return mapSettings(data);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    subscribeUserAccess(onChange) {
      const channel = supabase()
        .channel('entitlements-root')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'entitlements' }, () => {
          void this.userAccess().then((r) => onChange(r)).catch(() => onChange(null));
        })
        .subscribe();
      return () => {
        void supabase().removeChannel(channel);
      };
    },

    subscribeAppSettings(onChange) {
      const channel = supabase()
        .channel('app-settings-root')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, (payload) => {
          onChange(payload.new ? mapSettings(payload.new) : null);
        })
        .subscribe();
      return () => {
        void supabase().removeChannel(channel);
      };
    },

    /* ═════════════════════════════════════════════════════════════════════
     * R1 EXT (контракт параллельного агента, расширяющего DataPort).
     * SINK: сигнатуры ниже — зеркало ожидаемого расширения интерфейса DataPort
     * в ../../port; view-типы импортированы из ./mappers (локальные зеркала),
     * после интеграции — import из ../../types. СВЕРИТЬ ПОСЛЕ ИНТЕГРАЦИИ.
     * ═════════════════════════════════════════════════════════════════════ */

    /**
     * Календарь за месяц: events_calendar + embed участников event_participants.
     * Границы месяца считаем UTC-полурежимами от локальных year/month (00:00:00Z …
     * 23:59:59.999Z последней даты) — часовые пояса экранов нормализует UI.
     */
    async getCalendarMonth(year: number, month: number): Promise<CalendarEventView[]> {
      try {
        const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0)).toISOString();
        const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)).toISOString();
        const { data, error } = await supabase()
          .from('events_calendar')
          .select(
            `id, owner_id, title, type, starts_at, ends_at, all_day, location, is_online,
             description, project_id, business_id, visibility, cancelled_at, created_at,
             participants:event_participants(user_id, response, responded_at)`,
          )
          .gte('starts_at', start)
          .lte('starts_at', end)
          .is('cancelled_at', null)
          .order('starts_at', { ascending: true });
        if (error) throw error;
        return (data as unknown as RawCalendarEvent[] ?? []).map(mapCalendarEvent);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** RSVP на событие — серверный RPC event_rsvp(p_event_id, p_response). */
    async rsvpEvent(eventId: UUID, status: EventRsvpResponse): Promise<void> {
      try {
        const { error } = await supabase().rpc('event_rsvp', { p_event_id: eventId, p_response: status });
        if (error) throw error;
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** Комментарии поста. Таблица post_comments (id, post_id, user_id, body, created_at). */
    async postComments(postId: UUID): Promise<PostCommentView[]> {
      try {
        const { data, error } = await supabase()
          .from('post_comments')
          .select('id, post_id, user_id, body, created_at')
          .eq('post_id', postId)
          .order('created_at', { ascending: true });
        if (error) throw error;
        return ((data as unknown as RawPostComment[] ?? [])).map(mapPostComment);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** Добавление комментария — серверный RPC post_comment_add(p_post_id, p_body). */
    async addPostComment(postId: UUID, body: string): Promise<void> {
      try {
        const { error } = await supabase().rpc('post_comment_add', { p_post_id: postId, p_body: body });
        if (error) throw error;
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /**
     * Листинги своих бизнесов (listings, миграция 0017). Статус фильтра опционален;
     * владелец бизнеса определяет RLS pol_listings_select + запрос через businesses
     * владельца — здесь только колонки и порядок.
     */
    async myListings(status?: ListingStatus): Promise<ListingView[]> {
      try {
        let q = supabase()
          .from('listings')
          .select('id, business_id, kind, title, description, price, status, created_at, updated_at, business:businesses(id, name)')
          .order('created_at', { ascending: false });
        if (status) q = q.eq('status', status);
        const { data, error } = await q;
        if (error) throw error;
        return ((data as unknown as RawListing[] ?? [])).map(mapListing);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** Создание объявления (черновик → INSERT listings; переходы статуса ведёт RPC). */
    async createListing(draft: ListingDraft): Promise<ListingView> {
      try {
        const { data, error } = await supabase()
          .from('listings')
          .insert({
            business_id: draft.business_id,
            kind: draft.kind,
            title: draft.title,
            description: draft.description ?? null,
            price: draft.price ?? null,
          })
          .select('id, business_id, kind, title, description, price, status, created_at, updated_at, business:businesses(id, name)')
          .single();
        if (error) throw error;
        return mapListing(data as unknown as RawListing);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** Оферты на объявление (listing_offers, 0017) с автором-покупателем. */
    async listingOffers(listingId: UUID): Promise<ListingOfferView[]> {
      try {
        const { data, error } = await supabase()
          .from('listing_offers')
          .select('id, listing_id, bidder_user_id, amount_offered, message, status, decided_at, created_at, bidder:users(display_name, avatar_url)')
          .eq('listing_id', listingId)
          .order('created_at', { ascending: false });
        if (error) throw error;
        return ((data as unknown as RawListingOffer[] ?? [])).map(mapListingOffer);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** Решение по оферте — серверный RPC listing_offer_decide(p_offer_id, p_accept). */
    async decideOffer(offerId: UUID, accept: boolean): Promise<void> {
      try {
        const { error } = await supabase().rpc('listing_offer_decide', { p_offer_id: offerId, p_accept: accept });
        if (error) throw error;
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /**
     * Лидерборд десятки: ratings(subject_type='ten') + tens. Период обязателен,
     * tenId — фильтр «позиция вокруг моей десятки» (вызывающий сам берёт myTen()).
     * ВАЖНО для SQL-агента: у ratings.subject_id НЕТ FK на tens (полиморфный
     * subject_type), поэтому PostgREST-embed невозможен — читаем двумя запросами
     * и склеиваем по subject_id. Если появится вью v_leaderboard или FK — свести к embed.
     */
    async leaderboard(period: LeaderboardPeriod, tenId?: UUID): Promise<LeaderboardEntryView[]> {
      try {
        const sb = supabase();
        let q = sb
          .from('ratings')
          .select('period, subject_id, total_points, breakdown, position, computed_at')
          .eq('period', period)
          .eq('subject_type', 'ten')
          .order('position', { ascending: true });
        if (tenId) q = q.eq('subject_id', tenId);
        const { data, error } = await q;
        if (error) throw error;
        const rows = (data as unknown as RawRatingRow[] | null) ?? [];
        const tenIds = [...new Set(rows.map((r) => r.subject_id))];
        let tenById = new Map<string, NonNullable<RawRatingRow['ten']>>();
        if (tenIds.length > 0) {
          const { data: tensData, error: tensErr } = await sb
            .from('tens')
            .select('id, name, emblem_url, color')
            .in('id', tenIds);
          if (tensErr) throw tensErr;
          tenById = new Map(((tensData as unknown as Array<{ id: string; name: string; emblem_url: string | null; color: string }> | null) ?? []).map((t) => [t.id, t]));
        }
        return rows.map((r) => mapLeaderboardEntry({ ...r, ten: tenById.get(r.subject_id) ?? null }));
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** Моя действующая десятка: ten_members WHERE user_id=auth.uid() AND left_at IS NULL + tens. */
    async myTen(): Promise<MyTenView | null> {
      try {
        const { data: meData } = await supabase().auth.getUser();
        const uid = meData.user?.id;
        if (!uid) return null;
        const { data, error } = await supabase()
          .from('ten_members')
          .select('ten_id, user_id, joined_at, role, personal_points, ten:tens(id, name, emblem_url, color, season_points)')
          .eq('user_id', uid)
          .is('left_at', null)
          .maybeSingle();
        if (error) throw error;
        return data ? mapMyTen(data as unknown as RawTenMembership) : null;
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /**
     * Подписка + сертификаты одним снимком экрана «Моя подписка»:
     * entitlements (свои активные) c догрузкой subscription_plans по ref_id для
     * kind='subscription_plan', и certificates пользователя.
     */
    async mySubscriptions(): Promise<MySubscriptionsView> {
      try {
        const { data: meData } = await supabase().auth.getUser();
        const uid = meData.user?.id;
        if (!uid) throw new Error('no-session');
        const sb = supabase();
        const [{ data: entData, error: entErr }, { data: certData, error: certErr }] = await Promise.all([
          sb.from('entitlements')
            .select('id, user_id, kind, ref_id, feature_keys, status, starts_at, expires_at, granted_by, amount_snapshot, created_at')
            .eq('user_id', uid)
            .in('status', ['active', 'expired'])
            .order('starts_at', { ascending: false }),
          sb.from('certificates')
            .select('id, user_id, article_id, number, title, issued_at, is_paid, price, pdf_url, status')
            .eq('user_id', uid)
            .eq('status', 'issued')
            .order('issued_at', { ascending: false }),
        ]);
        if (entErr) throw entErr;
        if (certErr) throw certErr;
        const rows = (entData as unknown as RawEntitlementRow[] ?? []);
        // Догружаем тарифы одним запросом по ref_id (N+1 не делаем).
        const planIds = [...new Set(rows.filter((r) => r.kind === 'subscription_plan' && r.ref_id).map((r) => r.ref_id as string))];
        let planById = new Map<string, RawPlanRow>();
        if (planIds.length > 0) {
          const { data: planData, error: planErr } = await sb
            .from('subscription_plans')
            .select('id, code, name, price_month, price_year, active, highlight, sort_order')
            .in('id', planIds);
          if (planErr) throw planErr;
          planById = new Map(((planData as unknown as RawPlanRow[] ?? [])).map((p) => [p.id, p]));
        }
        return {
          subscriptions: rows.map((r) => mapSubscription(r, r.kind === 'subscription_plan' && r.ref_id ? planById.get(r.ref_id) ?? null : null)),
          certificates: (certData as unknown as RawCertificateRow[] ?? []).map(mapCertificate),
        };
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** Витрина тарифов: активные subscription_plans по sort_order. */
    async tariffPlans(): Promise<TariffPlanView[]> {
      try {
        const { data, error } = await supabase()
          .from('subscription_plans')
          .select('id, code, name, price_month, price_year, active, highlight, sort_order')
          .eq('active', true)
          .order('sort_order', { ascending: true });
        if (error) throw error;
        return ((data as unknown as RawPlanRow[] ?? [])).map(mapTariffPlan);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /**
     * Только сертификаты пользователя (E73). SINK: article_title не догружается
     * (нет подтверждённого FK на статьи в этом запросе) — экран его не рендерит;
     * при появлении view — добавить embed.
     */
    async myCertificates(): Promise<CertificateView[]> {
      try {
        const { data: meData } = await supabase().auth.getUser();
        const uid = meData.user?.id;
        if (!uid) throw new Error('no-session');
        const { data, error } = await supabase()
          .from('certificates')
          .select('id, user_id, article_id, number, title, issued_at, is_paid, price, pdf_url, status')
          .eq('user_id', uid)
          .order('issued_at', { ascending: false });
        if (error) throw error;
        return ((data as unknown as RawCertificateRow[] ?? [])).map((r) => ({ ...mapCertificate(r), article_title: '' }));
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /* ═════════════════════════════════════════════════════════════════════
     * BLOG-CREATE / KNOWLEDGE (контракт параллельного агента DataPort).
     * SINK: имена createPost/knowledgeArticles/knowledgeArticleById и типы
     * CreatePostInput/KnowledgeArticleView — зеркало ожидаемого расширения
     * DataPort; view-типы сейчас импортированы из ./mappers (локальные
     * зеркала), после мержа — import из ../../types. СВЕРИТЬ ПОСЛЕ МЕРЖА.
     * ═════════════════════════════════════════════════════════════════════ */

    /**
     * Создание поста: INSERT blog_posts (колонки по BlogPostsRow, schema.types.ts).
     * author_id — из текущей сессии auth (паттерн toggleLike/myTen: getUser → uid),
     * строка возвращается тем же `.select` с embed автора (лента/postById используют
     * `author:profiles(id, display_name, avatar_url)` — та же форма).
     * media_urls ложимся в существующую jsonb-колонку `media` элементом {url}
     * (форма элемента по BlogPostsRow.media: {url, w?, h?}); отдельной таблицы
     * media в схеме нет. status: 'draft' — конвенция createListing (0017:
     * черновик создаётся INSERT'ом, переходы ведёт серверный RPC); опубликование
     * — за RPC/модерацией. id_client не заполняем: колонка «до вердикта
     * архитектора» (REZ-04), канон идемпотентности ещё не зафиксирован — DB-default.
     * kind='post' (не 'announcement'), published_at/moderation — серверные.
     */
    async createPost(input: CreatePostInput): Promise<BlogPost> {
      try {
        const sb = supabase();
        const { data: meData } = await sb.auth.getUser();
        const uid = meData.user?.id;
        if (!uid) throw new Error('no-session');
        const { data, error } = await sb
          .from('blog_posts')
          .insert({
            author_id: uid,
            kind: 'post',
            title: input.title ?? null,
            body: input.body,
            media: (input.media_urls ?? []).map((url) => ({ url })),
            is_premium: !!input.is_premium,
            status: 'draft',
          })
          .select('*, author:profiles(id, display_name, avatar_url)')
          .single();
        if (error) throw error;
        return mapPost(data);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /**
     * Статьи базы знаний: knowledge_articles + inner-embed секции
     * (колонки по KnowledgeArticlesRow/KnowledgeSectionsRow). `category` —
     * фильтр по секции. ВАЖНО: у knowledge_sections НЕТ колонки slug
     * (KnowledgeSectionsRow: title, cover_url, description, sort_order) —
     * категория сопоставляется с knowledge_sections.title; СВЕРИТЬ ПОСЛЕ МЕРЖА
     * (если параллельный агент имел в виду slug — нужна миграция либо маппинг
     * slug→title на вызывающей стороне).
     */
    async knowledgeArticles(category?: string): Promise<KnowledgeArticleView[]> {
      try {
        let q = supabase()
          .from('knowledge_articles')
          .select(
            `id, section_id, kind, title, cover_url, body, read_minutes, is_premium,
             sort_order, created_at, updated_at,
             section:knowledge_sections!inner(id, title, sort_order)`,
          )
          .order('sort_order', { ascending: true });
        if (category) q = q.eq('section.title', category);
        const { data, error } = await q;
        if (error) throw error;
        return ((data as unknown as RawKnowledgeArticle[] ?? [])).map(mapKnowledgeArticle);
      } catch (e) {
        throw normalizeError(e);
      }
    },

    /** Одна статья KB по id; отсутствие — null (maybeSingle, как userAccess). */
    async knowledgeArticleById(id: UUID): Promise<KnowledgeArticleView | null> {
      try {
        const { data, error } = await supabase()
          .from('knowledge_articles')
          .select(
            `id, section_id, kind, title, cover_url, body, read_minutes, is_premium,
             sort_order, created_at, updated_at,
             section:knowledge_sections!inner(id, title, sort_order)`,
          )
          .eq('id', id)
          .maybeSingle();
        if (error) throw error;
        return data ? mapKnowledgeArticle(data as unknown as RawKnowledgeArticle) : null;
      } catch (e) {
        throw normalizeError(e);
      }
    },

    async networkProbe() {
      if (Date.now() - lastOkAt <= 15_000) return true;
      return probe();
    },
  };
}

