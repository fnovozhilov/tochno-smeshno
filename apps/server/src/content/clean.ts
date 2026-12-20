import { createHash, randomBytes } from 'node:crypto';

// Латинские буквы, похожие на русские (встречаются в анекдотах 1996–1998 годов: «мyдак» с латинской y).
// i → украинская і: в базе есть украинские анекдоты, набранные с латинской i.
const LAT2CYR: Record<string, string> = {
  a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у', k: 'к', u: 'и', m: 'т', n: 'п', i: 'і',
  A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У', I: 'І',
};
// Обратная замена — для английских слов, набранных с русскими буквами («Mаn» с русской а).
const CYR2LAT: Record<string, string> = {
  а: 'a', с: 'c', е: 'e', о: 'o', р: 'p', х: 'x', у: 'y', к: 'k',
  А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X', У: 'Y',
};
const CYR = /[А-Яа-яЁёІі]/g;
const LAT = /[A-Za-z]/g;

/**
 * Исправляет слова, в которых смешаны русские и латинские буквы.
 * Каких букв в слове больше, в ту сторону и меняем; если так нельзя — пробуем наоборот; иначе слово не трогаем.
 */
export function fixMixedScript(text: string): string {
  return text.replace(/[A-Za-zА-Яа-яЁёІі]+/g, (w) => {
    const cyr = w.match(CYR)?.length ?? 0;
    const lat = w.match(LAT)?.length ?? 0;
    if (!cyr || !lat) return w;
    const toLat = () => {
      const f = w.replace(CYR, (ch) => CYR2LAT[ch] ?? ch);
      return /[А-Яа-яЁёІі]/.test(f) ? null : f;
    };
    const toCyr = () => {
      const f = w.replace(LAT, (ch) => LAT2CYR[ch] ?? ch);
      return /[A-Za-z]/.test(f) ? null : f;
    };
    return (lat > cyr ? toLat() ?? toCyr() : toCyr() ?? toLat()) ?? w;
  });
}

/**
 * Склеивает ручные переносы строк внутри фраз: строка, которая начинается
 * со строчной буквы или знака препинания, продолжает предыдущую.
 * Реплики диалога («- …», «— …») и строки после двоеточия не трогаются.
 */
export function joinWrappedLines(text: string): string {
  const lines = text.split('\n').map((l) => l.trim());
  const out: string[] = [];
  for (const l of lines) {
    if (!l) continue;
    const prev = out[out.length - 1];
    const continues = /^[a-zа-яё,.;:!?)»]/.test(l) && prev !== undefined && !prev.endsWith(':');
    if (continues) out[out.length - 1] = `${prev} ${l}`;
    else out.push(l);
  }
  return out.join('\n');
}

/** Полная очистка текста анекдота перед записью в базу. */
export function cleanJokeText(raw: string): string {
  let t = raw.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/\u00a0/g, ' ');
  t = t.replace(/``(.+?)``/gs, '«$1»').replace(/''/g, '"');
  t = fixMixedScript(t);
  t = joinWrappedLines(t);
  t = t.replace(/[ ]{2,}/g, ' ');
  return t.trim();
}

/** Ключ дедупликации: текст без регистра, пробелов и знаков препинания, «ё» = «е». */
export function textHash(text: string): string {
  const norm = text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '');
  return createHash('sha1').update(norm).digest('hex');
}

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Короткий ID для ссылок startapp (только латиница и цифры). */
export function newShortId(len = 8): string {
  const bytes = randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[bytes[i] % 62];
  return s;
}
