/**
 * Параметры запуска t.me/<бот>/app?startapp=… (лимит Telegram — 64 символа, допустимы A-Z a-z 0-9 _ -):
 * - «Поделиться»: j<короткий ID анекдота, 8>u<пригласивший, base64url 22> — 32 символа;
 * - «Пригласить друга»: i<пригласивший, base64url 22> — 23 символа.
 */
const uuidToB64 = (id: string) => Buffer.from(id.replace(/-/g, ''), 'hex').toString('base64url');
function b64ToUuid(b64: string): string | null {
  const hex = Buffer.from(b64, 'base64url').toString('hex');
  if (hex.length !== 32) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function encodeStartParam(shortId: string, inviterUserId: string): string {
  return `j${shortId}u${uuidToB64(inviterUserId)}`;
}

export function encodeInviteParam(inviterUserId: string): string {
  return `i${uuidToB64(inviterUserId)}`;
}

export type StartParam = { kind: 'share'; shortId: string; inviterUserId: string } | { kind: 'invite'; inviterUserId: string };

export function decodeStartParam(p: string | null | undefined): StartParam | null {
  const s = /^j([0-9A-Za-z]{8})u([A-Za-z0-9_-]{22})$/.exec(p ?? '');
  if (s) {
    const inviter = b64ToUuid(s[2]);
    return inviter ? { kind: 'share', shortId: s[1], inviterUserId: inviter } : null;
  }
  const i = /^i([A-Za-z0-9_-]{22})$/.exec(p ?? '');
  if (i) {
    const inviter = b64ToUuid(i[1]);
    return inviter ? { kind: 'invite', inviterUserId: inviter } : null;
  }
  return null;
}
