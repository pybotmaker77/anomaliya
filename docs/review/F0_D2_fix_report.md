# Ф0 · Отчёт D2 по фиксу зоны `supabase/migrations/**` и типов схемы

Дата: 2026-12-14 · Владелец зоны изменений: разработчик D2
Эталоны: `project/02a_ТЗv2_модель_данных.md` (карточки DDL, G0/G6/G8/G12, Приложение А), `repo/anomaliya/docs/review/F0_review.md`.

## 0. Блокировка объёма (фиксирую честно)

В сессию **не переданы** файлы `supabase/migrations/0001…0015` и `scripts/seed/seed_demo.sql`
(совпадает с REZ-03: передано 7 файлов из 138). Следствия:

* новые номера миграций выбраны с 0016 (подтверждено PM); старые файлы физически недоступны —
  не переписывались, только аддитивная новая миграция;
* проверка фактических **тел триггеров/RPC** на устойчивость к массовому засеву выполнена
  **по канону 02a** (карточки + Приложение А.2), а не по тексту миграций; после поставки дерева
  требуется контрольный проход по реальным `CREATE TRIGGER` (см. раздел 3, пункт «земля REZ-21»);
* список нарушений FK-порядка для D3 построен как **нормативный порядок засеведа** (слои L1–L5,
  вычислены кодом из графа FK канона) + нарушения, зафиксированные ревьюером в сида.

Артефакты:
* `repo/anomaliya/supabase/migrations/0016_d2_seed_compat_and_arx21_toggles.sql` — новая миграция;
* `repo/anomaliya/packages/types/schema.types.ts` — обновлён (Row-типы + REZ-01/23/29/39);
* `fk_order.json` — машиночитаемый FK-порядок (слои + мягкие NOT VALID-рёбра).

## 1. Решения по расхождениям СИД ↔ СХЕМА

### 1.1 `blog_posts.id_client` — колонка ДОБАВЛЕНА (миграция 0016)
PM подтвердил: сид использует, в DDL нет. Сверка с 02a: карточка `blog_posts` задаёт
`id uuid PK DEFAULT gen_random_uuid()` с комментарием «**генерируется клиентом**: повтор после
ошибки сети шлёт тот же payload с тем же id (идемпотентность ТЗ-E14-L07)». То есть требование
логики A (идемпотентность публикации) в каноне закрыто **клиентским uuid в PK**, отдельный
дедуп-ключ в каноне не описан; канонический паттерн дедупа вне PK — `messages.client_ref`
(`UNIQUE WHERE NOT NULL`). По указанию PM колонка заведена как совместимость сида:
`id_client uuid NOT NULL DEFAULT gen_random_uuid()` + `UNIQUE (blog_posts_id_client_key)`.
**Эскалация архитектору** (раздел 4, п. А-1): либо легализовать в Журнале сшивки 02a, либо D3
переходит на `id`/`client_ref`-паттерн и колонка снимается миграцией 0017. Тип `BlogPostsRow`
обновлён (`id_client: string`).

### 1.2 `qualifications` — дубли PK в сида: дефект сида, схема НЕ тронута
Карточка `qualifications` (02a, строка 855) корректна: `code` c UNIQUE по коду, `id` — G0.
4 одинаковых `id` в сида — нарушение G8 (uuidv5 от логического ключа). Зафиксировано для D3
(раздел 3, Д-1). Схема не меняется.

### 1.3 `app_settings.chat_mode` / `kyc_demo_delay` — самостоятельная проверка по 0005b/02a
Проверено greps по канону 02a (замещает 0005b-часть DDL-спецификатора): подстроки
`chat_mode`, `polling`, `kyc_demo` **не встречаются вообще**. Карточка `app_settings` содержит
ровно: `single_row_guard, demo_premium_mode, show_demo_panel, auto_moderate_listings,
bot_replies_enabled, season_starts_at, updated_by`. JSONB-колонки-контейнера произвольных настроек
в таблице **нет** (`theme_overrides` есть только в `community_profile` и она про бренд/токены,
не про рантайм-режимы) ⇒ вариант «хранить в существующем jsonb» отсутствует.

Решение:
* `chat_mode varchar(16) NOT NULL DEFAULT 'realtime'` + `CHECK (chat_mode IN ('realtime','polling'))`
  — добавлен в 0016. Обоснование: тумблер АРХ-21 обязан быть в схеме (переключение режима чата
  без релиза, публикация в realtime-канал `app_settings` по индексу G6); требует записи в Журнал
  сшивки 02a (раздел 4, п. А-2).
