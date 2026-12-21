import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { FeedResponse, RatingParams } from '@ts/core';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import type { FeedStrategy } from '../feed/strategy.js';
import { recordReaction, recordView } from '../feed/reactions.js';
import { logEvent, sessionIdFrom } from '../feed/events.js';

const uuid = z.string().uuid();

export async function feedRoutes(app: FastifyInstance, opts: { config: Config; db: Db; strategy: FeedStrategy }) {
  const { config, db, strategy } = opts;
  const params: RatingParams = { a: config.RATING_A, b: config.RATING_B, c: config.RATING_C, d: config.RATING_D };

  /** Следующая пачка. exclude — анекдоты, которые уже лежат в очереди у клиента. */
  app.get('/api/feed', async (req): Promise<FeedResponse> => {
    const q = z.object({ exclude: z.string().optional() }).parse(req.query);
    const exclude = (q.exclude ?? '').split(',').filter((id) => uuid.safeParse(id).success).slice(0, 200);
    const cards = await strategy.nextBatch(req.currentUser.id, exclude);
    const exhausted = cards.length === 0 && exclude.length === 0;
    if (exhausted) {
      await logEvent(db, { userId: req.currentUser.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'feed_exhausted' });
    }
    return { items: cards.map((card) => ({ kind: 'content', card })), exhausted };
  });

  /** Показ карточки. */
  app.post('/api/feed/view', async (req) => {
    const b = z.object({ contentId: uuid, pool: z.enum(['new', 'top', 'rest', 'shared']).optional(), position: z.number().int().optional() }).parse(req.body);
    const userId = req.currentUser.id;
    await db.transaction(async (tx) => {
      const first = await recordView(tx, userId, b.contentId, params);
      if (first) {
        await logEvent(tx, { userId, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'card_view', contentId: b.contentId, payload: { pool: b.pool, position: b.position } });
      }
    });
    return { ok: true };
  });

  /** Свайп: like — вправо, dislike — влево. */
  app.post('/api/feed/react', async (req) => {
    const b = z.object({ contentId: uuid, reaction: z.enum(['like', 'dislike']), msOnCard: z.number().int().nonnegative().max(3_600_000).optional() }).parse(req.body);
    const userId = req.currentUser.id;
    await db.transaction(async (tx) => {
      const counted = await recordReaction(tx, userId, b.contentId, b.reaction, params);
      if (counted) {
        await logEvent(tx, {
          userId,
          sessionId: sessionIdFrom(req.headers['x-session-id']),
          type: b.reaction === 'like' ? 'swipe_like' : 'swipe_dislike',
          contentId: b.contentId,
          payload: { msOnCard: b.msOnCard },
        });
      }
    });
    return { ok: true };
  });
}
