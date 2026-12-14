// pcore.ts — TypeScript-зеркало pylib/pcore.py (D3 hotfix-2).
// Синхронность с python-портом обязательна (G8): одинаковые пространства имён uuid5,
// одинаковый splitmix64, одинаковый формат дат. Паритет проверяет tools/check_ts_parity.py.
// UUID v5 реализован на crypto.subtle SHA-1 (Node ≥ 19), без внешних зависимостей.

export const NS_ROOT = '7b0dd1e2-2c4f-5a1b-9e3d-0a6f1c2b3d4e';
const NS_PREFIX = 'anomaliya/ns/';

export const H = 3600 * 1000;
export const D = 24 * H;

export interface Norm { [k: string]: number }
export const NORM: Norm = {
  users_min_full: 50, posts_per_user: 20, likes_per_user: 200, stories_live_min: 8,
  projects: 12, contracts: 12, tens: 5, chats_direct: 15, chats_group: 5, chats_project: 5,
  chats_contract: 5, upcoming_events_min: 5, fresh_posts_share_pct: 80,
  fresh_posts_window_d: 14, active_entitlement_days_min: 30,
};

// ── splitmix64 (идентичен pcore.Rng) ──────────────────────────────────────────────────
const M64 = (1n << 64n) - 1n;
export class Rng {
  private s: bigint;
  constructor(seed: number | bigint) { this.s = BigInt(seed) & M64; }
  next(): bigint {
    this.s = (this.s + 0x9E3779B97F4A7C15n) & M64;
    let z = this.s;
    z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M64;
    z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M64;
    return z ^ (z >> 31n);
  }
  below(n: number): number { return Number(this.next() % BigInt(n)); }
  range(lo: number, hi: number): number { return lo + this.below(hi - lo + 1); }
  choice<T>(seq: readonly T[]): T { return seq[this.below(seq.length)]; }
  pick<T>(seq: readonly T[], k: number): T[] {
    const a = [...seq]; k = Math.min(k, a.length);
    for (let i = 0; i < k; i++) { const j = i + this.below(a.length - i); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, k);
  }
  chance(num: number, den = 100): boolean { return this.below(den) < num; }
}

// ── sha1 → uuid5 (RFC 4122) ───────────────────────────────────────────────────────────
async function sha1(bytes: Uint8Array): Promise<Uint8Array> {
  const subtle = (globalThis as any).crypto?.subtle;
  if (!subtle) throw new Error('crypto.subtle недоступен: Node >= 19');
  const buf = await subtle.digest('SHA-1', bytes as unknown as ArrayBuffer);
  return new Uint8Array(buf);
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function bytesToUuid(b: Uint8Array): string {
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function applyV5(digest: Uint8Array): Uint8Array {
  const b = digest.slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;   // версия 5
  b[8] = (b[8] & 0x3f) | 0x80;   // variant RFC 4122
  return b;
}
const toHexUuid = (b: Uint8Array): string => bytesToUuid(b);

async function uuid5Bytes(nsUuidHex: string, value: string): Promise<Uint8Array> {
  const nsBytes = hexToBytes(nsUuidHex.replace(/-/g, ''));
  const msg = new Uint8Array(nsBytes.length + value.length);
  msg.set(nsBytes, 0);
  msg.set(new TextEncoder().encode(value), nsBytes.length);
  return applyV5(await sha1(msg));
}

/** Пространство имён домена = uuid5(NS_ROOT, 'anomaliya/ns/<domain>') — как pcore.ns. */
export async function ns(name: string): Promise<string> {
  return toHexUuid(await uuid5Bytes(NS_ROOT, NS_PREFIX + name));
}

/** Детерминированный uuid5 — побайтово равный pcore.uid(domain, key). */
export async function uid(domain: string, key: string | number): Promise<string> {
  const nsB = await uuid5Bytes(NS_ROOT, NS_PREFIX + domain);
  return toHexUuid(await uuid5Bytes(bytesToUuid(nsB), String(key)));
}

// ── даты (UTC ISO с явным смещением; идентично pcore.iso) ─────────────────────────────
export function iso(ms: number): string {
  const d = new Date(Math.trunc(ms));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T` +
         `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}+00:00`;
}
export const day = (ms: number): string => iso(ms).slice(0, 10);

// ── SQL-литералы ───────────────────────────────────────────────────────────────────────
export const q = (s: string | number | boolean): string =>
  typeof s === 'boolean' ? (s ? 'true' : 'false') : `'${String(s).replace(/'/g, "''")}'`;
export const arr = (items: string[]): string =>
  items.length ? `ARRAY[${items.map(q).join(',')}]::varchar[]` : 'ARRAY[]::varchar[]';
export const js = (o: unknown): string => `${q(JSON.stringify(o))}::jsonb`;
export const ts = (ms: number): string => `${q(iso(ms))}::timestamptz`;