* `kyc_demo_delay` — **НЕ добавлен**: канонической логики задержки KYC нет, имитация всегда
  успешна (ТЗ-E02-L02), перечень `kyc_status` закрыт (`none|in_progress|verified`). Чтение этой
  колонки из мапперов (`mappers.ts:74-93`) — дефект data-access (REZ-09), чинится кодом D1/D2,
  не схемой.

### 1.4 `app_settings.demo_cron_enabled` (REZ-29) — закрыто в ту же 0016
Колонка была в типе и в АРХ-28, но отсутствовала в DDL. Добавлена
(`boolean NOT NULL DEFAULT false`) — расхождение тип↔DDL устранено, нужен запись в Журнал
сшивки (п. А-3) и заполнение сидом (G8).

## 2. Что изменено в схеме / типах (итог)

Миграция `0016_d2_seed_compat_and_arx21_toggles.sql` (BEGIN…COMMIT, идемпотентно через
`ADD COLUMN IF NOT EXISTS` + DO-блоки на `pg_constraint`):
1. `blog_posts.id_client uuid NOT NULL DEFAULT gen_random_uuid()` + UNIQUE `blog_posts_id_client_key`;
2. `app_settings.chat_mode varchar(16) NOT NULL DEFAULT 'realtime'` + CHECK `('realtime','polling')`;
3. `app_settings.demo_cron_enabled boolean NOT NULL DEFAULT false`;
4. `COMMENT ON COLUMN` на все три (ссылки на REZ/АРХ, статус «до вердикта архитектора»).

`packages/types/schema.types.ts`:
* REZ-01 (blocker): удалён мусор `n_hint?: string;` + лишняя `}` после `RlsDenyPayload` — файл снова синтаксически цел;
* REZ-23: `role_set: UserRole[]` (новый `export type UserRole = 'R1'…'R6'`) вместо нерабочего пересечения массивов; `available_in: PlanCode[]` (новый `PlanCode`) вместо `'start'|'growth'|'syndicate'[]` (постфиксный `[]` имел больший приоритет);
* REZ-29 + 0016: `AppSettingsRow.chat_mode: 'realtime' | 'polling'`, `demo_cron_enabled` подтверждён;
* REZ-04: `BlogPostsRow.id_client: string`;
* REZ-39: `v_test_questions: VTestQuestionsRow` зарегистрирован в `DatabaseTables`.

Не закрыто мной осознанно: REZ-22 (нет `package.json`/`tsconfig.json` у пакета, файл лежит не в
`src/database.types.ts`) — требует файлов монорепы, которых нет в сессии; передаётся в backlog D2
вместе с подключением `scripts/gen-types.sh` (иначе следующая перегенерация затрёт ручные правки —
шапка файла об этом предупреждает).

## 3. Список для D3 (сид)

### Д-1. Дефекты данных сида (схема не виновата, не трогал)
1. `qualifications`: 4 строки с одним `id='a1f2b2ad-ca56-5642-b055-2c5c9b568103'` → PK violation,
   `ON CONFLICT DO NOTHING` оставит 1 из 4. Генерировать uuidv5 от `code` (G8) и привести
   `qualification_requirements.qualification_id` к тем же значениям (сейчас ссылки на 4 других
   uuid, которых в таблице нет → 12 висячих FK).
2. `chat_members`/`messages`: пересечение с `chats` = 0 → 105 + 397 висячих FK (REZ-06).
3. `profiles.gender`: булевы literals вместо `m|f|na` → CHECK 23514 (REZ-07).
4. `contracts.guarantor_id`: JSON-объект вместо uuid (REZ-08).
5. Прочие инварианты: REZ-13/14/15/16/17/19/20/24/26/28/30/32…43 — по реестру ревью, все данные.

### Д-2. Нормативный FK-порядок засева (без `session_replication_role`)
Вычислен кодом из графа FK канона 02a (57 таблиц, рёбра child→parent, цикл ацикличности пройден).
Сид должен идти строго слоями: родители раньше детей. Машиночитаемая копия — `fk_order.json`.

* **L1 (без FK):** `app_features, awards, bot_replies, challenges, clans, community_profile,
  knowledge_sections, plan_options, qualifications, ratings, subscription_plans, users`
