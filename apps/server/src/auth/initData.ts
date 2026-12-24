import { createHmac, timingSafeEqual } from 'node:crypto';

/** Пользователь Telegram из initData. */
export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  photo_url?: string;
  /** Пользователь разрешил боту писать ему (флажок при первом входе в Mini App). */
  allows_write_to_pm?: boolean;
}

export interface InitData {
  user: TelegramUser;
  authDate: Date;
  startParam: string | null;
  queryId: string | null;
}

export class InitDataError extends Error {}

/**
 * Проверка подписи initData по алгоритму Telegram:
 * secret = HMAC_SHA256(key="WebAppData", msg=bot_token)
 * hash   = hex(HMAC_SHA256(key=secret, msg=data_check_string)),
 * где data_check_string — все поля, кроме hash, по алфавиту, «ключ=значение» через \n.
 */
export function validateInitData(raw: string, botToken: string, maxAgeSec: number, now = Date.now()): InitData {
  if (!raw) throw new InitDataError('initData пустая');
  const params = new URLSearchParams(raw);
  const hash = params.get('hash');
  if (!hash) throw new InitDataError('В initData нет подписи');
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(dataCheckString).digest();
  const given = Buffer.from(hash, 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new InitDataError('Подпись initData неверна');
  }

  const authDateSec = Number(params.get('auth_date'));
  if (!Number.isFinite(authDateSec) || authDateSec <= 0) throw new InitDataError('Нет auth_date');
  if (maxAgeSec > 0 && now / 1000 - authDateSec > maxAgeSec) throw new InitDataError('initData устарела');

  const userJson = params.get('user');
  if (!userJson) throw new InitDataError('В initData нет пользователя');
  let user: TelegramUser;
  try {
    user = JSON.parse(userJson);
  } catch {
    throw new InitDataError('Поле user не JSON');
  }
  if (typeof user?.id !== 'number') throw new InitDataError('Нет id пользователя');

  return {
    user,
    authDate: new Date(authDateSec * 1000),
    startParam: params.get('start_param'),
    queryId: params.get('query_id'),
  };
}

/** Подписывает initData так же, как Telegram. Нужна для тестов и локальной отладки. */
export function signInitData(fields: Record<string, string>, botToken: string): string {
  const params = new URLSearchParams(fields);
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', createHmac('sha256', secret).update(dataCheckString).digest('hex'));
  return params.toString();
}
