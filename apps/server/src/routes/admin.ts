import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { TopicSetting } from '@ts/core';
import type { Db } from '../db/client.js';
import { isAdmin } from '../users.js';
import { logEvent, sessionIdFrom } from '../feed/events.js';

/** Админка: переключатели тем (только админ). Статистика — этап 7. */
export async function adminRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts;

  app.addHook('preHandler', async (req, reply) => {
    if (req.url.startsWith('/api/admin/') && !isAdmin(req.currentUser)) return reply.code(403).send({ error: 'forbidden' });
  });

  app.get('/api/admin/topics', async (): Promise<TopicSetting[]> => {
    const rows = await db.execute<{ label: string; enabled: boolean; count: number }>(sql`
      select t.label, t.enabled, coalesce(n.count, 0)::int as count
      from topic_settings t
      left join (select label, count(distinct content_id) as count from content_labels where flagged group by label) n on n.label = t.label
      order by count desc`);
    return [...rows];
  });

  app.post('/api/admin/topics', async (req, reply) => {
    const b = z.object({ label: z.string().min(1).max(40), enabled: z.boolean() }).parse(req.body);
    const u = req.currentUser;
    const r = await db.execute(sql`
      update topic_settings set enabled = ${b.enabled}, updated_by = ${u.id}, updated_at = now()
      where label = ${b.label} returning label`);
    if (!r.length) return reply.code(404).send({ error: 'not_found' });
    await logEvent(db, { userId: u.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'admin_topic_toggle', payload: { label: b.label, enabled: b.enabled } });
    return { ok: true };
  });
}
