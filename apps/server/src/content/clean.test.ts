import { describe, it, expect } from 'vitest';
import { cleanJokeText, fixMixedScript, joinWrappedLines, textHash, newShortId } from './clean.js';

describe('очистка текста', () => {
  it('склеивает перенос внутри фразы', () => {
    expect(joinWrappedLines('придет этот человек к нашей\nдочери, достаточно')).toBe('придет этот человек к нашей дочери, достаточно');
  });
  it('не склеивает реплики диалога и строку после двоеточия', () => {
    expect(joinWrappedLines('Джентельмен:\n- Девушка, прикройте колени.\n- Нет.')).toBe('Джентельмен:\n- Девушка, прикройте колени.\n- Нет.');
    expect(joinWrappedLines('Муж:\nжена дома?')).toBe('Муж:\nжена дома?');
  });
  it('заменяет латинские буквы в русских словах', () => {
    expect(fixMixedScript('Он мyдак, а y меня сеpвеp')).toBe('Он мудак, а y меня сервер');
  });
  it('английское слово с русской буквой делает латинским', () => {
    expect(fixMixedScript('Mаn')).toBe('Man');
  });
  it('украинские слова с латинской i', () => {
    expect(fixMixedScript('oбpiз вiн')).toBe('обріз він');
  });
  it('не трогает английские слова', () => {
    expect(fixMixedScript('Windows и Linux')).toBe('Windows и Linux');
  });
  it('заменяет двойные обратные кавычки на ёлочки', () => {
    expect(cleanJokeText('сказать ``Да``, а')).toBe('сказать «Да», а');
  });
  it('хэш не зависит от регистра, пробелов, знаков и ё', () => {
    expect(textHash('Ёлка, — сказал он!')).toBe(textHash('елка сказал он'));
    expect(textHash('елка')).not.toBe(textHash('палка'));
  });
  it('короткий ID — 8 символов латиницы и цифр', () => {
    expect(newShortId()).toMatch(/^[0-9a-zA-Z]{8}$/);
  });
});
