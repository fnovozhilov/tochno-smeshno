import { describe, it, expect } from 'vitest';
import { encodeStartParam, encodeInviteParam, decodeStartParam } from './startParam.js';
import { fitFontSize, MAX_FONT, MIN_FONT } from './render.js';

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
  it('короткий крупнее длинного, в пределах MIN_FONT–MAX_FONT', async () => {
    const s = await fitFontSize('Коротко.');
    const l = await fitFontSize('— Реплика, короткая.\n'.repeat(60));
    expect(s).toBe(MAX_FONT);
    expect(l).toBe(MIN_FONT);
    expect(await fitFontSize('Средний '.repeat(25))).toBeGreaterThan(l);
  });
});
