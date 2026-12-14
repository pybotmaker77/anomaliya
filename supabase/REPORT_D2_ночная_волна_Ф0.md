# Отчёт D2 — ночная волна Ф0: миграции схемы «АномалиЯ»

Дата: 2026-12-13. Исполнитель: разработчик D2 (владелец схемы и типов).
Канон: `project/02a_ТЗv2_модель_данных.md` (57 таблиц, G0–G12, §14, §15, §15.1, прил. А),
`04` §2.4 (RLS Р-1…Р-6), `07` (D2-24 RPC первыми днями Ф1, АРХ-23/26/28, N06 demo_cron_enabled).

## Список миграций (supabase/migrations/, порядок = номера)

| № | Файл | Содержимое |
|---|---|---|
| 0001 | 0001_up_extensions_and_helpers.sql | pgcrypto/pg_trgm/uuid-ossp; схема app: anomaly_ns (G8 uuidv5), set_updated_at, jwt_claim/current_user_id, auth_role(), is_admin(), rls_deny (42501+JSON ARX-26), fail/fail_transition (§15.1) |
| 0002a | …identity.sql | users, profiles, kyc_verification_steps, auth_login_events |
| 0002b | …tariffs_and_features.sql | app_features (CHECK ровно 14 ключей Б-8), subscription_plans (3900/7900/14900, DDL-8 год ≥10×мес), plan_options |
| 0002c | …entitlements.sql | entitlements (3 частичных unique активных выдач), subscription_changes |
| 0003a | …content_posts.sql | blog_posts (jsonb media ≤4, счётчики), comments, likes |
| 0003b | …content_social.sql | stories, follows (полиморфный target), reports |
| 0004 | 0004_up_messenger.sql | chats (+частичный UNIQUE linked_contract_id), chat_members, messages (read_by uuid[]), bot_replies, community_profile |
| 0005a | …calendar_notifications.sql | events_calendar, event_participants, notifications (deep_link CHECK) |
| 0005b | …moderation_settings.sql | moderation_queue (approved_auto по Б-7; частичный unique pending), moderation_log, app_settings (Д-2 дефолты ч.1 + season_starts_at + demo_cron_enabled АРХ-28), view_events (BRIN) |
| 0006 | 0006_up_businesses.sql | businesses (финансы jsonb; циклический project_id без inline-FK) |
| 0007a/b | …projects_core / projects_participation | projects (DDL-1 100 тыс.–50 млн), metrics, events; participants (project_participants_active_ux ЦЛ-03), documents (DDL-5 20 МБ) |
| 0008a/b | …contracts / contract_journal | contracts (code AN-, суммы 10 тыс.–1 млн), offers (pair_ux DDL-3, accepted_ux ЦЛ-10); events, documents (version_ux) |
| 0009a | …tens.sql | clans, tens (tens_name_ux нормализованный DDL-4), ten_members (one_active_ten_ux ЦЛ-02), ten_invites, ten_events |
| 0009b | …challenges_ratings.sql | challenges (challenges_one_active_ux ЦЛ-16), challenge_progress, ratings, awards |
| 0009c/d | …knowledge / qualification_misc | knowledge_* , article_progress (ЦЛ-13 триггером), test_questions (correct_index скрыт), test_attempts; qualifications (4 кода DDL-6), qualification_requirements/progress, certificates, payments_demo, audit_log |
| 0010 | 0010_up_deferred_fks.sql | Прил. А.1 прямые перекрёстные FK + А.2 п.1–4: ADD CONSTRAINT **NOT VALID** → **VALIDATE CONSTRAINT** в конце той же миграции (DEFERRABLE не используется, DDL-7); триггеры trg_entitlements_feature_keys и ref_exists (п.5–6, Д-4); trg_follows_target |
| 0011 | …v_user_access_and_features_dict.sql | **view v_user_access** (порядок LC-01: blocked→демо без membership_only→KYC-гейт; фильтр current_user_id) + сид **14 эталонных feature_key** (CHECK==сид==TS сверены кодом) |
| 0012a | …content_triggers.sql | **trg_blog_posts_enqueue** (AFTER INSERT, ON CONFLICT — идемпотентен), счётчики likes/comments строго формой **x=x±1** (AFTER-триггеры, ТРАНЗ-2), глубина тредов |
| 0012b | …integrity_triggers.sql | **ten_full → RAISE 'TEN_FULL'** (ЦЛ-01), SHARE_OVERFLOW (ЦЛ-06), **NO_LENDER** (ЦЛ-07), GUARANTOR_REQUIRED (ЦЛ-08), PROGRESS_READONLY (ЦЛ-13), REQ_REF_MISMATCH (ЦЛ-14), ENTITLEMENT_INVALID (ЦЛ-15) — все 23514 с машинным кодом в начале сообщения |
| 0012c | …chat_functions.sql | **get_or_create_contract_chat** идемпотентна под UNIQUE linked_contract_ux (ТРАНЗ-3, гонка через ON CONFLICT + re-select), get_or_create_direct_chat, last_message_at, guard прямого contract-чата |
| 0013a | …updated_at_triggers.sql | пакетный trg_set_updated_at на 57 таблиц + app.current_profile() |
| 0013b | …state_machine_guards.sql | guard-триггеры переходов §14.1/14.2/14.3/14.5/14.6: только перечисленные переходы, иначе FORBIDDEN_TRANSITION:<from>→<to>; rejected⇒reason≥5; listed_at авто |
| 0013c | …rpc_apply_and_accept_offer.sql | **RPC project_apply()**: SELECT FOR UPDATE, коды точно §15.1 — GATE_LOCKED/KYC_REQUIRED/MIN_TICKET/SLOTS_FULL/**RAISE_EXCEEDED (множитель 1.0)**; **contract_accept_offer()**: FOR UPDATE при lender_id IS NULL, заёмщик-актор, остальные pending→rejected, OFFER_ALREADY_ACCEPTED 23505 |
| 0014a–e | …rls_* + protected_columns | **RLS deny-by-default на всех 57 таблицах, 112 политик** по матрице 04 §2.4 (SELECT — фильтрация/пустая выборка; запись — app.guard()→**42501+payload {code,reason,feature_key,action_hint}**); trg_protect_columns: клиентские UPDATE служебных колонок (счётчики, статусы, money ЦЛ-09, is_seed) → 403; views v_business_finance, v_test_questions (без correct_index) |
| 0015 | …seed_reference_data.sql | сид справочников: планы 3900/7900/14900 (+годовые), 4 опции, 4 квалификации (investor_basic→investor_loans цепочка requires, community_moderator без финансов), app_settings/community_profile single-row (G6/G8 uuidv5), челлендж «Зимний спринт» rules @> {"target_points":1000} |

Плюс `packages/types/schema.types.ts` — 57 Row-интерфейсов + 3 view-типа + FeatureKey(14) + FailureCode (§15.1) + RlsDenyPayload (ARX-26).

## Итоговые счётчики (проверено python-скриптом по файлам)
- Таблиц: **57/57** канона, лишних нет; CK_-констрейнтов именованных: 194; частичных индексов WHERE: 66.
- Политики RLS: **112**, включён RLS на всех 57 (DO-цикл), политики на всех 57 (app_settings добавлена).
- Функции/триггеры: 39 функций (в т.ч. RPC 2 обязательных + чат 2 + helpers), guards машин состояний 5.
- NOT VALID ALTER: 4 + VALIDATE 4 в конце 0010; DEFERRABLE нет ни разу.
- Маркеры присутствуют: RAISE 'TEN_FULL', project_apply, contract_accept_offer, v_user_access, trg_blog_posts_enqueue, get_or_create_contract_chat, demo_cron_enabled, USING BTREE (users.last_seen_at, messages.chat_time), 42501-payload.
- Словарь фич: CHECK == сид == TS = 14 ключей (совпадение множеств проверено).
- Синтаксическая эвристика: файлы непустые, $$ парны, BEGIN;/COMMIT; равны, plpgsql BEGIN/END сбалансированы, скобки сбалансированы (после строк/комментариев).

## Расхождения с каноном (зафиксированы, НЕ решались самостоятельно)
1. **UNIQUE ((true)) WHERE…** (subscription_plans_one_highlight_ux, challenges_one_active_ux) — константное выражение в Postgres неисполнимо; заменено индексом по колонке с идентичной семантикой (`ON t(highlight) WHERE highlight=true`). Требует подтверждения архитектором (формально карточка).
2. **clans_name_ux UNIQUE(lower(name))** — expression-уникальность возможна только индексом; реализован `CREATE UNIQUE INDEX clans_name_ux ON clans((lower(name)))`.
3. **trg_chats_direct_unique как BEFORE INSERT триггер неисполним** (состав chat_members на момент вставки чата неизвестен). Реализован эквивалент — идемпотентная функция `get_or_create_direct_chat()` (тот же предикт «open-direct по паре участников»). Нужна правка карточки §4 аналитиком.
4. **correct_index**: RLS не поддерживает column-level политики; строка вопроса утёк бы вместе с ответом. Решение: таблица закрыта (policy admin-only) + view `v_test_questions` без correct_index. Отклонение от буквальной формулировки «скрыт RLS» — на подтверждение.
5. **FORCE ROW LEVEL SECURITY не включён** (владельцем таблиц является миграционная роль — FORCE сломал бы seed/db reset); клиенты подчиняются RLS всегда, service_role обходит штатно (ТЗ-БЕЗ-06 допускает).
6. В §14.3 guard `note>=5` для ручных active→completed/overdue лежит в контрактном журнале (CHECK contract_events.note) и RPC contract_transition (вне объёма ночи); сам переход машиной защищён.
7. `app_settings.demo_cron_enabled` добавлен в таблицу (в 02a поля нет, требуется 07 N06/АРХ-28) — согласовано с заданием волны.
8. 0014d немного превышает 120 строк (домен знаний+монетизации одним связным RLS-файлом; дальнейшее дробление разорвало бы связность политик одного домена).

## Риски к утреннему грумингу
- Локальный `supabase db reset` на этой машине не выполнялся (нет сети/Supabase CLI в песочнице) — проверить D2-_ops первым слотом; синтаксис верифицирован эвристиками, не сервером.
- Эталонные lock_variant/target_screen/kyc_required 14 точек взяты из словаря 02a §2 (сам файл 02d в сессию не передан) — сверить с 02d §3.2.C0.2 при появлении файла.
- RPC contract_sign/transition/project_confirm_participant (07 D2-24 полный набор) — следующий батч, машины уже защищены guard'ами 0013b.
