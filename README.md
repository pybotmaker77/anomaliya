# АномалиЯ — монорепо (Этап 1, демо-витрина)

RN + Expo (managed) + Tamagui + Supabase. Демо-витрина премиум-слоя поверх
Telegram-комьюнити предпринимателей. Основания: `project/04_Архитектура_и_декомпозиция_АномалиЯ.md`
(структура §3, конвенции), `project/07_Ревизия_декомпозиции_релизов.md` (АРХ-20…30),
`project/03_Дизайн_груминг_АномалиЯ.md` (дизайн-система — канон палитры).

## Требования

- Node ≥ 20, pnpm 9 (`corepack enable`)
- Expo CLI ставится локально в `apps/mobile`; для APK — EAS (`eas login`)

## Как поднять

```bash
pnpm install                       # в корне
cp .env.example apps/mobile/.env   # SUPABASE_URL / SUPABASE_ANON_KEY (см. ниже)
pnpm typecheck                     # tsc --noEmit по всем пакетам
pnpm lint                          # ESLint (NO_HEX_COLORS, запрет supabase-импортов)
pnpm mobile:start                  # expo start (dev server)
pnpm mobile:android                # сборка/запуск на Android-стенде (приёмочная платформа)
```

Переменные среды читаются **только** в `packages/data-access/src/client.ts` —
выше этого слоя ключей BaaS не существует (порт под замену Supabase, документ 04 §2.5).
Для запуска без Supabase-среды оставь `EXPO_PUBLIC_SUPABASE_URL` пустым: приложение
стартует с mock-адаптером и экранами в состояниях G-3b (нет соединения).

## Структура (зона D1 помечена ★)

```
apps/
  mobile/            ★ Expo-приложение: навигация, экраны (E00/E70 + GenericList/GenericDetail)
packages/
  tokens/            ★ дизайн-токены — ЕДИНСТВЕННЫЙ источник цвета/типографики/сетки
  ui-kit/            ★ Tamagui-конфиг + компоненты An* (замораживается в конце Ф0)
  data-access/       ★ порт DataPort + supabase-адаптер + useEntitlement + RealtimeProvider
  auth-spike/        ★ план спайка демо-входа (АРХ-20, дни 1–3 Ф0)
  types/ shared/     (зоны D2/D3 — здесь не трогаем)
supabase/ scripts/ docs/   — чужие зоны исполнителей, вне этой волны
```

## Правила кода (ловит CI, не договариваемся словами)

1. **NO_HEX_COLORS** — цвет только из `@anomaliya/tokens`. Канон палитры: документ 03 §1.1
   (`#0B0B10` / золото `#E6BE5A` / Playfair Display + Inter), вердикт АРХ-04.
2. **`@supabase/supabase-js` импортируется только в `packages/data-access`.** Экраны и
   фичи берут данные через `DataPort` и хуки.
3. **Tamagui импортируется только внутри `packages/ui-kit`.** Экраны — только `An*`
   (АРХ-03: при смене кита правится один слой).
4. Композиция состояний экранов — общий канон G-3a/G-3b/G-3c/G-3d/G-4
   (`docs` в ТЗ v2 логика A §0.3); реализация — `AnScreen` + хук `useAsyncResource`.
5. Гейтинг — только `useEntitlement(feature_key)` + `AnGateBadge` (АРХ-07/22);
   realtime — только через `RealtimeProvider` (АРХ-21); SLA: клиентский оптимистичный
   отклик ≤ 2 с, серверное окно доставки ≤ 5 с (канон 02b §0.7, 07 §5.1).

## Выпуск R0 (каркас)

Цель ночной волны Ф0: собираемый каркас — табы Лента/Мессенджер/Календарь/Подписки/
Мой бизнес(+Профиль в стеке), E00 Вход, E70 Профиль (каркас), замороженный кит An*,
порт данных с заглушкой env, RealtimeProvider с heartbeat/backoff и тумблером
`chat_mode=polling`, auth-спайк задокументирован.
