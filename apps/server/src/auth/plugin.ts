import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { InitDataError, validateInitData } from './initData.js';
import { upsertTelegramUser, type CurrentUser } from '../users.js';

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: CurrentUser;
  }
}

/**
 * Каждый запрос к /api/* несёт заголовок `Authorization: tma <initData>`.
 * Сервер проверяет подпись Telegram и находит или создаёт пользователя.
 */
export const authPlugin = fp(async (app: FastifyInstance, opts: { config: Config; db: Db }) => {
  app.decorateRequest('currentUser', null as unknown as CurrentUser);
  app.addHook('preHandler', async (req: FastifyRequest, reply) => {
    if (!req.url.startsWith('/api/')) return;
    const header = req.headers.authorization ?? '';
    const [scheme, raw] = header.split(' ');
    if (scheme !== 'tma' || !raw) return reply.code(401).send({ error: 'unauthorized' });
    try {
      const data = validateInitData(raw, opts.config.BOT_TOKEN, opts.config.INIT_DATA_MAX_AGE_SEC);
      req.currentUser = await upsertTelegramUser(opts.db, data.user, data.startParam, opts.config.ADMIN_TELEGRAM_IDS, opts.config.MODERATOR_TELEGRAM_IDS);
    } catch (e) {
      if (e instanceof InitDataError) {
        req.log.warn({ reason: e.message }, 'initData rejected');
        return reply.code(401).send({ error: 'unauthorized' });
      }
      throw e;
    }
  });
});
