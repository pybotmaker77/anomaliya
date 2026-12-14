# D3 hotfix-2 — отчёт по подтверждённым дефектам генератора синтетики

Ветка: `scripts/seed/**`. Источник истины — DDL миграций (схема колонок восстановлена из
эталонного дампа в `schema_cols.json`, 48 таблиц / 560 колонок — сверена с CREATE TABLE).
Генератор переписан: `pylib/pcore.py`, `pylib/pdata.py`, `pylib/pgen_all.py`; CLI `py_fallback.py`;
TS-зеркала `src/pcore.ts`, `src/pdata.ts`, `src/index.ts`.

## Дефект → фикс

| # | Дефект (ревью/PM) | Фикс | Где |
|---|---|---|---|
| F1 | `chat_members.chat_id`/`messages.chat_id` не пересекаются с `chats.id` (31/31 висячих) | id чата создаётся ОДИН раз (`uid('chat', key)`) внутри цикла `gen_chats` и оттуда же попадает во все три таблицы; members/messages дополнительно проверяют принадлежность отправителя/читателей составу чата | `pgen_all.gen_chats`, контроль — A23 |
| F2 | сид писал `blog_posts.id_client` как отсутствующую колонку; D2 добавляет её NOT NULL UNIQUE | колонка присутствует и получает стабильный `uuid5(ns('blog_post_client'), 'post|%05d')` ≠ id поста, уникален на пост | `gen_feed`, контроль — A28 |
| F3 | qualifications: 4 строки с одинаковым PK + 12 висячих FK requirements | PK = `uid('qualification', code)` по уникальному code; зависимость investor_loans→investor_basic вставляется после родителя; `ref_id` требований ссылается на реальные статьи/тесты | `gen_knowledge`, контроль — B31/B32 |
| F4 | `contracts.guarantor_id` содержал сериализованный JSON | uuid существующего пользователя либо NULL (JSON удалён) | `gen_contracts`, контроль — A27 |
| F5a | raised_amount ≠ Σ участников в 12 проектах | raised_amount считается ПОСЛЕ генерации участников и равен ровно Σ сумм статусов signed/approved/topped_up | `gen_projects`, A24 |
| F5b | 6 активных участников при slots_total=5 | инвесторы выбираются без повторов, учтённых ≤ slots (автор слот не занимает); цель сбора заведомо больше ёмкости слотов | `gen_projects`, A25 |
| F5c | дубль position=4 в недельном рейтинге | tie-break `-total_points, subject_id` → плотная нумерация 1..N без коллизий | `gen_ratings`, A26/A15 |
| F5d | разрыв машины состояний договоров | события = точный префикс-путь draft→…→status (для overdue: …active→overdue), даты монотонны | `gen_contracts`, B33 |
| F5e | entitlements истекали через 2 дня | раскладка: 2 expired (гейтинг-демо), 1 revoked, остальные active ≥30 дней (до 365) | `gen_rest`, B34 |
| F6 | `SET LOCAL session_replication_role = replica` в обёртке | убран полностью (в т.ч. слово из комментариев дампа — grep даёт 0); целостность — порядком блоков (=порядком вызова gen_*) и честными значениями под CHECK'ы (50–500 тыс, 15–25%, overpay по формуле ЦЛ-09) | `pdata.SqlDump.dump()`, порядок в `py_fallback.build()` |
| F7 | отсутствие данных канонических таблиц | покрыты ВСЕ 48 таблиц схемы (канонический пресет: 21 214 строк); перечень зафиксирован в `schema_cols.json` + реестр PIPELINE в `src/index.ts`; пустых таблиц нет — «объяснить допустимость пустых» не требуется ни для одной | весь генератор, A28 |
| F8 | role_set без R5/R6 | DEMO_PEOPLE + ротация фоновых покрывают Р-1…Р-6 (итог: R1×9,R2×10,R3×14,R4×9,R5×11,R6×10); документ аккаунтов для QA выдан | `pcore.DEMO_PEOPLE`, `docs/qa/seeded_accounts.md`, B37 |
| — | gender ('m','f','na') | НЕ ТРОГАНО (ложное срабатывание ревью); валидатор это проверкой не считает | — |

## pvalidate (инструмент `tools/pvalidate.py`)

Перенесены A01–A22 из asserts.sql + НОВЫЕ: **A23** (замкнутость FK чатов: members/messages→chats,
sender/readers∈members, чат не пустой), **A24** (raised=Σучастников), **A25** (активные≤slots),
**A26** (position уникален в периоде), **A27** (guarantor uuid|NULL), **A28** (покрытие всех таблиц
схемы + наличие/уникальность/NOT NULL `id_client`) и структурные B31–B37 (PK квалификаций, ссылки KB,
машина состояний, даты entitlements, UNIQUE-колонки, полиморфные цели, роли). Зеркала A23–A28,
B31/B33/B34/B37 добавлены и в `asserts.sql` (прогон в реальном Postgres).

Регрессия: на СТАРОМ дефектном дампе pvalidate падает rc=2 с 11 падениями (ловит ровно
заявленные дефекты: A23 31+31 висячих, A24 12 расхождений, A26 week#4×2, A27 JSON, A28 id_client NULL×200,
B31 дубль PK + 12 висячих, B33 AN-2026-001, B34 10 коротких, B37 отсутствие R1/R2/R5/R6, A09, A15).

## Прогоны (as-of 2026-12-14T07:00:00+00:00, seed 20261213)

| Пресет | Строк синтетики | pvalidate | norm_check | Детерминированность |
|---|---|---|---|---|
| `--rows 10` | 4 182 в 48 таблицах | 35/35 ok (rc=0) | все true | cmp двух прогонов идентичен |
| `--rows 60` (канонический) | 21 214 в 48 таблицах | 35/35 ok (rc=0) | все true | cmp двух прогонов идентичен |

TS/py паритет (`tools/check_ts_parity.py`): NS_ROOT, NORM(15), uid×6, iso×3 совпали (независимые
реализации uuid5 на Node crypto vs Python uuid).

## Артефакты

- `scripts/seed/seed_demo.sql` — пересоздан (канонический rows=60, ~5.7 МБ, BEGIN/COMMIT, без GUC-обёрток)
- `scripts/seed/seed_report.json` — пересоздан (таблицы, нормативы, результаты валидации)
- `scripts/seed/asserts.sql` — расширен A23–A28, B31/B33/B34/B37
- `scripts/seed/py_fallback.py`, `pylib/{pcore,pdata,pgen_all}.py` — новый генератор
- `scripts/seed/src/{pcore,pdata,index}.ts` — TS-зеркала (FK-порядок закреплён PIPELINE + checkFkOrder)
- `scripts/seed/tools/{pvalidate,sqldump_parse,export_cols,check_ts_parity}.py`, `schema_cols.json`
- `docs/qa/seeded_accounts.md` — демо-аккаунты по ролям (запрос QA)
