import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { StatsResponse, TopicSetting } from '@ts/core';
import type { Db } from '../db/client.js';
import type { Config } from '../config.js';
import { computeStats } from '../stats/stats.js';
import { isAdmin } from '../users.js';
import { logEvent, sessionIdFrom } from '../feed/events.js';
import { isDailyTopEnabled, setDailyTopEnabled } from '../daily/dailyTop.js';

/** Админка (только админ): переключатели тем, статистика, выключатель «Топа дня». */
export async function adminRoutes(app: FastifyInstance, opts: { db: Db; config: Config }) {
  const { db, config } = opts;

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

  app.get('/api/admin/stats', async (req, reply): Promise<StatsResponse> => {
    const q = z.object({ period: z.enum(['today', '7d', '30d']).default('today') }).parse(req.query);
    await logEvent(db, { userId: req.currentUser.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'admin_stats_open', payload: { period: q.period } });
    return computeStats(db, config, q.period);
  });

  /** Общий выключатель рассылки «Топ анекдот дня» (на случай сбоя). */
  app.get('/api/admin/daily-top', async () => ({ enabled: await isDailyTopEnabled(db) }));
  app.post('/api/admin/daily-top', async (req) => {
    const b = z.object({ enabled: z.boolean() }).parse(req.body);
    await setDailyTopEnabled(db, b.enabled, req.currentUser.id);
    await logEvent(db, { userId: req.currentUser.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'daily_top_toggle', payload: { enabled: b.enabled } });
    return { enabled: b.enabled };
  });
}
