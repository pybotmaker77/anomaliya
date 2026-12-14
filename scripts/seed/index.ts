// CLI генератора синтетики «АномалиЯ» (S4 / D3-01).
//   node --experimental-strip-types index.ts --rows 60 --as-of 2026-12-14T10:00:00+03:00 --out seed.sql
//   node index.ts --dry-run            (CI-прогон без записи)
// Идемпотентность: uuidv5(seed_key) + ON CONFLICT DO NOTHING (G8/ТЗ-SEED-01); даты от --as-of (ТЗ-SYN-04).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Rng } from './prng.js';
import { SqlDump } from './out/sql.js';
import { DEFAULTS, SeedConfig } from './core.js';
import type { Ctx } from './entities/ctx.js';
import { genDicts, genUsers } from './entities/base.js';
import { genBusinesses, genFeed, genStoriesFollows } from './entities/content.js';
import { genProjects, genContracts } from './entities/domain.js';
import { genTens } from './entities/tens.js';
import { genRatings, genChallenges } from './entities/ratings.js';
import { genKnowledge } from './entities/kb.js';
import { genChats, genRest } from './entities/misc.js';

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf('--' + name);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : def ?? '';
}

const rows = Math.max(10, Math.min(100, Number(arg('rows', String(DEFAULTS.rows)))));
const seed = Number(arg('seed', String(DEFAULTS.seed)));
const asOfRaw = arg('as-of');
const asOf = asOfRaw ? new Date(asOfRaw).getTime() : Date.now();
if (Number.isNaN(asOf)) { console.error('bad --as-of'); process.exit(1); }
const outPath = arg('out', 'seed_demo.sql')!;
const dryRun = process.argv.includes('--dry-run');

const cfg: SeedConfig = { rows, seed, asOfMs: asOf, scale: 1 };
const ctx: Ctx = { cfg, rng: new Rng(seed), sql: new SqlDump(asOf), asOf, users: [], demo: {}, tenIds: [], projectIds: [], contractIds: [], articleIds: [], testArticleIds: [] };

// Порядок FK (ТЗ-SEED-03): справочники → users/profiles → businesses → контент → проекты/контракты → десятки → обучение → чаты → календарь → модерация
genDicts(ctx);
genUsers(ctx);
genBusinesses(ctx);
genProjects(ctx);
genFeed(ctx);
genStoriesFollows(ctx);
genContracts(ctx);
genTens(ctx);        // ten_events ПЕРВЫМИ среди агрегатов (R-1)
genRatings(ctx);     // tie-break total→revenue→subject_id (D3-N11)
genChallenges(ctx);
genKnowledge(ctx);
genChats(ctx);
genRest(ctx);

const text = ctx.sql.toString();
if (!dryRun) { mkdirSync(dirname(resolve(outPath)), { recursive: true }); writeFileSync(outPath, text); }
// Отчёт факт/норматив (ТЗ-SEED-06)
const s = ctx.sql.stats;
const line = (e: string, fact: number, norm: string, ok: boolean) => `${ok ? '✓' : '✗'} ${e}: ${fact} (норматив ${norm})`;
console.log([
  line('users', s.get('users') ?? 0, '50–100', (s.get('users') ?? 0) >= 50 || rows < 50),
  line('blog_posts', s.get('blog_posts') ?? 0, '≥200', (s.get('blog_posts') ?? 0) >= 200 || rows < 50),
  line('likes', s.get('likes') ?? 0, '≥1200', (s.get('likes') ?? 0) >= 1200 || rows < 50),
  line('comments', s.get('comments') ?? 0, '≥300', (s.get('comments') ?? 0) >= 300 || rows < 50),
  line('projects', s.get('projects') ?? 0, '10–15', (s.get('projects') ?? 0) >= 10),
  line('contracts', s.get('contracts') ?? 0, '10–15', (s.get('contracts') ?? 0) >= 10),
  line('tens', s.get('tens') ?? 0, '5–7', (s.get('tens') ?? 0) >= 5),
  line('ratings', s.get('ratings') ?? 0, 'tens×3', (s.get('ratings') ?? 0) === 3 * (s.get('tens') ?? 0)),
  line('messages', s.get('messages') ?? 0, '≥400', (s.get('messages') ?? 0) >= 400),
].join('\n'));
console.log(`SQL: ${text.length} bytes → ${dryRun ? '(dry-run)' : outPath}`);
