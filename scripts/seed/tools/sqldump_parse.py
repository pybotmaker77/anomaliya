#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Разбор seed_demo.sql в модель «таблица -> строки словарей».
Инструмент диагностики/регенерации: читает литералы VALUES, понимает '' -escape,
$$-блоки, касты ::type. Никаких внешних зависимостей."""
import re

VALUES_RE = re.compile(r"INSERT\s+INTO\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)\s*VALUES", re.I)


def _skip_ws(s, i):
    while i < len(s) and s[i] in ' \t\r\n':
        i += 1
    return i


def read_literal(s, i):
    """Читает один литерал/значение из позиции i. Возвращает (raw_text, next_i).
    raw_text — исходный текст без обёртки каста ::xxx и без внешних кавычек строк."""
    i = _skip_ws(s, i)
    if i >= len(s):
        raise ValueError('eof in literal')
    c = s[i]
    if c == "'":
        j = i + 1
        buf = []
        while True:
            if s[j] == "'":
                if j + 1 < len(s) and s[j + 1] == "'":
                    buf.append("'")
                    j += 2
                    continue
                j += 1
                break
            buf.append(s[j])
            j += 1
        raw = ''.join(buf)
        j = _skip_ws(s, j)
        if s.startswith('::', j):
            k = j + 2
            while k < len(s) and (s[k].isalnum() or s[k] == '_' or s[k] in '[]'):
                k += 1
            j = k
        return raw, j
    # нестроковое значение: до ближайшей , или ) на этом уровне
    j = i
    depth = 0
    while j < len(s):
        ch = s[j]
        if ch == "'" :
            _, j = read_literal(s, j)
            continue
        if ch in '([':
            depth += 1
        elif ch in ')]':
            if depth == 0:
                break
            depth -= 1
        elif ch == ',' and depth == 0:
            break
        j += 1
    raw = s[i:j].strip()
    m = re.match(r'^(.*?)::[a-zA-Z_][a-zA-Z0-9_\[\]]*$', raw, re.S)
    if m:
        raw = m.group(1).strip()
    return raw, j


def parse_dump(text):
    """-> {table: {'cols': [...], 'rows': [ {col: value} ], 'order': n}}"""
    out = {}
    pos = 0
    while True:
        m = VALUES_RE.search(text, pos)
        if not m:
            break
        table = m.group(1)
        cols = [c.strip().strip('"') for c in m.group(2).split(',')]
        i = m.end()
        rows = out.setdefault(table, {'cols': cols, 'rows': []})
        if rows['cols'] != cols:
            rows['cols'] = cols  # разные списки колонок — фиксируем последний
        while True:
            i = _skip_ws(text, i)
            if text[i] != '(':
                raise ValueError(f'expected ( at {i} near {text[i:i+40]!r}')
            i += 1
            vals = []
            while True:
                raw, i = read_literal(text, i)
                vals.append(raw)
                i = _skip_ws(text, i)
                if text[i] == ',':
                    i += 1
                    continue
                if text[i] == ')':
                    i += 1
                    break
                raise ValueError(f'unexpected {text[i:i+30]!r} at {i}')
            rec = dict(zip(cols, vals))
            rows['rows'].append(rec)
            i = _skip_ws(text, i)
            if text[i] == ',':
                i += 1
                continue
            # хвост предложения: ON CONFLICT ... / RETURNING ... до ';'
            while text[i] != ';':
                if text.startswith('--', i):
                    while i < len(text) and text[i] != '\n':
                        i += 1
                    continue
                if text[i] == "'":
                    _, i = read_literal(text, i)
                    continue
                i += 1
            i += 1
            break
        pos = i
    return out


if __name__ == '__main__':
    import sys, json
    d = parse_dump(open(sys.argv[1], encoding='utf-8').read())
    for t, v in d.items():
        print(t, len(v['rows']))
