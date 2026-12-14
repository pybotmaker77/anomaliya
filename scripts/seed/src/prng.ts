// Детерминированный PRNG (mulberry32) + uuidv5 для идемпотентного засева (G8).
// Паритетен с python-обёрткой py_fallback.py: та же последовательность и те же id.
const M32 = 0xffffffff;

function imul(a: number, b: number): number {
  a >>>= 0; b >>>= 0;
  const r = (a & 0xffff) * (b & 0xffff);
  const hi = ((a >>> 16) * (b & 0xffff) + (a & 0xffff) * (b >>> 16)) & 0xffff;
  return (r + (hi << 16)) >>> 0;
}

export class Rng {
  private st: number;
  constructor(seed: number) { this.st = seed >>> 0; }
  next(): number {
    this.st = (this.st + 0x6d2b79f5) >>> 0;
    const a = this.st;
    let t = imul(a ^ (a >>> 15), a | 1);
    t = (t ^ ((t + imul(t ^ (t >>> 7), 61)) & M32)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, maxIncl: number): number { return min + Math.floor(this.next() * (maxIncl - min + 1)); }
  float(min: number, max: number): number { return min + this.next() * (max - min); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  sample<T>(arr: readonly T[], k: number): T[] {
    const copy = arr.slice();
    this.shuffle(copy);
    return copy.slice(0, Math.min(k, copy.length));
  }
}

// --- uuidv5 (RFC 4122, MD5) без внешних зависимостей -----------------------
import { createHash } from 'node:crypto';

export const BASE_NS = 'c9a76891-68d7-51c0-84d2-fa67636c2a04'; // uuid5(NAMESPACE_URL,'anomaliya-demo-v1')

function nsBytes(ns: string): Buffer {
  const h = ns.replace(/-/g, '');
  const b = Buffer.alloc(16);
  for (let i = 0; i < 16; i++) b[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return b;
}

export function uuidv5(name: string, ns: string = BASE_NS): string {
  // канон RFC 4122 v5 = SHA-1 (совпадает с python uuid.uuid5)
  const d = createHash('sha1').update(nsBytes(ns)).update(Buffer.from(name, 'utf8')).digest();
  const md5 = d.subarray(0, 16);
  md5[6] = (md5[6] & 0x0f) | 0x50;
  md5[8] = (md5[8] & 0x3f) | 0x80;
  const h = Buffer.from(md5).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
