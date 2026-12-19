/**
 * Авторизация оператора админки через Supabase Auth (Email/Password).
 * ADM-EXCEPTION: supabase-js напрямую (см. src/lib/supabase.ts) — здесь используется
 * supabase.auth: getSession / onAuthStateChange / signInWithPassword / signOut.
 * Паролей в коде нет: учётные записи операторов живут в Supabase Auth (Dashboard →
 * Authentication → Users / Invite user), вход только по email+password.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export type AdminAuthStatus = 'loading' | 'anon' | 'admin';

export interface AdminAuthContextValue {
  /** loading — идёт первичная проверка сессии; anon — не залогинен; admin — есть сессия. */
  status: AdminAuthStatus;
  /** Текущая сессия Supabase (null, если статус не admin). */
  session: Session | null;
  email: string | null;
  /** Вход по email/password. Возвращает текст ошибки или null при успехе. */
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  // Первичная проверка сессии ещё не завершена — guard должен показывать спиннер,
  // а не мгновенно отправлять на /login пользователя с валидным токеном.
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    let cancelled = false;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!cancelled) setSession(data.session ?? null);
      })
      .catch(() => {
        if (!cancelled) setSession(null);
      })
      .finally(() => {
        if (!cancelled) setInitialized(true);
      });

    // Реагируем на sign-in/sign-out/token refresh/expiry во всех вкладках.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      setInitialized(true);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    const trimmed = email.trim();
    if (!trimmed || !password) return 'Укажите email и пароль.';
    const { error } = await supabase.auth.signInWithPassword({ email: trimmed, password });
    return error ? error.message : null;
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    await supabase.auth.signOut();
    // onAuthStateChange сам выставит session=null; на всякий случай синхронизируем.
    setSession(null);
  }, []);

  const value = useMemo<AdminAuthContextValue>(() => {
    const status: AdminAuthStatus = !initialized ? 'loading' : session ? 'admin' : 'anon';
    return {
      status,
      session,
      email: session?.user?.email ?? null,
      signIn,
      signOut,
    };
  }, [initialized, session, signIn, signOut]);

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

/** Хук доступа к состоянию авторизации оператора. Вне <AdminAuthProvider> бросает ошибку. */
export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth должен вызываться внутри <AdminAuthProvider>.');
  }
  return ctx;
}
