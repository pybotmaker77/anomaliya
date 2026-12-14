// pdata.ts — TypeScript-зеркало pylib/pdata.py (SqlDump).
// Тот же контракт: блоки INSERT складываются в порядке первого обращения к таблице,
// строки догружаются в свой блок, FK-порядок = порядок таблиц в потоке (F6).
// session_replication_role не используется — обёртка только BEGIN/COMMIT.

import { iso } from './pcore';

export interface Block { cols: string[]; rows: string[][] }

export class SqlDump {
  readonly blocks = new Map<string, Block>();
  constructor(readonly asOf: number) {}

  table(name: string, cols: string[]): this {
    if (!this.blocks.has(name)) this.blocks.set(name, { cols: [...cols], rows: [] });
    return this;
  }

  row(name: string, vals: string[]): void {
    const b = this.blocks.get(name);
    if (!b) throw new Error(`table ${name} not opened`);
    if (b.cols.length !== vals.length) {
      throw new Error(`${name}: ${b.cols.length} колонок vs ${vals.length} значений`);
    }
    b.rows.push([...vals]);
  }

  get stats(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [t, b] of this.blocks) out[t] = b.rows.length;
    return out;
  }

  dump(): string {
    const out: string[] = [
      '-- АномалиЯ · seed — детерминированная синтетика (S4/D3-01, hotfix-2)\n',
      `-- as-of: ${iso(this.asOf)} · uuid5 (G8) · is_seed=true · повтор безопасен (ON CONFLICT DO NOTHING)\n`,
      '-- FK-порядок соблюдается структурой файла; репликационные GUC-обёртки запрещены\n',
      '-- архитектурой: целостность обеспечивается порядком вставки и честными CHECK.\n',
      'BEGIN;\n',
    ];
    for (const [t, b] of this.blocks) {
      if (!b.rows.length) continue;
      out.push(`\n-- ── ${t} (${b.rows.length}) ──\nINSERT INTO ${t} (${b.cols.join(', ')}) VALUES\n`);
      out.push(b.rows.map(r => '  (' + r.join(',') + ')').join(',\n'));
      out.push(' ON CONFLICT DO NOTHING;\n');
    }
    out.push('COMMIT;\n');
    return out.join('');
  }
}
