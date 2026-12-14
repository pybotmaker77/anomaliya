#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Эмиттер SQL-дампа.

Ключевое изменение hotfix-2 (дефект D3-FIX-6): обёртка больше НЕ содержит
`SET LOCAL session_replication_role = replica`. Вместо отключения проверки FK
соблюдается строгий порядок вставки: блоки INSERT идут в порядке первого обращения
gen_*-функций, а все значения внешних ключей берутся из уже сгенерированных
коллекций ctx. CHECK'ы тоже проходят честно: диапазоны сумм/ставок задаются до
записи строки, а не «проскакиваются» благодаря replica-режиму.
"""
from collections import OrderedDict


class SqlDump:
    def __init__(self, as_of_ms):
        self.blocks = OrderedDict()   # table -> {'cols': [...], 'rows': [[lit,...]]}
        self.as_of = as_of_ms

    @staticmethod
    def iso(ms):
        from pcore import iso
        return iso(ms)

    def table(self, name, cols):
        if name not in self.blocks:
            self.blocks[name] = {'cols': list(cols), 'rows': []}
        return self

    def row(self, name, vals):
        b = self.blocks[name]
        assert list(vals) and len(b['cols']) == len(vals), \
            f'{name}: {len(b["cols"])} колонок vs {len(vals)} значений'
        b['rows'].append(list(vals))

    @property
    def stats(self):
        return OrderedDict((t, len(b['rows'])) for t, b in self.blocks.items())

    def dump(self):
        out = ['-- АномалиЯ · seed — детерминированная синтетика (S4/D3-01, hotfix-2)\n'
               '-- as-of: %s · uuid5 (G8) · is_seed=true · повтор безопасен (ON CONFLICT DO NOTHING)\n'
               '-- FK-порядок соблюдается структурой файла; репликационные GUC-обёртки запрещены\n'
               '-- архитектурой: целостность обеспечивается порядком вставки и честными CHECK.\n'
               'BEGIN;\n' % self.iso(self.as_of)]
        for t, b in self.blocks.items():
            if not b['rows']:
                continue
            out.append('\n-- ── %s (%d) ──\nINSERT INTO %s (%s) VALUES\n'
                       % (t, len(b['rows']), t, ', '.join(b['cols'])))
            out.append(',\n'.join('  (' + ','.join(r) + ')' for r in b['rows']))
            out.append(' ON CONFLICT DO NOTHING;\n')
        out.append('COMMIT;\n')
        return ''.join(out)
