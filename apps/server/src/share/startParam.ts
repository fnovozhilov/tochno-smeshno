/**
 * Параметр запуска из ссылки «Поделиться»: t.me/<бот>/app?startapp=j<анекдот>u<пригласивший>.
 * j + короткий ID анекдота (8 символов) + u + внутренний ID пользователя в base64url (22 символа) = 32 символа
 * (лимит Telegram — 64, допустимы A-Z a-z 0-9 _ -).
 */
export function encodeStartParam(shortId: string, inviterUserId: string): string {
  const b64 = Buffer.from(inviterUserId.replace(/-/g, ''), 'hex').toString('base64url');
  return `j${shortId}u${b64}`;
}

export function decodeStartParam(p: string | null | undefined): { shortId: string; inviterUserId: string } | null {
  const m = /^j([0-9A-Za-z]{8})u([A-Za-z0-9_-]{22})$/.exec(p ?? '');
  if (!m) return null;
  const hex = Buffer.from(m[2], 'base64url').toString('hex');
  if (hex.length !== 32) return null;
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return { shortId: m[1], inviterUserId: uuid };
}
