import { sql } from 'drizzle-orm';
import type { ContentCard } from '@ts/core';
import type { Db } from '../db/client.js';
import { decodeStartParam } from './startParam.js';
import { logEvent } from '../feed/events.js';

/**
 * Открытие по ссылке «Поделиться» (ТЗ, раздел 4.4): запись перехода и пригласившего,
 * возврат анекдота, который получатель должен увидеть первым.
 */
export async function handleReferral(
  db: Db,
  u: { id: string; isNewUser: boolean; startParam: string | null },
  sessionId: string,
): Promise<ContentCard | null> {
  const p = decodeStartParam(u.startParam);
  if (!p) return null;
  // «Пригласить друга» — без анекдота; «Поделиться» — с анекдотом, который получатель увидит первым.
  const rows = p.kind === 'share'
    ? await db.execute<{ id: string; short_id: string; text: string; blocked: boolean }>(sql`
        select id, short_id, text, review_status = 'blocked' as blocked from content_items where short_id = ${p.shortId}`)
    : [];
  const item = rows[0];
  const inviter = p.inviterUserId !== u.id
    ? (await db.execute<{ id: string }>(sql`select id from users where id = ${p.inviterUserId}`))[0]?.id ?? null
    : null;

  await db.execute(sql`
    insert into referrals (invited_user_id, inviter_user_id, content_id, start_param, is_new_user)
    values (${u.id}, ${inviter}, ${item?.id ?? null}, ${u.startParam}, ${u.isNewUser})`);
  if (u.isNewUser && inviter) {
    await db.execute(sql`
      update users set invited_by_user_id = ${inviter}, invited_with_content_id = ${item?.id ?? null}
      where id = ${u.id} and invited_by_user_id is null`);
  }
  await logEvent(db, {
    userId: u.id,
    sessionId,
    type: 'referral_open',
    contentId: item?.id ?? null,
    payload: { kind: p.kind, inviterUserId: inviter, isNewUser: u.isNewUser },
  });
  if (!item || item.blocked) return null;
  return { id: item.id, shortId: item.short_id, type: 'joke', text: item.text, pool: 'shared' };
}
