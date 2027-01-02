import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { webhookCallback } from 'grammy';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import type { Config } from './config.js';
import type { Db } from './db/client.js';
import { authPlugin } from './auth/plugin.js';
import { meRoutes } from './routes/me.js';
import { feedRoutes } from './routes/feed.js';
import { createRatingStrategy } from './feed/strategy.js';
import { shareRoutes } from './routes/share.js';
import { adminRoutes } from './routes/admin.js';
import { savedRoutes } from './routes/saved.js';
import { settingsRoutes } from './routes/settings.js';
import { createBot, webhookSecret } from './bot/bot.js';

function findMiniappDist(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [path.resolve(here, '../../miniapp/dist'), path.resolve(here, '../../../miniapp/dist')];
  return candidates.find((p) => fs.existsSync(path.join(p, 'index.html'))) ?? null;
}

export async function buildApp(config: Config, db: Db) {
  const app = Fastify({ logger: { level: 'info' }, trustProxy: true });
  // Ошибки проверки входных данных — 400, а не 500.
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof Error && err.name === 'ZodError') return reply.code(400).send({ error: 'bad_request' });
    req.log.error(err);
    return reply.code(500).send({ error: 'internal' });
  });

  app.get('/health', async () => ({ ok: true, env: config.APP_ENV }));

  await app.register(authPlugin, { config, db });
  const bot = config.PLATFORM === 'telegram' && config.BOT_TOKEN ? createBot(config, db) : null;
  const botApi = bot?.api ?? null;
  await app.register(meRoutes, { config, db, botApi });
  await app.register(feedRoutes, { config, db, strategy: createRatingStrategy(db, config) });

  await app.register(adminRoutes, { db, config });
  await app.register(savedRoutes, { config, db });
  await app.register(settingsRoutes, { db, config, botApi });
  await app.register(shareRoutes, { config, db, botApi });
  if (bot && config.botMode === 'webhook') {
    const secret = await webhookSecret(config.BOT_TOKEN);
    app.post(`/bot/${secret}`, webhookCallback(bot, 'fastify', { secretToken: secret }));
  }

  const dist = findMiniappDist();
  if (dist) {
    await app.register(fastifyStatic, { root: dist, prefix: '/', index: ['index.html'] });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'not_found' });
    });
  } else {
    app.log.warn('Сборка Mini App не найдена: отдаются только API и /health');
  }

  return { app, bot };
}
