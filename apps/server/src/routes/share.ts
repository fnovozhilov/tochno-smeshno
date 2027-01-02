import type { FastifyInstance } from 'fastify';
import type { Api } from 'grammy';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { InvitePrepareResponse, RatingParams, SharePrepareResponse } from '@ts/core';
import { computeRating } from '@ts/core';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { logEvent, sessionIdFrom } from '../feed/events.js';
import { encodeInviteParam, encodeStartParam } from '../share/startParam.js';
import { CARD_H, CARD_W, createImageCache, renderInviteCard, renderShareCard } from '../share/render.js';

const uuid = z.string().uuid();

/**
 * «Поделиться» (ТЗ, раздел 4.4):
 * 1) prepare — сервер готовит сообщение (картинка + кнопка «Ещё смешнее →») через savePreparedInlineMessage;
 * 2) Mini App открывает окно выбора чата (shareMessage);
 * 3) result — Mini App сообщает, отправлено ли. Пересылка засчитывается только при отправке.
 * Картинку Telegram забирает по ссылке /share/img/<id>.jpg (формат JPEG обязателен).
 */
export async function shareRoutes(app: FastifyInstance, opts: { config: Config; db: Db; botApi: Api | null }) {
  const { config, db, botApi } = opts;
  const isVk = config.PLATFORM === 'vk';
  const params: RatingParams = { a: config.RATING_A, b: config.RATING_B, c: config.RATING_C, d: config.RATING_D, e: config.RATING_E };
  const cache = createImageCache();
  const appLink = (startParam: string) =>
    isVk ? `${config.vkAppUrl}#${startParam}` : `https://t.me/${config.BOT_USERNAME}/${config.MINIAPP_SHORT_NAME}?startapp=${startParam}`;
  /** Подпись внизу картинки: в Telegram — @бот, в VK — адрес мини-приложения. */
  const cardFooter = isVk ? `vk.com/app${config.VK_APP_ID}` : config.BOT_USERNAME;

  // Публичная картинка анекдота (без авторизации: её скачивает Telegram).
  app.get('/share/img/:file', async (req, reply) => {
    const { file } = req.params as { file: string };
    const m = /^([0-9A-Za-z]{8})(?:-v\d+)?\.jpg$/.exec(file);
    if (!m) return reply.code(404).send();
    const key = `${m[1]}:${config.SHARE_CARD_DESIGN_VERSION}`;
    let img = cache.get(key);
    if (!img) {
      const rows = await db.execute<{ text: string }>(sql`
        select text from content_items where short_id = ${m[1]} and review_status <> 'blocked' and text is not null`);
      if (!rows[0]) return reply.code(404).send();
      img = await renderShareCard(rows[0].text, cardFooter);
      cache.set(key, img);
    }
    return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'public, max-age=604800, immutable').send(img);
  });

  // Картинка приглашения (публичная, её скачивает Telegram).
  app.get('/share/invite-v:v.jpg', async (_req, reply) => {
    const key = `invite:${config.SHARE_CARD_DESIGN_VERSION}`;
    let img = cache.get(key);
    if (!img) {
      img = await renderInviteCard(cardFooter);
      cache.set(key, img);
    }
    return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'public, max-age=604800, immutable').send(img);
  });

  /** «Пригласить друга»: сообщение с картинкой-приглашением и кнопкой «Открыть» (ссылка i<пригласивший>). */
  app.post('/api/invite/prepare', async (req): Promise<InvitePrepareResponse> => {
    const u = req.currentUser;
    const sessionId = sessionIdFrom(req.headers['x-session-id']);
    const link = appLink(encodeInviteParam(u.id));
    const text = 'Анекдоты, которые смешны именно тебе. Листай: вправо — смешно, влево — нет.';
    const fallbackUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    await logEvent(db, { userId: u.id, sessionId, type: 'invite_click' });
    // VK: окно «Поделиться» открывает клиент (VKWebAppShare) — сервер отдаёт ссылку и текст.
    if (isVk) return { preparedMessageId: null, fallbackUrl: link, vkShare: { link, text } };
    if (!config.publicUrl || !botApi) return { preparedMessageId: null, fallbackUrl };
    try {
      const photoUrl = `${config.publicUrl}/share/invite-v${config.SHARE_CARD_DESIGN_VERSION}.jpg`;
      const prepared = await botApi.savePreparedInlineMessage(
        Number(u.telegramId),
        {
          type: 'photo', id: `invite-${Date.now()}`, photo_url: photoUrl, thumbnail_url: photoUrl, photo_width: 1080, photo_height: 1080,
          caption: text, reply_markup: { inline_keyboard: [[{ text: 'Открыть «Точно смешно»', url: link }]] },
        },
        { allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true, allow_bot_chats: false },
      );
      return { preparedMessageId: prepared.id, fallbackUrl };
    } catch (e) {
      req.log.error({ err: String(e) }, 'savePreparedInlineMessage (invite) failed');
      await logEvent(db, { userId: u.id, sessionId, type: 'invite_error', payload: { error: String(e).slice(0, 300) } });
      return { preparedMessageId: null, fallbackUrl };
    }
  });

  app.post('/api/invite/result', async (req) => {
    const b = z.object({ sent: z.boolean().nullable() }).parse(req.body);
    const type = b.sent === true ? 'invite_sent' : b.sent === false ? 'invite_cancel' : 'invite_fallback';
    await logEvent(db, { userId: req.currentUser.id, sessionId: sessionIdFrom(req.headers['x-session-id']), type });
    return { ok: true };
  });

  app.post('/api/share/prepare', async (req, reply): Promise<SharePrepareResponse | void> => {
    const b = z.object({ contentId: uuid }).parse(req.body);
    const u = req.currentUser;
    const sessionId = sessionIdFrom(req.headers['x-session-id']);
    const rows = await db.execute<{ short_id: string; text: string }>(sql`
      select short_id, text from content_items where id = ${b.contentId} and review_status <> 'blocked'`);
    const item = rows[0];
    if (!item) return reply.code(404).send({ error: 'not_found' });

    const startParam = encodeStartParam(item.short_id, u.id);
    const link = appLink(startParam);
    const fallbackUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`${item.text}\n\nЕщё смешнее — в «Точно смешно»`)}`;
    const [share] = await db.execute<{ id: string }>(sql`
      insert into shares (content_id, user_id) values (${b.contentId}, ${u.id}) returning id`);
    await logEvent(db, { userId: u.id, sessionId, type: 'share_click', contentId: b.contentId });

    // VK: сообщение другу отправляет сам пользователь (VKWebAppShare): текст анекдота + ссылка.
    if (isVk) {
      const vkText = `${item.text}\n\nЕщё смешнее — в «Точно смешно»`;
      return { shareId: share.id, preparedMessageId: null, fallbackUrl: link, vkShare: { link, text: vkText } };
    }
    if (!config.publicUrl || !botApi) return { shareId: share.id, preparedMessageId: null, fallbackUrl };
    try {
      const photoUrl = `${config.publicUrl}/share/img/${item.short_id}-v${config.SHARE_CARD_DESIGN_VERSION}.jpg`;
      const prepared = await botApi.savePreparedInlineMessage(
        Number(u.telegramId),
        {
          type: 'photo',
          id: share.id,
          photo_url: photoUrl,
          thumbnail_url: photoUrl,
          photo_width: CARD_W,
          photo_height: CARD_H,
          caption: 'Ещё смешнее — в «Точно смешно»',
          reply_markup: { inline_keyboard: [[{ text: 'Ещё смешнее →', url: link }]] },
        },
        { allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true, allow_bot_chats: false },
      );
      await db.execute(sql`update shares set prepared_message_id = ${prepared.id}, updated_at = now() where id = ${share.id}`);
      return { shareId: share.id, preparedMessageId: prepared.id, fallbackUrl };
    } catch (e) {
      req.log.error({ err: String(e) }, 'savePreparedInlineMessage failed');
      await db.execute(sql`update shares set status = 'error', updated_at = now() where id = ${share.id}`);
      await logEvent(db, { userId: u.id, sessionId, type: 'share_error', contentId: b.contentId, payload: { error: String(e).slice(0, 300) } });
      return { shareId: share.id, preparedMessageId: null, fallbackUrl };
    }
  });

  /** Итог окна выбора чата. sent=null — открыт запасной вариант (ссылка), итог неизвестен. */
  app.post('/api/share/result', async (req) => {
    const b = z.object({ shareId: uuid, sent: z.boolean().nullable() }).parse(req.body);
    const u = req.currentUser;
    const sessionId = sessionIdFrom(req.headers['x-session-id']);
    await db.transaction(async (tx) => {
      const status = b.sent === true ? 'sent' : b.sent === false ? 'cancelled' : 'error';
      const upd = await tx.execute<{ content_id: string }>(sql`
        update shares set status = ${status}, updated_at = now()
        where id = ${b.shareId} and user_id = ${u.id} and status in ('prepared', 'error') returning content_id`);
      const contentId = upd[0]?.content_id;
      if (!contentId) return;
      if (b.sent === true) {
        const [s] = await tx.execute<{ views: number; likes: number; shares: number; saves: number }>(sql`
          update content_stats set shares = shares + 1 where content_id = ${contentId} returning views, likes, shares, saves`);
        if (s) await tx.execute(sql`update content_stats set rating = ${computeRating(s, params)}, updated_at = now() where content_id = ${contentId}`);
        await tx.execute(sql`
          insert into user_content_views (user_id, content_id, shared) values (${u.id}, ${contentId}, true)
          on conflict (user_id, content_id) do update set shared = true`);
        await logEvent(tx, { userId: u.id, sessionId, type: 'share_sent', contentId, payload: { shareId: b.shareId } });
      } else {
        await logEvent(tx, { userId: u.id, sessionId, type: b.sent === false ? 'share_cancel' : 'share_fallback', contentId, payload: { shareId: b.shareId } });
      }
    });
    return { ok: true };
  });
}
