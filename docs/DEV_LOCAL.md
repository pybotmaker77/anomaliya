# АномалиЯ · Гид разработчику: локальная среда и типовой цикл

Монорепо на pnpm workspace (`pnpm-workspace.yaml`: пакеты в `apps/*` и `packages/*`).
Приложение два: мобильное `apps/mobile` (React Native + Expo) и веб-админка `apps/admin`
(`@anomaliya/admin`, React 18 + Vite 5 + react-router v6). Всё ниже — по фактам репозитория.

## 0. Требования и установка

- Node **>= 20** (поле `engines` корневого `package.json`; CI использует Node 22).
- pnpm **9.12** — версия зафиксирована в корневом `package.json` полем `"packageManager": "pnpm@9.12.0"`.
  Если стоит corepack: `corepack enable` подхватит её автоматически; иначе `npm i -g pnpm@9.12`.
- Установка зависимостей из **корня репозитория**:

  ```bash
  pnpm install
  ```

  Ставится всё дерево воркспейса разом (mobile + admin + packages). Из подпапки `apps/...`
  не запускать — см. «Типовые сбои».

## 1. Мобильная разработка: быстрая петля без APK

Готовый APK для каждой правки собирать **не нужно** — APK это только релиз/демо-витрина.
Для разработки используется Metro-бандлер Expo:

```bash
cd apps/mobile
npx expo start
```

Дальше два варианта запуска клиента:

- **Expo Go** — отсканировать QR-код из терминала приложением Expo Go на телефоне
  (телефон и машина в одной сети). Быстрый старт без Android Studio; часть нативных
  модулей в Expo Go недоступна.
- **эмулятор/устройство с нативной сборкой** — `npx expo run:android`
  (или из корня: `pnpm mobile:android` — это ярлык `pnpm --filter @anomaliya/mobile android`).

Правил код в `apps/mobile` или `packages/*` — Metro пересобирает бандл на лету, приложение
обновляется без установки чего-либо. Корневые ярлыки: `pnpm mobile:start` (= `--filter @anomaliya/mobile start`),
`pnpm mobile:android`, а также `pnpm typecheck` (`pnpm -r typecheck` по всему дереву),
`pnpm lint`, `pnpm format`, `pnpm clean`.

## 2. Веб-админка локально

```bash
pnpm --filter @anomaliya/admin dev
```

Это `vite` из `apps/admin/package.json` (`scripts.dev = "vite"`). Конфигурация передаётся
через переменные с префиксом `VITE_` — создай файл **`apps/admin/.env.local`** (не коммитить):

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
```

Значения — Project URL и anon public key из дашборда Supabase (Project Settings → API,
шаг 1 в `STEP_BY_STEP.md`). Проверка типов админки: `pnpm --filter @anomaliya/admin typecheck`
(`tsc --noEmit`), предпросмотр собранного бандла: `pnpm --filter @anomaliya/admin preview`.

## 3. Демо-режим (FORCE_MOCK) и живая база

В облачной сборке APK (`build-apk.yml`) шаг prebuild и сборки идёт с
`EXPO_PUBLIC_FORCE_MOCK: '1'` — это демо-витрина R0: приложение берёт встроенные
данные и работает без сети и без Supabase.

Локально, чтобы повторить демо-режим, запусти Expo с той же переменной:

```bash
# из apps/mobile
EXPO_PUBLIC_FORCE_MOCK=1 npx expo start
```

**Как включить живую базу** вместо моков: убери `EXPO_PUBLIC_FORCE_MOCK` (не ставь `1`)
и задай реальные параметры проекта:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://<project>.supabase.co \
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key> \
npx expo start
```

База должна быть подготовлена: таблицы и RLS из `supabase/ALL_MIGRATIONS_FINAL.sql`,
демо-сид частями `supabase/seed_parts/seed_part_01..07.sql`, проверки — `supabase/ASSERTS_V2.sql`
(подробный порядок — `STEP_BY_STEP.md`, шаги 1–2). Тестовые аккаунты: `docs/qa/seeded_accounts.md`
(витринный телефон +790000000001, код — любой 6-значный).

## 4. Сборка артефактов через GitHub Actions (без локального Android SDK)

Оба пайплайна запускаются кнопкой, локальная среда не нужна. Секреты репозитория
(Settings → Secrets and variables → Actions) — одни на оба workflow: `SUPABASE_URL`,
`SUPABASE_ANON_KEY`.

