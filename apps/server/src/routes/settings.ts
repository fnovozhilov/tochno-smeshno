import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { UserSettings } from '@ts/core';
import type { Db } from '../db/client.js';
import { logEvent, sessionIdFrom } from '../feed/events.js';

type Exec = Pick<Db, 'execute'>;

export async function readSettings(db: Exec, userId: string): Promise<UserSettings> {
  const [r] = await db.execute<{ swipe_mode: 'swipe' | 'buttons' }>(sql`select swipe_mode from user_settings where user_id = ${userId}`);
  return { swipeMode: r?.swipe_mode ?? 'swipe' };
}

/** Настройки (ТЗ, раздел «Настройки»): режим перелистывания — свайпы или стрелки. */
export async function settingsRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;
  app.get('/api/settings', async (req): Promise<UserSettings> => readSettings(db, req.currentUser.id));
  app.post('/api/settings', async (req): Promise<UserSettings> => {
    const b = z.object({ swipeMode: z.enum(['swipe', 'buttons']) }).parse(req.body);
    await db.execute(sql`
      insert into user_settings (user_id, swipe_mode) values (${req.currentUser.id}, ${b.swipeMode})
      on conflict (user_id) do update set swipe_mode = excluded.swipe_mode, updated_at = now()`);
    await logEvent(db, { userId: req.currentUser.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'settings_change', payload: b });
    return readSettings(db, req.currentUser.id);
  });
}
