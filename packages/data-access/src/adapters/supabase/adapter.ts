import { supabase, isSupabaseConfigured } from './client';

export { isSupabaseConfigured };
import { mapAccess, mapChat, mapCommunity, mapMessage, mapPost, mapProfile, mapSettings } from './mappers';
import { normalizeError } from '../../errors';
import type { AuthPort, DataPort, Page } from '../../port';
import type { AppSettings, UUID, UserAccessRow } from '../../types';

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

    async networkProbe() {
      if (Date.now() - lastOkAt <= 15_000) return true;
      return probe();
    },
  };
}

