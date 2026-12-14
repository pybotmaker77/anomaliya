#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Экспорт схемы колонок (имена + вид значения) из эталонного seed_demo.sql в schema_cols.json.
Нужен генератору, чтобы эмиттер значений печатал литералы ровно в тех же обёртках (::timestamptz,
ARRAY[...]::varchar[], '::jsonb'), что принимала схема. Запуск:
    python3 tools/export_cols.py ../seed_demo.sql ../schema_cols.json
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sqldump_parse import VALUES_RE, read_literal, _skip_ws  # noqa: E402

UUID_RE = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
TS_RE = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+-]\d{2}:\d{2}|Z)$')


def read_token(s, i):
    """Как read_literal, но возвращает ТОКЕН ЦЕЛИКОМ (с кастом ::type), чтобы классифицировать вид."""
    i = _skip_ws(s, i)
    if s[i] == "'":
        val, j = read_literal(s, i)
        tok = s[i:j]
        return val, tok, j
    val, j = read_literal(s, i)
    return val, s[i:j].strip(), j


def classify(tok, col):
    low = col.lower()
    if tok in ('NULL', ''):
        base = 'null'
    elif UUID_RE.match(tok):
        base = 'uuid'
    elif TS_RE.match(tok):
        base = 'ts_cast' if '::timestamptz' in tok else 'ts_plain'
    elif tok.endswith('::jsonb'):
        base = 'jsonb'
    elif tok.startswith('ARRAY['):
        base = 'uuidarr' if 'uuid' in low or low.endswith('_ids') or low == 'read_by' else 'textarr'
    elif tok in ('true', 'false'):
        base = 'bool'
    elif re.match(r'^-?\d+$', tok):
        base = 'int'
    elif re.match(r'^-?\d*\.\d+$', tok):
        base = 'num'
    else:
        base = 'str'
    # nullable-варианты: kolонка допускает NULL (по имени — внешний ключ/дата)
    nullable = low.endswith(('_id', '_at', '_by')) and low != 'id' and base != 'null'
    return base + '_or_null' if (nullable and base in ('uuid', 'ts_cast', 'ts_plain', 'str', 'jsonb')) else base


def main(src, dst):
    text = open(src, encoding='utf-8').read()
    out = {}
    pos = 0
    while True:
        m = VALUES_RE.search(text, pos)
        if not m:
            break
        table, cols = m.group(1), [c.strip() for c in m.group(2).split(',')]
        i = _skip_ws(text, m.end())
        assert text[i] == '('
        i += 1
        kinds = {}
        for c in cols:
            _, tok, i = read_token(text, i)
            kinds[c] = classify(tok, c)
            i = _skip_ws(text, i)
            if text[i] == ',':
                i += 1
        out[table] = {'cols': cols, 'kinds': kinds}
        # доходим до ';'
        while text[i] != ';':
            if text[i] == "'":
                _, i = read_literal(text, i)
                continue
            i += 1
        pos = i + 1
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1, sort_keys=True)
    print(f'{dst}: {len(out)} таблиц, {sum(len(v["cols"]) for v in out.values())} колонок')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
