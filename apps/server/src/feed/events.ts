import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { events, sessions } from '../db/schema.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Exec = Db | Tx;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function sessionIdFrom(header: unknown): string | null {
  return typeof header === 'string' && UUID.test(header) ? header : null;
}

/** Начало сессии: при каждом открытии Mini App. */
export async function startSession(db: Exec, userId: string, platform: string): Promise<string> {
  const [s] = await db.insert(sessions).values({ userId, platform }).returning({ id: sessions.id });
  return s.id;
}

/** Запись в журнал событий (ТЗ, лист «События»). Журнал не удаляется. */
export async function logEvent(
  db: Exec,
  e: { userId: string; sessionId: string | null; type: string; contentId?: string | null; payload?: unknown; platform?: string },
) {
  await db.insert(events).values({
    userId: e.userId,
    sessionId: e.sessionId,
    type: e.type,
    contentId: e.contentId ?? null,
    feedItemKind: e.contentId ? 'content' : null,
    payload: e.payload ?? null,
    platform: e.platform ?? 'telegram',
  });
  if (e.sessionId) {
    await db.execute(sql`update sessions set last_event_at = now() where id = ${e.sessionId} and user_id = ${e.userId}`);
  }
}
