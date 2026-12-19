import { Bot, InlineKeyboard } from 'grammy';
import type { Config } from '../config.js';

/** Бот: /start с кнопкой открытия Mini App. Остальные функции — на следующих этапах. */
export function createBot(config: Config) {
  const bot = new Bot(config.BOT_TOKEN);
  const appUrl = config.publicUrl ? `${config.publicUrl}/` : null;

  bot.command('start', async (ctx) => {
    if (!appUrl) return ctx.reply('Приложение пока не опубликовано.');
    // Текст приветствия утверждается вместе с дизайном (ТЗ, раздел 4.1).
    await ctx.reply('Привет! Здесь анекдоты, которые смешны именно тебе. Листай: вправо — смешно, влево — нет.', {
      reply_markup: new InlineKeyboard().webApp('Открыть', appUrl),
    });
  });

  bot.catch((err) => console.error('bot error', err.error));
  return bot;
}

/** Секрет вебхука выводится из токена, чтобы не заводить ещё одну переменную. */
export async function webhookSecret(token: string) {
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(`webhook:${token}`).digest('hex').slice(0, 48);
}
