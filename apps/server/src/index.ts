import { loadConfig } from './config.js';
import { createDb, runMigrations } from './db/client.js';
import { buildApp } from './app.js';
import { webhookSecret } from './bot/bot.js';
import { enabledProviders } from './moderation/registry.js';
import { ensureTopicSettings, startModerationWorker } from './moderation/worker.js';

async function main() {
  const config = loadConfig();
  await runMigrations(config.DATABASE_URL);
  const { db, sql } = createDb(config.DATABASE_URL);
  const providers = enabledProviders(config.MODERATION_PROVIDERS);
  await ensureTopicSettings(db, providers);
  const { app, bot } = await buildApp(config, db);

  await app.listen({ port: config.PORT, host: '0.0.0.0' });
  app.log.info({ env: config.APP_ENV, botMode: config.botMode, publicUrl: config.publicUrl }, 'server started');

  if (bot && config.botMode === 'webhook' && config.publicUrl) {
    const secret = await webhookSecret(config.BOT_TOKEN);
    await bot.api.setWebhook(`${config.publicUrl}/bot/${secret}`, { secret_token: secret, drop_pending_updates: false, allowed_updates: ['message', 'callback_query', 'my_chat_member'] });
    await bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: 'Открыть', web_app: { url: `${config.publicUrl}/` } } });
    app.log.info('webhook set');
  } else if (bot && config.botMode === 'polling') {
    await bot.api.deleteWebhook();
    void bot.start();
    app.log.info('bot polling');
  }

  const stopWorker = config.MODERATION_WORKER === 'on' ? startModerationWorker(db, providers, app.log) : () => {};

  const shutdown = async () => {
    app.log.info('shutting down');
    stopWorker();
    if (bot && config.botMode === 'polling') await bot.stop();
    await app.close();
    await sql.end();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
