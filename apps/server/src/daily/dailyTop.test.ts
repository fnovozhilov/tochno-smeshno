import { describe, expect, it } from 'vitest';
import { GrammyError } from 'grammy';
import { addDays, classifyTelegramError, sendDateFromStartParam, startParamFor } from './dailyTop.js';

describe('«Топ анекдот дня»: даты и метки', () => {
  it('даты: рассылка 25.12 ← выбор 24.12 ← прочитанные 23.12, переходы через месяц и год', () => {
    expect(addDays('2026-12-25', -2)).toBe('2026-12-23');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
  it('метка кнопки «Ещё смешнее →» туда и обратно, укладывается в правила startapp', () => {
    const p = startParamFor('2026-12-25');
    expect(p).toBe('t20261225');
    expect(/^[A-Za-z0-9_-]{1,64}$/.test(p)).toBe(true);
    expect(sendDateFromStartParam(p)).toBe('2026-12-25');
    expect(sendDateFromStartParam('i' + 'x'.repeat(22))).toBeNull();
    expect(sendDateFromStartParam(null)).toBeNull();
  });
  it('ошибки Telegram: 429 — подождать, 403 и «chat not found» — недоступен, прочее — ошибка', () => {
    const err = (code: number, description: string, parameters = {}) =>
      new GrammyError('x', { ok: false, error_code: code, description, parameters }, 'sendMessage', {});
    expect(classifyTelegramError(err(429, 'Too Many Requests', { retry_after: 7 }))).toEqual({ kind: 'retry', waitSec: 7 });
    expect(classifyTelegramError(err(403, 'Forbidden: bot was blocked by the user')).kind).toBe('blocked');
    expect(classifyTelegramError(err(400, 'Bad Request: chat not found')).kind).toBe('blocked');
    expect(classifyTelegramError(err(400, 'Bad Request: message is too long')).kind).toBe('failed');
    expect(classifyTelegramError(new Error('ECONNRESET')).kind).toBe('failed');
  });
});
