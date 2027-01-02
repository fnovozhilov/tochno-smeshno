import type { FastifyInstance } from 'fastify';
import type { Api } from 'grammy';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { DailyTopState, UserSettings } from '@ts/core';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { logEvent, sessionIdFrom } from '../feed/events.js';
import { sendWelcome } from '../daily/dailyTop.js';

type Exec = Pick<Db, 'execute'>;

export async function readSettings(db: Exec, userId: string): Promise<UserSettings> {
  const [r] = await db.execute<{ swipe_mode: 'swipe' | 'buttons'; daily_top: DailyTopState }>(sql`select swipe_mode, daily_top from user_settings where user_id = ${userId}`);
  return { swipeMode: r?.swipe_mode ?? 'swipe', dailyTop: r?.daily_top ?? 'not_asked' };
}

/**
 * Включение «Топа дня» (из вопроса или из Настроек). Бот должен мочь писать пользователю:
 * writeAccess — Telegram только что подтвердил разрешение (WebApp.requestWriteAccess). Проверка — приветствие от бота.
 */
export async function subscribeDailyTop(db: Exec, api: Api | null, cfg: Config, user: { id: string; telegramId: string }, writeAccess: boolean): Promise<boolean> {
  if (!api) return false; // VK: бота нет — рассылка «Топ дня» недоступна.
  if (writeAccess) {
    await db.execute(sql`update users set can_message = true, can_message_at = now() where id = ${user.id} and not can_message`);
    await sendWelcome(db, api, cfg, user.id, user.telegramId); // если 403 — can_message снова станет false
  }
  const [u] = await db.execute<{ can_message: boolean }>(sql`select can_message from users where id = ${user.id}`);
  if (!u?.can_message) return false;
  await db.execute(sql`
    insert into user_settings (user_id, daily_top) values (${user.id}, 'on')
    on conflict (user_id) do update set daily_top = 'on', updated_at = now()`);
  return true;
}

/** Настройки (ТЗ, раздел «Настройки»): режим перелистывания и подписка на «Топ анекдот дня». */
export async function settingsRoutes(app: FastifyInstance, opts: { db: Db; config: Config; botApi: Api | null }) {
  const { db } = opts;
  app.get('/api/settings', async (req): Promise<UserSettings> => readSettings(db, req.currentUser.id));
  app.post('/api/settings', async (req, reply) => {
    const b = z
      .object({ swipeMode: z.enum(['swipe', 'buttons']).optional(), dailyTop: z.enum(['on', 'off']).optional(), writeAccess: z.boolean().optional() })
      .parse(req.body);
    const u = req.currentUser;
    const sessionId = sessionIdFrom(req.headers['x-session-id']);
    if (b.swipeMode) {
      await db.execute(sql`
        insert into user_settings (user_id, swipe_mode) values (${u.id}, ${b.swipeMode})
        on conflict (user_id) do update set swipe_mode = excluded.swipe_mode, updated_at = now()`);
      await logEvent(db, { userId: u.id, sessionId, type: 'settings_change', payload: { swipeMode: b.swipeMode } });
    }
    if (b.dailyTop === 'on') {
      if (!(await subscribeDailyTop(db, opts.botApi, opts.config, u, b.writeAccess === true))) return reply.code(409).send({ error: 'no_write_access' });
      await logEvent(db, { userId: u.id, sessionId, type: 'daily_top_subscribe', payload: { from: 'settings' } });
    } else if (b.dailyTop === 'off') {
      await db.execute(sql`
        insert into user_settings (user_id, daily_top) values (${u.id}, 'off')
        on conflict (user_id) do update set daily_top = 'off', updated_at = now()`);
      await logEvent(db, { userId: u.id, sessionId, type: 'daily_top_unsubscribe', payload: { from: 'settings' } });
    }
    return readSettings(db, u.id);
  });

  /** Вопрос после N лайков показан. */
  app.post('/api/daily-top/ask', async (req) => {
    const u = req.currentUser;
    const likes = z.object({ likes: z.number().int().nonnegative().optional() }).parse(req.body ?? {}).likes ?? null;
    await db.execute(sql`
      insert into user_settings (user_id, daily_top_asked_at) values (${u.id}, now())
      on conflict (user_id) do update set daily_top_asked_at = coalesce(user_settings.daily_top_asked_at, now())`);
    await logEvent(db, { userId: u.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type: 'daily_top_ask', payload: { likes } });
    return { ok: true };
  });

  /** Ответ на вопрос: «Да» — подписка, «Нет» — больше не спрашивать. */
  app.post('/api/daily-top/answer', async (req): Promise<UserSettings> => {
    const b = z.object({ answer: z.enum(['yes', 'no']), writeAccess: z.boolean().optional() }).parse(req.body);
    const u = req.currentUser;
    const sessionId = sessionIdFrom(req.headers['x-session-id']);
    let subscribed = false;
    if (b.answer === 'yes') {
      subscribed = await subscribeDailyTop(db, opts.botApi, opts.config, u, b.writeAccess === true);
      if (subscribed) await logEvent(db, { userId: u.id, sessionId, type: 'daily_top_subscribe', payload: { from: 'question' } });
    } else {
      await db.execute(sql`
        insert into user_settings (user_id, daily_top) values (${u.id}, 'off')
        on conflict (user_id) do update set daily_top = case when user_settings.daily_top = 'not_asked' then 'off'::daily_top_state else user_settings.daily_top end, updated_at = now()`);
    }
    await logEvent(db, { userId: u.id, sessionId, type: 'daily_top_answer', payload: { answer: b.answer, subscribed } });
    return readSettings(db, u.id);
  });
}
