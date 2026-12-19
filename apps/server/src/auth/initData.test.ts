import { describe, it, expect } from 'vitest';
import { validateInitData, signInitData, InitDataError } from './initData.js';

const TOKEN = '123456:TEST-token';
const now = Date.UTC(2026, 11, 19, 12, 0, 0);
const authDate = String(Math.floor(now / 1000) - 60);
const user = JSON.stringify({ id: 449335755, first_name: 'Тест', username: 'tester', language_code: 'ru' });

describe('validateInitData', () => {
  it('принимает правильно подписанные данные', () => {
    const raw = signInitData({ auth_date: authDate, user, start_param: 'j_abc_r_xyz', query_id: 'q1' }, TOKEN);
    const r = validateInitData(raw, TOKEN, 3600, now);
    expect(r.user.id).toBe(449335755);
    expect(r.user.first_name).toBe('Тест');
    expect(r.startParam).toBe('j_abc_r_xyz');
  });
  it('учитывает поле signature (Bot API 8+) в проверке', () => {
    const raw = signInitData({ auth_date: authDate, user, signature: 'abc' }, TOKEN);
    expect(validateInitData(raw, TOKEN, 3600, now).user.id).toBe(449335755);
  });
  it('отклоняет чужой токен', () => {
    const raw = signInitData({ auth_date: authDate, user }, TOKEN);
    expect(() => validateInitData(raw, '999:other', 3600, now)).toThrow(InitDataError);
  });
  it('отклоняет подмену пользователя', () => {
    const raw = signInitData({ auth_date: authDate, user }, TOKEN);
    const forged = raw.replace(encodeURIComponent('449335755'), encodeURIComponent('1'));
    expect(forged).not.toBe(raw);
    expect(() => validateInitData(forged, TOKEN, 3600, now)).toThrow(InitDataError);
  });
  it('отклоняет устаревшие данные', () => {
    const raw = signInitData({ auth_date: String(Math.floor(now / 1000) - 7200), user }, TOKEN);
    expect(() => validateInitData(raw, TOKEN, 3600, now)).toThrow(/устарела/);
  });
  it('отклоняет данные без подписи', () => {
    expect(() => validateInitData(`auth_date=${authDate}`, TOKEN, 3600, now)).toThrow(InitDataError);
  });
});
