import React from 'react';

import type { DataPort } from '@anomaliya/data-access';

import { useAppPort } from '../hooks/useAppPort';

/**
 * useSession — канон состояния аутентификации (сквозной демо-вход R0).
 *
 * Архитектура: module-level стор + множество подписчиков, хук лишь подписывается и
 * пробрасывает действия к порту (`DataPort.auth`). Экраны не знают про Supabase —
 * вся аутентификация идёт строго через границу порта (04 §2.5), как и в useEntitlement.
 *
 * ПОЧЕМУ БЕЗ AsyncStorage (осознанное ограничение R0, а не забытая персистентность):
 *  1. Состояние живёт только в памяти процесса: убило приложение — гость. Для демо-входа
 *     (демо-код, фиктивные пользователи) это ожидаемое и воспроизводимое поведение:
 *     QA и витрина всегда начинают со свежего логина, без «залипшей» сессии после OTA.
 *  2. AsyncStorage — plaintext-файлы: на Android они попадают в adb-reserve/backup,
 *     на iOS — в iTunes/iCloud-бэкап. Класть туда даже демо-идентификатор — значит
 *     закрепить плохой паттерн, который доедет до Этапа 2 с настоящими JWT/refresh-токенами.
 *  3. Правильный дом для токенов Этапа 2 — Keychain/Keystore (`expo-secure-store`) либо
 *     вообще отсутствие клиентского кеша: у Supabase-адаптера своя персистентная сессия
 *     (`currentUser()` читает её сам), поэтому клиентский стор обязан оставаться
 *     зеркалом порта, а не вторым источником истины. Асинхронная гидрация из AsyncStorage
 *     добавила бы четвёртое состояние («гидрируется из кеша») и гонку кеш↔сеть.
 *  Миграция на Этапе 2 = заменить тело bootstrap()/signIn()/signOut() на secure-store
 *  read/write; интерфейс хука и все потребители (AuthGate, E00) не меняются.
 *
 * Честное ограничение порта: в `AuthPort` нет подписки на события сессии
 * (onAuthStateChange), поэтому стор обновляется в трёх точках: первичная проверка
 * (`currentUser()`), `signIn`, `signOut`. Внешний выход из сессии (например, разрыв
 * на стороне Supabase) подхватится следующим `currentUser()`/пересборкой приложения;
 * когда в порту появится `subscribeAuth`, достаточно вызвать setStore из него.
 */

export type SessionStatus = 'checking' | 'anonymous' | 'authenticated';

export interface SessionUser {
  readonly id: string;
}

export interface SessionState {
  readonly status: SessionStatus;
  readonly user: SessionUser | null;
}

export interface UseSessionResult extends SessionState {
  /** Вход демо-кодом: порт → успех ⇒ стор становится 'authenticated'. Бросает DataError наружу. */
  signIn(phone: string, code: string): Promise<void>;
  signOut(): Promise<void>;
}

/* ------------------------------- стор уровня модуля ------------------------------ */

const CHECKING: SessionState = { status: 'checking', user: null };
const ANONYMOUS: SessionState = { status: 'anonymous', user: null };

let store: SessionState = CHECKING;
const listeners = new Set<() => void>();

/** Порт, для которого уже выполнена первичная проверка сессии (защита от повторного bootstrap). */
let bootstrappedPort: DataPort | null = null;

function setStore(next: SessionState): void {
  if (store.status === next.status && store.user?.id === next.user?.id) return;
  store = next;
  // Копия множества: обработчик может отписаться прямо во время нотификации.
  for (const notify of Array.from(listeners)) notify();
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** Вне React (смoke-тесты, отладочная панель). Рендер-код должен пользоваться хуком. */
export function getSessionState(): SessionState {
  return store;
}

/** Только для тестов: вернуть стор в исходное состояние между кейсами. */
export function __resetSessionStoreForTests(): void {
  bootstrappedPort = null;
  listeners.clear();
  store = CHECKING;
}

async function bootstrap(port: DataPort): Promise<void> {
  try {
    const me = await port.auth.currentUser();
    // mock-адаптер отдаёт { id: 'me' } всегда ⇒ демо-витрина сразу попадает внутрь;
    // supabase-адаптер отдаёт реальную сессию либо null ⇒ гость видит логин.
    setStore(me ? { status: 'authenticated', user: { id: me.id } } : ANONYMOUS);
  } catch {
    // Сеть/база недоступны: не держим пользователя в «проверке» — показываем вход.
    setStore(ANONYMOUS);
  }
}

/* --------------------------------------- хук -------------------------------------- */

/**
 * Единственный способ прочитать/изменить сессию из UI.
 * Обязателен <App> (AppContext) — порт берётся оттуда же, откуда и данные.
 */
export function useSession(): UseSessionResult {
  const port = useAppPort();

  // Тот же паттерн, что в useEntitlement: редьюсер-forcer + подписка на стор.
  const [, force] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => subscribe(force), []);

  React.useEffect(() => {
    if (bootstrappedPort === port) return;
    bootstrappedPort = port;
    void bootstrap(port);
  }, [port]);

  const signIn = React.useCallback(
    async (phone: string, code: string): Promise<void> => {
      // Ошибку (DataError) НЕ глотаем: форма покажет её инлайн. Статус при этом
      // остаётся прежним ('anonymous'), то есть неудачный вход не ломает гейт.
      await port.auth.signInWithDemoCode(phone, code);
      const me = await port.auth.currentUser().catch(() => null);
      // Вход состоялся — это факт независимо от того, успела ли бэкенд-сессия
      // стать читаемой: user может остаться null, но гейт уже должен пустить внутрь.
      setStore({ status: 'authenticated', user: me ? { id: me.id } : null });
    },
    [port],
  );

  const signOut = React.useCallback(async (): Promise<void> => {
    try {
      await port.auth.signOut();
    } finally {
      // Только 'anonymous', БЕЗ повторного bootstrap(): mock-адаптер отдаёт
      // currentUser()={id:'me'} всегда, и немедленная перепроверка мгновенно
      // вернула бы пользователя «внутрь» сразу после выхода. Флаг bootstrappedPort
      // сохраняем: повторный вход возможен через signIn(), а перечитывание сессии
      // из порта произойдёт при следующем старте процесса (новый модуль/пересборка).
      setStore(ANONYMOUS);
    }
  }, [port]);

  return { status: store.status, user: store.user, signIn, signOut };
}
