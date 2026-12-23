import { describe, it, expect } from 'vitest';
import { encodeStartParam, encodeInviteParam, decodeStartParam } from './startParam.js';
import { fontSizeFor } from './render.js';

describe('startapp', () => {
  it('кодирует и раскодирует', () => {
    const p = encodeStartParam('aB3dE5gH', '3be348be-7924-48b3-a125-2d8f452af3ba');
    expect(p).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(p.length).toBe(32);
    expect(decodeStartParam(p)).toEqual({ kind: 'share', shortId: 'aB3dE5gH', inviterUserId: '3be348be-7924-48b3-a125-2d8f452af3ba' });
  });
  it('приглашение без анекдота', () => {
    const p = encodeInviteParam('3be348be-7924-48b3-a125-2d8f452af3ba');
    expect(p).toMatch(/^i[A-Za-z0-9_-]{22}$/);
    expect(decodeStartParam(p)).toEqual({ kind: 'invite', inviterUserId: '3be348be-7924-48b3-a125-2d8f452af3ba' });
  });
  it('мусор не принимает', () => {
    expect(decodeStartParam('hello')).toBeNull();
    expect(decodeStartParam(null)).toBeNull();
  });
});

describe('размер шрифта карточки', () => {
  it('короткий крупнее длинного, в пределах 30–64', () => {
    const s = fontSizeFor('Коротко.');
    const l = fontSizeFor('Длинный анекдот. '.repeat(60));
    expect(s).toBe(64);
    expect(l).toBe(30);
    expect(fontSizeFor('Средний '.repeat(25))).toBeGreaterThan(l);
  });
});