**APK** — workflow «Build Android APK» (`.github/workflows/build-apk.yml`):
Actions → слева «Build Android APK (облачная сборка...)» → **Run workflow** → ждать
15–30 мин → открыть прогон → внизу **Artifacts** → скачать `anomalija-R0.apk`.
Что происходит внутри: checkout → pnpm (версия из `packageManager`) → Node 22 → Java 17 (temurin) →
`pnpm install --no-frozen-lockfile` → `npx expo prebuild --platform android` → Gradle
`assembleRelease` с одноразовым demo-ключом; кэш `~/.gradle` между прогонами.

**Веб-админка** — workflow «Build Admin Web» (`.github/workflows/build-admin.yml`):
также **Run workflow**. Шаги: `pnpm install --no-frozen-lockfile` → `pnpm --filter @anomaliya/admin exec vite build`
со секретами в `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` → артефакт **`anomalija-admin-dist`**
(`apps/admin/dist`, `if-no-files-found: error`). Скачиваешь zip из раздела Artifacts прогона,
распаковываешь — это готовая статика для любого хостинга (`vite preview` локально тоже покажет).

Красный крестик — открывай последний красный шаг, копируй ~30 последних строк лога
(конвенция из `STEP_BY_STEP.md`).

## 5. Типовые сбои

| Симптом | Причина и лечение |
|---|---|
| После загрузки файлов drag&drop на GitHub пропали `.npmrc`, `.eslintrc` и прочие dot-файлы | Веб-загрузка «Upload files» не подхватывает скрытые файлы. Проверяй дерево репо после выкладки; недостающие dot-файлы добавляй отдельным «Add file» по имени (`.npmrc` и т.п.), либо грузи через `git push` |
| `ERR_PNPM_NO_PKG_MANIFEST` | `pnpm install` запущен не там, где лежит `package.json` (нет No packages found / no package.json found). Запускай строго из корня монорепо; для точечных операций используй `pnpm --filter <pkg> …`, а не `cd` в пакет без необходимости |
| Metro: `Unable to resolve module ...` на импорт из `packages/*` | Monorepo-разрыв: Metro не видит workspace-пакеты выше `apps/mobile`. В репо это уже решено — `apps/mobile/metro.config.js`: `watchFolders = [workspaceRoot]`, `resolver.nodeModulesPaths` включает корневой `node_modules`, `unstable_enableSymlinks = true`. Убедись, что файл на месте и не перезаписан дефолтным; рядом нужен корневой `.npmrc` с `node-linker=hoisted` (pnpm иначе изолирует symlink-зависимости, Metro их не разворачивает) |
| Gradle падает на Compose Compiler: «requires Kotlin 1.9.25, you are using 1.9.24» | Шаблон RN 0.76 даёт Kotlin 1.9.24, Compose Compiler 1.5.15 требует 1.9.25. Патч уже вшит в `build-apk.yml` (шаг «Сборка release APK»): слой 1 — `sed` поднимает `1.9.24 → 1.9.25` во всём дереве (включая `node_modules/expo*`); слой 2 — в `apps/mobile/android/build.gradle` дописывается `suppressKotlinVersionCompatibilityCheck=true` на все KotlinCompile-задачи. Локально повтори те же sed/printf перед `./gradlew assembleRelease`, либо не собирай APK локально — отдай это Actions |
| Приложение крашится на старте, в Metro ничего нет | Краш нативной части смотри в logcat: `adb logcat -v time \| grep -iE "AndroidRuntime|FATAL|expo"` (подключённое устройство/эмулятор). Ищи первый `FATAL EXCEPTION` — стек укажет модуль. Чёрный экран после установки APK чаще всего = секреты Supabase не были заданы ДО сборки (см. `STEP_BY_STEP.md`) |

## 6. Мини-чеклист «первый день»

1. `git clone` → `pnpm install` из корня.
2. Админка: `apps/admin/.env.local` → `pnpm --filter @anomaliya/admin dev` → http://localhost:5173.
3. Мобильная часть: `cd apps/mobile && npx expo start` → Expo Go или `npx expo run:android`.
4. Демо без базы: `EXPO_PUBLIC_FORCE_MOCK=1 npx expo start`.
5. Релизные артефакты — только через Actions → Run workflow → Artifacts
   (`anomalija-R0.apk`, `anomalija-admin-dist`).