* **L2:** `app_settings, audit_log, auth_login_events, businesses, contracts, entitlements,
  follows, knowledge_articles, kyc_verification_steps, moderation_log, moderation_queue,
  notifications, payments_demo, profiles, qualification_requirements, reports, stories, tens, view_events`
* **L3:** `article_progress, certificates, challenge_progress, contract_documents, contract_events,
  contract_offers, projects, qualification_progress, subscription_changes, ten_events, ten_invites,
  ten_members, test_attempts, test_questions`
* **L4:** `blog_posts, chats, events_calendar, project_documents, project_events, project_metrics,
  project_participants`
* **L5:** `chat_members, comments, event_participants, likes, messages`

### Д-3. Мягкие (циклические) рёбра — единственное место, где нужен NOT VALID, и только он
По Приложению А.2 (вердикт DDL-7) — `NOT VALID` при создании + `VALIDATE CONSTRAINT` в конце;
`DEFERRABLE` запрещён. В засеведе эти 4 связи **не** определяют порядок:
1. `businesses.project_id → projects(id)` (цикл `businesses ↔ projects`): сеять сначала
   `businesses` с `project_id IS NULL`, затем `projects` (L3), затем UPDATE `businesses.project_id`.
2. `community_profile.support_chat_id → chats(id)` (цикл бренд↔чат): `community_profile` в L1 с
   `NULL`, проставить после L4 (это же закрывает REZ-42).
3. `knowledge_articles.qualification_requirement_id → qualification_requirements(ref_id)`:
   статьи в L2 без ссылки, требования в L2, связку дописать UPDATE-ом после L2.
4. `plan_options.feature_key → app_features(key)`: оба в L1, `app_features` раньше `plan_options`
   внутри слоя (триггер `trg_entitlements_feature_keys` тоже требует `app_features` первым).

Итого минимальный корректный порядок для снятие replica-role:
`users → (L1 остальное, app_features до plan_options) → L2 → L3 → L4 → L5 → UPDATE-доводка 4 мягких связей → ALTER … VALIDATE CONSTRAINT`.

### Д-4. Нарушения FK-порядка в текущем сида (что именно переставить)
По материалам ревью (файл сида в сессию не передан, позиции — из реестра):
* `chat_members` (стр. ~3709) и `messages` (~3820) идут с `chat_id`, не существующими на момент
  вставки — фактически `chats` (L4) должен предшествовать им (L5) **и** значения должны браться из
  реально засеянного списка; сейчас порядок формально верен, но значения битые → 502 висячих FK;
* `qualification_requirements` ссылается на `qualifications`, которых нет из-за дублей PK (Д-1.1) —
  порядок слоёв верный (L2→L2), виноват генератор id;
* `entitlements.ref_id`/`moderation_queue.item_id`/`reports.target_id` — полиморфные, FK нет,
  целостность держит триггер существования (Приложение А.2 п.6): при массовом засеве `ref_id`
  обязан указывать на уже вставленную строку соответствующей таблицы (для kind→таблица — слои выше);
* `blog_posts` (L4) вставлен в 4 батчах раньше, чем есть `businesses`/`projects` со связками —
  сейчас связи NULL (REZ-19), при их заполнении D3 обязан держать L3-before-L4.

### Д-5. «Земля» под REZ-21 (снятие `SET LOCAL session_replication_role = replica`)
Готово со стороны схемы: все CHECK/FK канона выражаются в порядке слоёв Д-2 + 4 NOT VALID-ребра Д-3,
т.е. штатный засев возможен **без** байпаса. Триггеры канона, требующие внимания при массовом
засеве (проверить тела после поставки `supabase/migrations/*`):
* `trg_blog_posts_enqueue AFTER INSERT` — создаёт `moderation_queue`-строку ⇒ `moderation_queue`
  не должен засеваться вручную для постов повторно (или сид обязан вставлять посты до своей очереди
  и не дублировать записи);
* `trg_likes_count_inc/dec`, счётчики `comments_count` — форма `x ± 1`: сид **не имеет права**
  проставлять `likes_count/comments_count` руками (сейчас денормализованные счётчики вставлены
  явными числами — после включения триггеров они удвоятся);
* `trg_entitlements_feature_keys` (⊆ `app_features.key`) — требует `app_features` раньше
  `plans/options/entitlements` (учтено в Д-2/Д-3).

