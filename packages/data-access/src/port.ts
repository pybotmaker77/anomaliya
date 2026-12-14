import type {
  AppSettings,
  BlogPost,
  ChatMessage,
  ChatSummary,
  CommunityProfile,
  Profile,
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
}
