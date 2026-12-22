import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { computeRating, type RatingParams, type SavedItem } from '@ts/core';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { logEvent, sessionIdFrom } from '../feed/events.js';

/**
 * Сохранённые анекдоты (ТЗ, раздел 4.4а).
 * content_stats.saves — сколько человек сейчас держат анекдот в сохранённых; входит в рейтинг с весом E.
 */
export async function savedRoutes(app: FastifyInstance, opts: { config: Config; db: Db }) {
  const { config, db } = opts;
  const params: RatingParams = { a: config.RATING_A, b: config.RATING_B, c: config.RATING_C, d: config.RATING_D, e: config.RATING_E };

  /** Список: сверху последние сохранённые. Заблокированные не показываются (и удаляются при блокировке). */
  app.get('/api/saved', async (req): Promise<SavedItem[]> => {
    const rows = await db.execute<{ id: string; short_id: string; text: string; created_at: string }>(sql`
      select c.id, c.short_id, c.text, f.created_at::text from favorites f join content_items c on c.id = f.content_id
      where f.user_id = ${req.currentUser.id} and c.review_status <> 'blocked'
      order by f.created_at desc limit 1000`);
    await logEvent(db, { userId: req.currentUser.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'saved_open', payload: { count: rows.length } });
    return [...rows].map((r) => ({ card: { id: r.id, shortId: r.short_id, type: 'joke', text: r.text, pool: 'saved' }, savedAt: r.created_at }));
  });

  /** Сохранить (saved: true) или убрать (saved: false). Повторный вызов ничего не меняет. */
  app.post('/api/saved', async (req, reply) => {
    const b = z.object({ contentId: z.string().uuid(), saved: z.boolean(), from: z.enum(['feed', 'saved']).default('feed') }).parse(req.body);
    const u = req.currentUser;
    const sessionId = sessionIdFrom(req.headers['x-session-id']);
    const ok = await db.transaction(async (tx) => {
      const [c] = await tx.execute<{ blocked: boolean }>(sql`select review_status = 'blocked' as blocked from content_items where id = ${b.contentId}`);
      if (!c || (b.saved && c.blocked)) return false;
      const changed = b.saved
        ? await tx.execute(sql`insert into favorites (user_id, content_id) values (${u.id}, ${b.contentId}) on conflict do nothing returning content_id`)
        : await tx.execute(sql`delete from favorites where user_id = ${u.id} and content_id = ${b.contentId} returning content_id`);
      if (!changed.length) return true;
      const [s] = await tx.execute<{ views: number; likes: number; shares: number; saves: number }>(sql`
        update content_stats set saves = greatest(0, saves + ${b.saved ? 1 : -1}) where content_id = ${b.contentId}
        returning views, likes, shares, saves`);
      if (s) await tx.execute(sql`update content_stats set rating = ${computeRating(s, params)}, updated_at = now() where content_id = ${b.contentId}`);
      await logEvent(tx, { userId: u.id, sessionId, type: b.saved ? 'save_add' : 'save_remove', contentId: b.contentId, payload: { from: b.from } });
      return true;
    });
    if (!ok) return reply.code(404).send({ error: 'not_found' });
    return { ok: true };
  });
}
