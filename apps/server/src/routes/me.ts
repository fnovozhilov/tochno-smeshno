import type { FastifyInstance } from 'fastify';
import type { Api } from 'grammy';
import { sql } from 'drizzle-orm';
import type { MeResponse } from '@ts/core';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { logEvent, startSession } from '../feed/events.js';
import { handleReferral } from '../share/referral.js';
import { readSettings } from './settings.js';
import { isDailyTopEnabled, sendDateFromStartParam, sendWelcome } from '../daily/dailyTop.js';

/** Вызывается при каждом открытии Mini App: начинает сессию и пишет app_open. */
export async function meRoutes(app: FastifyInstance, opts: { config: Config; db: Db; botApi: Api | null }) {
  const { db } = opts;
  app.get('/api/me', async (req): Promise<MeResponse> => {
    const u = req.currentUser;
    const platform = typeof req.headers['x-platform'] === 'string' ? req.headers['x-platform'].slice(0, 20) : 'telegram';
    const sessionId = await startSession(db, u.id, platform);
    await logEvent(db, { userId: u.id, sessionId, type: 'app_open', platform, payload: { startParam: u.startParam, isNewUser: u.isNewUser } });

    // Разрешение писать из initData (флажок при первом входе) — запоминаем.
    if (u.allowsWriteToPm) await db.execute(sql`update users set can_message = true, can_message_at = now() where id = ${u.id} and not can_message`);
    const [st] = [
      ...(await db.execute<{ can_message: boolean; welcomed: boolean; likes: number; asked: boolean }>(sql`
        select u.can_message, u.welcome_sent_at is not null as welcomed,
               (select count(*)::int from user_content_views v where v.user_id = u.id and v.reaction = 'like') as likes,
               coalesce(s.daily_top_asked_at is not null or s.daily_top <> 'not_asked', false) as asked
        from users u left join user_settings s on s.user_id = u.id where u.id = ${u.id}`)),
    ];
    // Приветствие от бота — чтобы бот появился в списке чатов без /start (ТЗ, раздел 4.1). Не задерживает ответ.
    if (opts.botApi && st.can_message && !st.welcomed && platform === 'telegram') {
      void sendWelcome(db, opts.botApi, opts.config, u.id, u.telegramId).catch((e) => req.log.warn({ err: String(e) }, 'welcome failed'));
    }
    // Переход кнопкой «Ещё смешнее →» из рассылки «Топ анекдот дня».
    const dtDate = sendDateFromStartParam(u.startParam);
    if (dtDate) {
      const [d] = [...(await db.execute<{ content_id: string | null }>(sql`select content_id from daily_tops where send_date = ${dtDate}`))];
      await logEvent(db, { userId: u.id, sessionId, type: 'daily_top_open', contentId: d?.content_id ?? null, platform, payload: { sendDate: dtDate } });
    }

    return {
      userId: u.id,
      displayName: u.displayName,
      roles: u.roles,
      isNewUser: u.isNewUser,
      env: opts.config.APP_ENV,
      sessionId,
      config: { feedPrefetchAt: opts.config.FEED_PREFETCH_AT },
      sharedCard: await handleReferral(db, u, sessionId),
      settings: await readSettings(db, u.id),
      dailyTop: {
        enabled: opts.config.PLATFORM === 'telegram' && (await isDailyTopEnabled(db)),
        canMessage: st.can_message,
        likes: st.likes,
        askAfterLikes: opts.config.DAILY_TOP_ASK_AFTER_LIKES,
        asked: st.asked,
      },
    };
  });
}
