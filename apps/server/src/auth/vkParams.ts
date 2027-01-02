import { createHmac, timingSafeEqual } from 'node:crypto';

/** Данные запуска Mini App VK после проверки подписи. */
export interface VkLaunch {
  userId: string;
  authDate: Date;
  /** Параметр запуска (анекдот/пригласивший). В VK не подписывается, поэтому это только подсказка. */
  startParam: string | null;
}

export class VkParamsError extends Error {}

/** Пары «ключ=значение» из исходной строки запуска — кодирование сохраняем как есть. */
function rawPairs(raw: string): [string, string][] {
  return raw
    .replace(/^\?/, '')
    .split('&')
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf('=');
      return i === -1 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)];
    });
}

const byKey = ([a]: [string, string], [b]: [string, string]) => (a < b ? -1 : a > b ? 1 : 0);

/** Строка проверки: только vk_-параметры, по алфавиту, через «&», в исходном кодировании. */
function checkStringRaw(raw: string): string {
  return rawPairs(raw).filter(([k]) => k.startsWith('vk_')).sort(byKey).map(([k, v]) => `${k}=${v}`).join('&');
}

/** То же, но с нормализованным кодированием (некоторые клиенты кодируют иначе). */
function checkStringNormalized(raw: string): string {
  const vk = [...new URLSearchParams(raw).entries()].filter(([k]) => k.startsWith('vk_')).sort(byKey);
  return new URLSearchParams(vk).toString();
}

/** sign = base64url(HMAC_SHA256(защищённый_ключ, строка_проверки)) без «=» на конце. */
function signOf(check: string, secret: string): string {
  return createHmac('sha256', secret).update(check).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

function decodeSafe(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/**
 * Проверка параметров запуска VK: подпись sign считается только по vk_-параметрам
 * на защищённом ключе приложения (кабинет разработчика VK → Настройки).
 */
export function validateVkLaunch(raw: string, secret: string, appId: number, maxAgeSec: number, now = Date.now()): VkLaunch {
  if (!raw) throw new VkParamsError('Параметры запуска VK пусты');
  if (!secret) throw new VkParamsError('Не задан VK_APP_SECRET');
  const pairs = rawPairs(raw);
  const signPair = pairs.find(([k]) => k === 'sign');
  if (!signPair || !signPair[1]) throw new VkParamsError('В параметрах запуска нет подписи');
  const given = decodeSafe(signPair[1]);
  if (!safeEqual(given, signOf(checkStringRaw(raw), secret)) && !safeEqual(given, signOf(checkStringNormalized(raw), secret))) {
    throw new VkParamsError('Подпись параметров запуска VK неверна');
  }

  const map = new Map(pairs.map(([k, v]) => [k, decodeSafe(v)]));
  const userId = map.get('vk_user_id') ?? '';
  if (!/^\d+$/.test(userId)) throw new VkParamsError('Нет vk_user_id');
  if (Number(map.get('vk_app_id')) !== appId) throw new VkParamsError('vk_app_id не совпадает с настройкой');
  const ts = Number(map.get('vk_ts'));
  if (!Number.isFinite(ts) || ts <= 0) throw new VkParamsError('Нет vk_ts');
  if (maxAgeSec > 0 && now / 1000 - ts > maxAgeSec) throw new VkParamsError('Параметры запуска VK устарели');

  const startParam = map.get('startapp') ?? map.get('start_param') ?? map.get('hash') ?? null;
  return { userId, authDate: new Date(ts * 1000), startParam: startParam || null };
}

/** Подписывает параметры так же, как VK. Нужна для тестов и локальной отладки. */
export function signVkParams(fields: Record<string, string>, secret: string): string {
  const raw = new URLSearchParams(fields).toString();
  return `${raw}&sign=${signOf(checkStringRaw(raw), secret)}`;
}