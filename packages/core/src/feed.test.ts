import { describe, it, expect } from 'vitest';
import { composeBatch } from './feed.js';

const range = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`);

describe('composeBatch', () => {
  it('15% новинок, остальное — лучшие по рейтингу', () => {
    const b = composeBatch({ new: range('n', 50), top: range('t', 50), rest: range('r', 50) }, 20, 0.15);
    expect(b).toHaveLength(20);
    expect(b.filter((x) => x.pool === 'new')).toHaveLength(3);
    expect(b.filter((x) => x.pool === 'top')).toHaveLength(17);
    expect(b.filter((x) => x.pool === 'top').map((x) => x.item)).toEqual(range('t', 17));
  });
  it('новинки вкраплены, а не идут подряд в начале', () => {
    const b = composeBatch({ new: range('n', 50), top: range('t', 50), rest: [] }, 20, 0.15);
    const pos = b.map((x, i) => (x.pool === 'new' ? i : -1)).filter((i) => i >= 0);
    expect(pos[0]).toBeGreaterThan(0);
    expect(pos[pos.length - 1] - pos[0]).toBeGreaterThan(5);
  });
  it('нет вышедших из новинок выше среднего — показываются новинки (правило «хуже среднего»)', () => {
    const b = composeBatch({ new: range('n', 50), top: [], rest: range('r', 50) }, 20, 0.15);
    expect(b.every((x) => x.pool === 'new')).toBe(true);
    expect(b.map((x) => x.item)).toEqual(range('n', 20));
  });
  it('новинки кончились — добор лучшими, затем остальными', () => {
    const b = composeBatch({ new: range('n', 1), top: range('t', 5), rest: range('r', 50) }, 20, 0.15);
    expect(b).toHaveLength(20);
    expect(b.filter((x) => x.pool === 'rest')).toHaveLength(14);
  });
  it('всё кончилось — пустая пачка', () => {
    expect(composeBatch({ new: [], top: [], rest: [] }, 20, 0.15)).toEqual([]);
  });
  it('без повторов внутри пачки', () => {
    const b = composeBatch({ new: range('n', 3), top: range('t', 3), rest: range('r', 3) }, 20, 0.15);
    expect(new Set(b.map((x) => x.item)).size).toBe(b.length);
  });
});
