# Сборка APK для заказчика (EAS Build) — «АномалиЯ»

Два варианта сборки. Профиль `preview` отдаёт **APK**, который можно установить на Android-телефон
заказчика без Play Market (`distribution: internal` в `eas.json`).

## Предварительные шаги (один раз на машину)

```bash
npm i -g eas-cli          # CLI EAS
cd repo/anomaliya
eas login                 # логин аккаунта Expo (или экспорт токена ниже)
eas init                  # один раз: привязка projectId к apps/mobile/eas-project.json
```

CI/без интерактива — токен вместо логина:

```bash
export EXPO_TOKEN=<токен из expo.dev → Account Settings → Access Tokens>
export EAS_PROJECT_ID=<из eas init>
```

Секреты не коммитим: значения только через переменные окружения/`eas secret`.

## 1) Быстрая ночная сборка (для внутреннего прогона)

```bash
eas build --profile development --platform android
```

Внутренний dev-клиент с экспайром 30 дней; для показа заказчику не использовать.

## 2) Сборка для заказчика утром

```bash
eas build --profile preview --platform android
```

По завершении CLI печатает ссылку **Download** (`https://expo.dev/artifacts/…`) и QR —
это и есть ссылка на скачивание APK. Ссылку можно получить отдельно:

```bash
eas build:list --profile preview --platform android --limit 1 --non-interactive --output json | grep -o 'https://[^"]*\.apk'
```

Повторный запуск той же команды = свежий APK поверх засевной среды (перед показом выполните
`seed --as-of` по чек-листу `scripts/demo-mode.md`).

## Частые сбои

| Симптом | Причина / действие |
|---|---|
| `EAS project not configured` | не выполнен `eas init` в `apps/mobile` |
| `EXPO_TOKEN invalid` | токен от другого аккаунта Expo; перевыпустить в expo.dev |
| Очередь сборки > 15 мин | free-тир EAS: 30 билдов/мес; ночью планировать ≤2 сборок, иначе локальный `eas build --local` |
| Нативная сборка упала после добавления библиотеки | все зависимости трека D3 — чистый JS (N16); если появилась нативная — откатить и эскалировать PM (ТР-02) |