## 4. Приложение: 8 прежних расхождений «тип ↔ канон» (для архитектора)

Пункты получены автоматической сверкой всех 57 карточек 02a с `schema.types.ts` (21 сигнал
свёрнут в 8 групп). Прошу вердикт; отмечено, что уже закрыто этой поставкой.

| # | Расхождение тип ↔ канон 02a | Где | Статус / просьба |
|---|---|---|---|
| А-1 | `blog_posts.id_client`: сид/логика A vs канон (идемпотентность через клиентский PK `id`, паттерн `client_ref`) | 0016, `BlogPostsRow` | Легализовать в Журнале сшивки 02a **или** снять колонку после перехода сида на `id`-паттерн (0017) |
| А-2 | `app_settings.chat_mode` (АРХ-21) отсутствует в карточке `app_settings` | 0016, `AppSettingsRow` | Добавить поле в канон + запись в §18 Журнал сшивки |
| А-3 | `app_settings.demo_cron_enabled` (АРХ-28) был в типе без DDL | 0016 | То же: запись в Журнал сшивки; сид обязан заполнять (G8) |
| А-4 | NULLability колонок с DEFAULT: канон объявляет `nullable` + DEFAULT, тип — обязательным (20 колонок: `profiles.bio/gender/interests/links/onboarding_step/kyc_steps/feed_filter_presets/notification_prefs/privacy`, `community_profile.theme_overrides`, `blog_posts.media`, `chats.pinned_context`, `messages.system_payload`, `businesses.finance`, `projects.risks`, `project_events.delta_json`, `tens.metrics`) | `schema.types.ts` | Вердикт: канон «nullable с DEFAULT» или тип «NOT NULL с DEFAULT» (сервер всегда вернёт значение). До вердикта — риск тихого `null` в рантайме |
| А-5 | Констрейнты канона не выразимы в Row-типах: частичный `UNIQUE ((true)) WHERE highlight = true` (`subscription_plans`), `ten_members_one_active_ten_ux (user_id) WHERE left_at IS NULL`, `uq_messages_client_ref WHERE NOT NULL`, частичные индексы ленты | типы / генератор | Завести в пакете `constraints.ts` (или секцию генератора) перечисление уникальностей как контракт для data-access и QA |
| А-6 | Синтаксические дефекты генерируемого файла: мусор после `RlsDenyPayload` (REZ-01), `available_in 'a'\|'b'\|'c'[]` и `role_set string[] & (…)[]` (REZ-23) | `schema.types.ts` | Закрыто в этой поставке; просим подтвердить формулировки `UserRole`/`PlanCode` как канон |
| А-7 | `v_test_questions` типизирован, но не зарегистрирован в карте таблиц (REZ-39) | `DatabaseTables` | Закрыто; просим подтвердить, что вью вопросов (ТЗ-БЕЗ-05) входит в контракт клиента |
| А-8 | `app_settings.kyc_demo_delay`: читается мапперами (REZ-09), в каноне отсутствует; логика KYC-задержки не описана (ТЗ-E02-L02 — всегда успех) | `mappers.ts` | Просим вердикт «удалить из контракта»; в схему не вводилось |

Отдельно напоминаю (мой блок, ждёт дерево): REZ-10/11/12 (словарь фич и DTO data-access),
REZ-22 (манифест пакета `@anomaliya/types` + путь `src/database.types.ts`), REZ-40
(nullability `season_starts_at`) — закрою сразу после поставки полного дерева по REZ-03.

## 5. Самопроверка (python)

Проверено отдельно (вывод в чате): чётность `$mig$`/`$$` в 0016, наличие `BEGIN`/`COMMIT`
в изменённых SQL, отсутствие `session_replication_role` в 0016, маркеры 0016
(`id_client`, `blog_posts_id_client_key`, `chat_mode`, `app_settings_chat_mode_check`,
`demo_cron_enabled`), маркеры в `schema.types.ts` (`id_client`, `chat_mode`, `UserRole`,
`PlanCode`, `v_test_questions`), баланс `{}` файла типов, отсутствие `n_hint`.
Агрегат FK-графа: 57 таблиц, циклов нет (SCC размера >1 отсутствуют), самоссылка одна —
`comments.parent_id → comments` (в засеве L5 внутри слоя: сначала корни, потом ответы).
