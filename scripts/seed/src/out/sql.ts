// Дамп строк в supabase-совместимый seed.sql: пачки INSERT ... ON CONFLICT DO NOTHING.
// Каждая строка получает id (uuidv5 от seed_key), created_at/updated_at и is_seed=true (G0/G8).
import { uuidv5 } from '../prng.js';

type Cell = string | number | boolean | null | string[] | { __json: string };

export interface RowMeta { seedKey: string; createdAtMs: number; updatedAtMs?: number }

export class SqlDump {
  public chunks: string[] = [];
  public stats = new Map<string, number>();

  constructor(private asOfMs: number) {}

  j(v: unknown): Cell { return { __json: JSON.stringify(v) }; }
  cast(t: string, v: string): Cell { return { __cast: [t, v] }; }

  esc(s: string): string { return `'${s.replace(/'/g, "''")}'`; }

  cell(v: Cell): string {
    if (v === null) return 'NULL';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (Array.isArray(v)) return v.length ? `ARRAY[${v.map((x) => this.esc(x)).join(',')}]:varchar[]` : `'{}':varchar[]`;
    if ('__json' in v) return `${this.esc(v.__json)}::jsonb`;
    if ('__cast' in v) return `${this.esc(v[1] ?? v[0])}`; // unused branch guard
    return this.esc(String(v));
  }

  // Универсальная вставка служебных колонок G0 поверх бизнес-полей.
  insert(table: string, cols: string[], rows: Array<Record<string, Cell>>, meta: (r: Record<string, Cell>, i: number) => RowMeta, batch = 50): void {
    const allCols = ['id', ...cols, 'created_at', 'updated_at', 'is_seed'];
    let n = 0;
    for (let b = 0; b < rows.length; b += batch) {
      const slice = rows.slice(b, b + batch);
      const values = slice.map((r, i) => {
        const m = meta(r, b + i);
        const id = uuidv5(m.seedKey);
        const upd = m.updatedAtMs ?? m.createdAtMs;
        const cells = [`'${id}'`, ...cols.map((c) => this.cell(r[c] ?? null)),
          `${this.esc(iso(m.createdAtMs))}::timestamptz`, `${this.esc(iso(upd))}::timestamptz`, 'true'];
        return `(${cells.join(',')})`;
      }).join(',\n  ');
      this.chunks.push(`INSERT INTO ${table} (${allCols.join(', ')}) VALUES\n  ${values}\nON CONFLICT DO NOTHING;`);
    }
    this.stats.set(table, (this.stats.get(table) ?? 0) + rows.length);
  }

  toString(): string {
    return [
      '-- АномалиЯ · seed.sql — детерминированная синтетика (Генератор S4/D3-01).',
      `-- as-of: ${iso(this.asOfMs)} · uuidv5 идемпотентность (G8) · is_seed=true везде`,
      '-- Повторный запуск безопасен: ON CONFLICT DO NOTHING.',
      'BEGIN;',
      'SET LOCAL session_replication_role = replica; -- засев обходит триггеры счётчиков: счётчики уже консистентны',
      ...this.chunks,
      'RESET session_replication_role;',
      'COMMIT;',
      '',
    ].join('\n');
  }
}

export function iso(ms: number): string { return new Date(ms).toISOString().replace('Z', '+00:00'); }
