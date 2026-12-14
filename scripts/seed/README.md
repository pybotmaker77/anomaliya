# Генератор синтетики «АномалиЯ» (S4 / задача D3-01)

Детерминированная, идемпотентная синтетика демо-среды: 50–100 пользователей с русскими именами,
200+ постов с лайками/комментариями в окнах свежести, проекты 300 тыс–5 млн ₽, займы 50–500 тыс ₽
под 15–25%, десятки 5–7 с баллами строго из `ten_events`, тарифы 3900/7900/14900 ₽, база знаний,
сертификаты (нормативы ТЗ §3.5.1–3.5.3).

## Запуск

```bash
# Python-порт (без npm; используется в песочницах и CI-контуре без tsc):
python3 py_fallback.py --rows 60 --as-of 2026-12-14T10:00:00+03:00 --out seed_demo.sql
python3 pylib/pvalidate.py seed_demo.sql          # 22 проверки целостности прямо из SQL

# TypeScript CLI (Node ≥22.6, npm i):
npm install && node --experimental-strip-types index.ts --rows 60 --dry-run
node --experimental-strip-types index.ts --rows 60 --out seed_demo.sql
psql "$DATABASE_URL" -f seed_demo.sql && psql "$DATABASE_URL" -f asserts.sql
```

Ключи: `--rows` (масштаб), `--seed` (PRNG, ТЗ-SEED-02), `--as-of` (дата показа, ТЗ-A07-L05),
`--out`, `--dry-run`, `--report report.json` (таблица факт/норматив, ТЗ-SEED-06).

## Гарантии

- **Идемпотентность**: PK = uuidv5(namespace_anomaliya, seed_key) (G8), пачечные
  `INSERT … ON CONFLICT DO NOTHING`; повторный запуск байт-в-байт детерминирован.
- **Консистентность баллов (R-1/D3-N04)**: `tens.season_points`, `ten_members.personal_points`,
  `ratings.total_points/breakdown` пересчитываются из `ten_events`; независимый рандом баллов запрещён.
- **Свежесть дат (ТЗ-SYN-04/A07-L05)**: все даты = `as-of − offset`: 45% постов ≤48ч, 90% ≤14д
  (запас над нормативом 40/80), чаты ≤6ч, истории ≥8 живых, события ≥5 вперёд на 14 дней.
- **Tie-break рейтинга (D3-N11)**: total DESC → revenue DESC → subject_id (uuid стабилен при rename).
- **Пост-seed ассерт-сьют**: `asserts.sql` (A01…A22) падает при любом fail; `pvalidate.py` — тот же
  сьют без Postgres (для CI dry-run).
- **is_seed=true** на каждой строке (сброс A07 чистит только их, ТЗ-SEED-04).

## Структура

```
index.ts            CLI (TS)          py_fallback.py     CLI (py-порт, паритет PRNG/uuidv5)
src/prng.ts         mulberry32+uuidv5 pylib/pcore.py     ── те же алгоритмы (проверено побайтно)
src/names.ts        пулы текстов      seed_config/*.json|yaml  правки тематики/цифр заказчиком (SYN-03, SEED-07)
src/entities/*.ts   по домену         pylib/pgen_*.py    ── порт тех же модулей
src/out/sql.ts      SQL-дампер        pylib/pdata.py     дампер+парсер
asserts.sql         22 проверки в БД  pylib/pvalidate.py 22 проверки в памяти (CI)
```
