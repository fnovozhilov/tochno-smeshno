import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { FeedResponse, RatingParams } from '@ts/core';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import type { FeedStrategy } from '../feed/strategy.js';
import { recordReaction, recordView } from '../feed/reactions.js';
import { logEvent, sessionIdFrom } from '../feed/events.js';
import { blockContent, complaintQueue, markChecked, recheckQueue } from '../feed/staff.js';
import { isStaff, staffRole } from '../users.js';
import { sql } from 'drizzle-orm';

const uuid = z.string().uuid();
const pool = z.enum(['new', 'top', 'rest', 'shared', 'reports', 'recheck', 'saved']).optional();
const mode = z.enum(['normal', 'recheck']).default('normal');

export async function feedRoutes(app: FastifyInstance, opts: { config: Config; db: Db; strategy: FeedStrategy }) {
  const { config, db, strategy } = opts;
  const params: RatingParams = { a: config.RATING_A, b: config.RATING_B, c: config.RATING_C, d: config.RATING_D, e: config.RATING_E };

  /**
   * Следующая пачка. exclude — анекдоты, которые уже лежат в очереди у клиента.
   * mode=recheck — перепроверка запрещенки (только админ и модератор).
   * У админа и модератора в обоих режимах сначала идёт очередь жалоб.
   */
  app.get('/api/feed', async (req, reply): Promise<FeedResponse | void> => {
    const q = z.object({ exclude: z.string().optional(), mode }).parse(req.query);
    const u = req.currentUser;
    const exclude = (q.exclude ?? '').split(',').filter((id) => uuid.safeParse(id).success).slice(0, 200);
    const size = config.FEED_BATCH_SIZE;
    let cards;
    if (q.mode === 'recheck' && !isStaff(u)) return reply.code(403).send({ error: 'forbidden' });
    if (isStaff(u)) {
      // Жалобы клиентов идут первыми в любом режиме — и в обычной ленте, и в перепроверке.
      const complaints = await complaintQueue(db, u.id, exclude, size);
      const skip = [...exclude, ...complaints.map((c) => c.id)];
      const rest =
        complaints.length >= size
          ? []
          : q.mode === 'recheck'
            ? await recheckQueue(db, config, u.id, skip, size - complaints.length)
            : await strategy.nextBatch(u.id, skip);
      cards = [...complaints, ...rest].slice(0, size);
    } else {
      cards = await strategy.nextBatch(u.id, exclude);
    }
    const exhausted = cards.length === 0 && exclude.length === 0;
    if (exhausted) {
      await logEvent(db, { userId: u.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'feed_exhausted', payload: { mode: q.mode } });
    }
    return { items: cards.map((card) => ({ kind: 'content', card })), exhausted };
  });

  /** Показ карточки. */
  app.post('/api/feed/view', async (req) => {
    const b = z.object({ contentId: uuid, pool, position: z.number().int().optional() }).parse(req.body);
    const userId = req.currentUser.id;
    await db.transaction(async (tx) => {
      const first = await recordView(tx, userId, b.contentId, params);
      if (first) {
        await logEvent(tx, { userId, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'card_view', contentId: b.contentId, payload: { pool: b.pool, position: b.position } });
      }
    });
    return { ok: true };
  });

  /**
   * Свайп: like — вправо, dislike — влево. Засчитывается в рейтинг у всех одинаково.
   * Свайп админа или модератора дополнительно отмечает анекдот «проверен».
   */
  app.post('/api/feed/react', async (req) => {
    const b = z
      .object({ contentId: uuid, reaction: z.enum(['like', 'dislike']), msOnCard: z.number().int().nonnegative().max(3_600_000).optional(), pool, mode })
      .parse(req.body);
    const u = req.currentUser;
    const sessionId = sessionIdFrom(req.headers['x-session-id']);
    await db.transaction(async (tx) => {
      const counted = await recordReaction(tx, u.id, b.contentId, b.reaction, params);
      if (counted) {
        await logEvent(tx, { userId: u.id, sessionId, type: b.reaction === 'like' ? 'swipe_like' : 'swipe_dislike', contentId: b.contentId, payload: { msOnCard: b.msOnCard } });
      }
      const role = staffRole(u);
      if (role && (await markChecked(tx, u.id, b.contentId))) {
        await logEvent(tx, { userId: u.id, sessionId, type: 'admin_review', contentId: b.contentId, payload: { direction: b.reaction, role, mode: b.mode, pool: b.pool } });
      }
    });
    return { ok: true };
  });

  /**
   * «Запрещенка!». Клиент — жалоба (анекдот больше не показывается ему и попадает в очередь жалоб).
   * Админ или модератор — блокировка навсегда.
   */
  app.post('/api/feed/report', async (req) => {
    const b = z.object({ contentId: uuid, pool, mode }).parse(req.body);
    const u = req.currentUser;
    const sessionId = sessionIdFrom(req.headers['x-session-id']);
    const role = staffRole(u);
    await db.transaction(async (tx) => {
      await recordView(tx, u.id, b.contentId, params);
      const first = await tx.execute(sql`
        update user_content_views set reaction = 'report'
        where user_id = ${u.id} and content_id = ${b.contentId} and reaction = 'none' returning content_id`);
      if (role) {
        const blocked = await blockContent(tx, u.id, b.contentId);
        if (blocked) {
          await logEvent(tx, { userId: u.id, sessionId, type: 'admin_block', contentId: b.contentId, payload: { role, mode: b.mode, pool: b.pool, reports: blocked.reports, unsaved: blocked.unsaved, labels: blocked.labels ?? [] } });
        }
        return;
      }
      if (!first.length) return; // повторная жалоба того же человека не считается
      const [c] = await tx.execute<{ checked: boolean }>(sql`select review_status = 'checked' as checked from content_items where id = ${b.contentId}`);
      await tx.execute(sql`insert into reports (content_id, user_id, after_review) values (${b.contentId}, ${u.id}, ${c?.checked ?? false})`);
      await tx.execute(sql`update content_stats set reports = reports + 1, updated_at = now() where content_id = ${b.contentId}`);
      await logEvent(tx, { userId: u.id, sessionId, type: 'report', contentId: b.contentId, payload: { afterReview: c?.checked ?? false } });
    });
    return { ok: true };
  });
}
