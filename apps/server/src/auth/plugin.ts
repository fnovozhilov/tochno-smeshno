import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { InitDataError, validateInitData } from './initData.js';
import { VkParamsError, validateVkLaunch } from './vkParams.js';
import { upsertTelegramUser, upsertVkUser, type CurrentUser } from '../users.js';

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: CurrentUser;
  }
}

/**
 * Каждый запрос к /api/* несёт заголовок авторизации:
 *   Telegram — `Authorization: tma <initData>`, VK — `Authorization: vk <параметры запуска>`.
 * Сервер проверяет подпись платформы и находит или создаёт пользователя.
 * Принимается только та платформа, которая задана в PLATFORM.
 */
export const authPlugin = fp(async (app: FastifyInstance, opts: { config: Config; db: Db }) => {
  const { config, db } = opts;
  const expectedScheme = config.PLATFORM === 'vk' ? 'vk' : 'tma';
  app.decorateRequest('currentUser', null as unknown as CurrentUser);
  app.addHook('preHandler', async (req: FastifyRequest, reply) => {
    if (!req.url.startsWith('/api/')) return;
    const header = req.headers.authorization ?? '';
    const space = header.indexOf(' ');
    const scheme = space === -1 ? '' : header.slice(0, space);
    const raw = space === -1 ? '' : header.slice(space + 1);
    if (scheme !== expectedScheme || !raw) return reply.code(401).send({ error: 'unauthorized' });
    try {
      if (config.PLATFORM === 'vk') {
        const launch = validateVkLaunch(raw, config.VK_APP_SECRET, config.VK_APP_ID ?? 0, config.INIT_DATA_MAX_AGE_SEC);
        req.currentUser = await upsertVkUser(db, launch.userId, launch.startParam, config.ADMIN_VK_IDS, config.MODERATOR_VK_IDS);
      } else {
        const data = validateInitData(raw, config.BOT_TOKEN, config.INIT_DATA_MAX_AGE_SEC);
        req.currentUser = await upsertTelegramUser(db, data.user, data.startParam, config.ADMIN_TELEGRAM_IDS, config.MODERATOR_TELEGRAM_IDS);
      }
    } catch (e) {
      if (e instanceof InitDataError || e instanceof VkParamsError) {
        req.log.warn({ reason: e.message }, 'auth rejected');
        return reply.code(401).send({ error: 'unauthorized' });
      }
      throw e;
    }
  });
});