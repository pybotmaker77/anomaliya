import type { AuthPort, DataPort, Page } from '../port';
import type {AppSettings, BlogPost, ChatMessage, ChatSummary, UserAccessRow, FeatureKey} from '../types';

/**
 * Mock-адаптер для запуска без Supabase-среды (R0-каркас, стенд QA до R0-деплоя D2).
 * Поведение: детерминированные демо-данные; сеть считается «доступной», если mockOnline=true.
 * Экраны при этом проходят все состояния G-3 через переключатели ниже.
 */
let mockOnline = true;
export const setMockOnline = (v: boolean) => {
  mockOnline = v;
};

const now = Date.now();
const iso = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();

const posts: BlogPost[] = [1, 2, 3, 4].map((i) => {
  const text = i === 4
    ? 'Закрытая аналитика рынка: как мы считали unit-экономику десятка. Только для подписчиков.'
    : `Демонстрационный пост №${i}: синтетический контент для витрины R0.`;
  return {
  id: `p${i}`,
  author_id: `u${i}`,
  author_name: ['Анна Ковалёва', 'Дмитрий Орлов', 'Мария Светлова', 'Игорь Тен'][i - 1]!,
  author_avatar_url: null,
  title: `Пост №${i}`,
  body: text,
  media: [],
  text:
    i === 4
      ? 'Закрытая аналитика рынка: как мы считали unit-экономику десятка. Только для подписчиков.'
      : `Демонстрационный пост №${i}: синтетический контент для витрины R0.`,
  image_url: null,
  is_premium: i === 4,
  status: 'published',
  moderation_status: 'approved_auto',
  likes_count: 12 * i,
  comments_count: 3 * i,
  liked_by_me: false,
  created_at: iso(i * 37),
  };
});

const chats: ChatSummary[] = [
  { id: 'c1', type: 'direct', title: 'Дмитрий Орлов', last_message_text: 'Скину выгрузку завтра', last_message_at: iso(4), unread_count: 2, pinned_entity: null },
  { id: 'c2', type: 'project', title: 'Десятка «Запуск за 30 дней»', last_message_text: 'Ментор: встреча в четверг 19:00', last_message_at: iso(52), unread_count: 0, pinned_entity: null },
  { id: 'c3', type: 'contract', title: 'Контракт · займ 800 000 ₽', last_message_text: 'Договор сформирован, жду подпись', last_message_at: iso(180), unread_count: 1, pinned_entity: null },
];

const messages: ChatMessage[] = [
    { id: 'm1', chat_id: 'c1', sender_id: 'u2', kind: 'text', body: 'Привет! Видел твой пост про юнит-экономику', text: 'Привет! Видел твой пост про юнит-экономику',    media_url: null, client_ref: 'm1', client_id: 'm1', read_by: ['me'],    delivered_at: iso(30), delivery: 'read', created_at: iso(30) },
    { id: 'm2', chat_id: 'c1', sender_id: 'me', kind: 'text', body: 'Да, могу скинуть таблицу', text: 'Да, могу скинуть таблицу',    media_url: null, client_ref: 'm2', client_id: 'm2', read_by: [],    delivered_at: iso(28), delivery: 'delivered', created_at: iso(28) },
    { id: 'm3', chat_id: 'c1', sender_id: 'u2', kind: 'text', body: 'Скину выгрузку завтра', text: 'Скину выгрузку завтра',    media_url: null, client_ref: 'm3', client_id: 'm3', read_by: ['me'],    delivered_at: iso(4), delivery: 'read', created_at: iso(4) },
];

const access: UserAccessRow = {
  user_id: 'me',
  is_premium: false,
  features: [] as FeatureKey[],
};

const settings: AppSettings = {
  demo_premium_mode: false,
  auto_moderate_listings: true,
  show_demo_panel: false,
  bot_replies_enabled: true,
  season_starts_at: new Date(Date.now() - 21 * 864e5).toISOString(),
};

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(() => resolve(), ms); });
async function net<T>(v: T): Promise<T> {
  await wait(250);
  if (!mockOnline) throw Object.assign(new TypeError('failed to fetch'));
  return v;
}

const auth: AuthPort = {
  async signInWithDemoCode() {
    await net(null);
  },
  async signOut() {},
  async currentUser() {
    return { id: 'me' };
  },
};

export function createMockDataPort(): DataPort {
  return {
    auth,
    communityProfile: () => net({ name: 'АномалиЯ', tagline: 'Эксклюзивное пространство для участников', logo_url: null }),
    profile: (id) =>
      net({ id, display_name: 'Алексей Пряхин', avatar_url: null, bio: 'Основатель сети кофеен', kyc_status: 'verified', onboarding_completed: true }),
    feed: async (cursor, limit = 20) => {
      const items = cursor ? [] : posts.slice(0, limit);
      return net<Page<BlogPost>>({ items, nextCursor: null });
    },
    postById: (id) => net(posts.find((p) => p.id === id) ?? posts[0]!),
    toggleLike: async () => net(undefined),
    chats: () => net(chats),
    messages: async (chatId) => net<Page<ChatMessage>>({ items: messages.filter((m) => m.chat_id === chatId), nextCursor: null }),
    sendMessage: async (chatId, clientId, text) =>
      net({ id: clientId, chat_id: chatId, sender_id: 'me', kind: 'text' as const, body: text, text, media_url: null, client_ref: clientId, client_id: clientId, read_by: [] as string[], delivered_at: null, delivery: 'sent' as const, created_at: new Date().toISOString() }),
    markRead: async () => net(undefined),
    userAccess: () => net(access),
    appSettings: () => net(settings),
    subscribeUserAccess: () => () => undefined,
    subscribeAppSettings: () => () => undefined,
    networkProbe: async () => mockOnline,
  };
}
