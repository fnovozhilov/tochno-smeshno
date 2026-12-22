import { sql } from 'drizzle-orm';
import { computeRating, type RatingParams, type Reaction } from '@ts/core';
import type { Db } from '../db/client.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Пересчитывает рейтинг по текущим счётчикам (формула — packages/core/rating.ts). */
async function updateRating(tx: Tx, contentId: string, s: { views: number; likes: number; shares: number; saves: number }, p: RatingParams) {
  await tx.execute(sql`update content_stats set rating = ${computeRating(s, p)}, updated_at = now() where content_id = ${contentId}`);
}

/**
 * Показ: анекдот стал верхней карточкой. Повторный вызов ничего не меняет.
 * Возвращает true, если показ засчитан впервые.
 */
export async function recordView(tx: Tx, userId: string, contentId: string, p: RatingParams): Promise<boolean> {
  const ins = await tx.execute(sql`
    insert into user_content_views (user_id, content_id) values (${userId}, ${contentId})
    on conflict do nothing returning content_id`);
  if (!ins.length) return false;
  const [s] = await tx.execute<{ views: number; likes: number; shares: number; saves: number }>(sql`
    update content_stats set views = views + 1 where content_id = ${contentId} returning views, likes, shares, saves`);
  if (s) await updateRating(tx, contentId, s, p);
  return true;
}

/**
 * Реакция (свайп). Засчитывается один раз на пару пользователь–анекдот.
 * Дизлайк в MVP влияет только на счётчик dislikes, не на рейтинг (ТЗ, раздел 4.3).
 */
export async function recordReaction(tx: Tx, userId: string, contentId: string, reaction: Reaction, p: RatingParams): Promise<boolean> {
  await recordView(tx, userId, contentId, p);
  const upd = await tx.execute(sql`
    update user_content_views set reaction = ${reaction}
    where user_id = ${userId} and content_id = ${contentId} and reaction = 'none' returning content_id`);
  if (!upd.length) return false;
  if (reaction === 'like') {
    const [s] = await tx.execute<{ views: number; likes: number; shares: number; saves: number }>(sql`
      update content_stats set likes = likes + 1 where content_id = ${contentId} returning views, likes, shares, saves`);
    if (s) await updateRating(tx, contentId, s, p);
  } else {
    await tx.execute(sql`update content_stats set dislikes = dislikes + 1, updated_at = now() where content_id = ${contentId}`);
  }
  return true;
}
