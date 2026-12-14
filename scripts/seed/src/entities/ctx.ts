// Общий контекст генерации: ссылки на уже созданные сущности + хелперы дат/id.
import { Rng, uuidv5 } from '../prng.js';
import { SqlDump } from '../out/sql.js';
import { SeedConfig } from '../core.js';

export interface UserRef {
  id: string; idx: number; phone: string; name: string; slug: string;
  gender: 'm' | 'f'; city: string; dir?: string; demo?: string;
}

export interface Ctx {
  cfg: SeedConfig;
  rng: Rng;
  sql: SqlDump;
  asOf: number;                       // «now» показа (--as-of)
  users: UserRef[];
  demo: Record<string, UserRef>;      // по slug из DEMO_ACCOUNTS
  tenIds: string[];
  projectIds: string[];
  contractIds: string[];
  articleIds: string[];
  testArticleIds: string[];
}

export const uid = (key: string): string => uuidv5(key);
export const isoT = (ms: number): string => new Date(ms).toISOString().replace('Z', '+00:00');
export const dDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
