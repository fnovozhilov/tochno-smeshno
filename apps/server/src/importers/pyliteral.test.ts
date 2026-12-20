import { describe, it, expect } from 'vitest';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parsePyColumns } from './pyliteral.js';

describe('parsePyColumns', () => {
  it('разбирает колонки, экранирование и числа', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'py-'));
    const f = path.join(dir, 'a.json');
    writeFileSync(f, `{'n': [1, -8, 2.5, nan, None], 'text': ['a\\nb', "it's", 'q\\'x', '\\xe9\\u0436\\U0001f600', 'кириллица'], 'b': [True, False]}`);
    const got: Record<string, unknown[]> = {};
    await parsePyColumns(f, (c, v) => (got[c] ??= []).push(v));
    expect(got.n.slice(0, 3)).toEqual([1, -8, 2.5]);
    expect(Number.isNaN(got.n[3])).toBe(true);
    expect(got.n[4]).toBeNull();
    expect(got.text).toEqual(['a\nb', "it's", "q'x", 'éж😀', 'кириллица']);
    expect(got.b).toEqual([true, false]);
  });
});
