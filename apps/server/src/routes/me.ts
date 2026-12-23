import type { FastifyInstance } from 'fastify';
import type { MeResponse } from '@ts/core';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { logEvent, startSession } from '../feed/events.js';
import { handleReferral } from '../share/referral.js';
import { readSettings } from './settings.js';

/** Вызывается при каждом открытии Mini App: начинает сессию и пишет app_open. */
export async function meRoutes(app: FastifyInstance, opts: { config: Config; db: Db }) {
  app.get('/api/me', async (req): Promise<MeResponse> => {
    const u = req.currentUser;
    const platform = typeof req.headers['x-platform'] === 'string' ? req.headers['x-platform'].slice(0, 20) : 'telegram';
    const sessionId = await startSession(opts.db, u.id, platform);
    await logEvent(opts.db, { userId: u.id, sessionId, type: 'app_open', platform, payload: { startParam: u.startParam, isNewUser: u.isNewUser } });
    return {
      userId: u.id,
      displayName: u.displayName,
      roles: u.roles,
      isNewUser: u.isNewUser,
      env: opts.config.APP_ENV,
      sessionId,
      config: { feedPrefetchAt: opts.config.FEED_PREFETCH_AT },
      sharedCard: await handleReferral(opts.db, u, sessionId),
      settings: await readSettings(opts.db, u.id),
    };
  });
}
