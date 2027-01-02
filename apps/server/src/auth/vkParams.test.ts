import { describe, it, expect } from 'vitest';
import { validateVkLaunch, signVkParams, VkParamsError } from './vkParams.js';

const SECRET = 'test_protected_key';
const APP_ID = 1234567;
const now = Date.UTC(2026, 11, 19, 12, 0, 0);
const ts = String(Math.floor(now / 1000) - 60);
const base = { vk_app_id: String(APP_ID), vk_user_id: '449335755', vk_ts: ts, vk_platform: 'mobile_android', vk_language: 'ru' };

describe('validateVkLaunch', () => {
  it('принимает правильно подписанные параметры', () => {
    const r = validateVkLaunch(signVkParams(base, SECRET), SECRET, APP_ID, 3600, now);
    expect(r.userId).toBe('449335755');
  });
  it('читает параметр запуска (анекдот и пригласивший)', () => {
    const raw = signVkParams(base, SECRET) + '&startapp=jAbCdEf12uXYZ';
    expect(validateVkLaunch(raw, SECRET, APP_ID, 3600, now).startParam).toBe('jAbCdEf12uXYZ');
  });
  it('отклоняет чужой ключ', () => {
    expect(() => validateVkLaunch(signVkParams(base, SECRET), 'other_key', APP_ID, 3600, now)).toThrow(VkParamsError);
  });
  it('отклоняет подмену пользователя', () => {
    const forged = signVkParams(base, SECRET).replace('vk_user_id=449335755', 'vk_user_id=1');
    expect(() => validateVkLaunch(forged, SECRET, APP_ID, 3600, now)).toThrow(VkParamsError);
  });
  it('отклоняет чужое приложение', () => {
    expect(() => validateVkLaunch(signVkParams(base, SECRET), SECRET, 7654321, 3600, now)).toThrow(/vk_app_id/);
  });
  it('отклоняет устаревшие параметры и отсутствие подписи', () => {
    const old = signVkParams({ ...base, vk_ts: String(Math.floor(now / 1000) - 7200) }, SECRET);
    expect(() => validateVkLaunch(old, SECRET, APP_ID, 3600, now)).toThrow(/устарели/);
    expect(() => validateVkLaunch(new URLSearchParams(base).toString(), SECRET, APP_ID, 3600, now)).toThrow(VkParamsError);
  });
});