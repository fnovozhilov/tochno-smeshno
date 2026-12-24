import { Bot, InlineKeyboard } from 'grammy';
import { sql } from 'drizzle-orm';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { upsertTelegramUser } from '../users.js';
import { WELCOME_TEXT, approveCandidate, replaceCandidate } from '../daily/dailyTop.js';

/**
 * Бот: /start с кнопкой открытия Mini App; кнопки админа «✅ Ок» / «🔄 Другой» для «Топа дня»;
 * учёт, может ли бот писать пользователю (блокировка и разблокировка бота).
 */
export function createBot(config: Config, db?: Db) {
  const bot = new Bot(config.BOT_TOKEN, config.TELEGRAM_API_ROOT ? { client: { apiRoot: config.TELEGRAM_API_ROOT } } : undefined);
  const appUrl = config.publicUrl ? `${config.publicUrl}/` : null;

  bot.command('start', async (ctx) => {
    if (!appUrl) return ctx.reply('Приложение пока не опубликовано.');
    // /start — пользователь сам написал боту: бот может ему писать, приветствие = этот ответ.
    if (db && ctx.from) {
      try {
        const u = await upsertTelegramUser(db, ctx.from, null, config.ADMIN_TELEGRAM_IDS, config.MODERATOR_TELEGRAM_IDS);
        await db.execute(sql`update users set can_message = true, can_message_at = now(), welcome_sent_at = coalesce(welcome_sent_at, now()) where id = ${u.id}`);
      } catch (e) {
        console.error('start: user upsert failed', e);
      }
    }
    await ctx.reply(WELCOME_TEXT, { reply_markup: new InlineKeyboard().webApp('Открыть', appUrl) });
  });

  // Пользователь заблокировал или разблокировал бота.
  bot.on('my_chat_member', async (ctx) => {
    if (!db || ctx.chat.type !== 'private') return;
    const status = ctx.myChatMember.new_chat_member.status;
    const can = status === 'member';
    if (status !== 'member' && status !== 'kicked') return;
    await db.execute(sql`
      update users set can_message = ${can}, can_message_at = now()
      where id = (select user_id from identities where provider = 'telegram' and provider_user_id = ${String(ctx.from.id)})`);
  });

  // Кнопки под кандидатом «Топа дня» (только админы).
  bot.callbackQuery(/^dt:(ok|next):(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    if (!db) return ctx.answerCallbackQuery();
    if (!config.ADMIN_TELEGRAM_IDS.has(String(ctx.from.id))) return ctx.answerCallbackQuery({ text: 'Только для админа' });
    const [, action, sendDate] = ctx.match;
    const [admin] = [...(await db.execute<{ user_id: string }>(sql`select user_id from identities where provider = 'telegram' and provider_user_id = ${String(ctx.from.id)}`))];
    const adminId = admin?.user_id ?? null;
    if (action === 'ok') {
      const r = await approveCandidate(db, sendDate, adminId);
      await ctx.answerCallbackQuery({ text: r === 'ok' ? 'Подтверждено ✅' : 'Уже нельзя изменить' });
      const old = ctx.callbackQuery.message && 'text' in ctx.callbackQuery.message ? ctx.callbackQuery.message.text : '';
      if (r === 'ok' && old) await ctx.editMessageText(`${old.replace(/\nЕсли не ответить, уйдёт этот анекдот\.$/, '')}\n\n✅ Подтверждено: ${ctx.from.first_name ?? 'админ'}`).catch(() => undefined);
      return;
    }
    const r = await replaceCandidate(db, config, sendDate, adminId);
    await ctx.answerCallbackQuery({ text: r.keyboard ? 'Другой кандидат' : 'Заменить нельзя' });
    await ctx.editMessageText(r.text, r.keyboard ? { reply_markup: r.keyboard } : {}).catch(() => undefined);
  });

  bot.catch((err) => console.error('bot error', err.error));
  return bot;
}

/** Секрет вебхука выводится из токена, чтобы не заводить ещё одну переменную. */
export async function webhookSecret(token: string) {
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(`webhook:${token}`).digest('hex').slice(0, 48);
}
