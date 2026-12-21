import { sql, type SQL } from 'drizzle-orm';
import type { ContentCard } from '@ts/core';
import type { Db } from '../db/client.js';
import type { Config } from '../config.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const idList = (ids: string[]): SQL => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);

/**
 * Очередь жалоб (ТЗ, раздел 4.6): непроверенные анекдоты с жалобами, которых этот админ/модератор ещё не видел.
 * Больше жалоб — выше; при равенстве — раньше первая жалоба.
 */
export async function complaintQueue(db: Db, userId: string, exclude: string[], limit: number): Promise<ContentCard[]> {
  const rows = await db.execute<{ id: string; short_id: string; text: string; n: number }>(sql`
    select c.id, c.short_id, c.text, count(r.id)::int as n
    from reports r join content_items c on c.id = r.content_id
    where c.review_status = 'unchecked'
      and not exists (select 1 from user_content_views v where v.user_id = ${userId} and v.content_id = c.id)
      ${exclude.length ? sql`and c.id not in (${idList(exclude)})` : sql``}
    group by c.id
    order by count(r.id) desc, min(r.created_at)
    limit ${limit}`);
  return [...rows].map((r) => ({ id: r.id, shortId: r.short_id, type: 'joke', text: r.text, pool: 'reports', staff: { reports: r.n } }));
}

/**
 * Перепроверка запрещенки (ТЗ, раздел 4.6): непроверенные анекдоты с любой меткой автоматики,
 * не виденные этим человеком, не длинные; от лучших по оценке anekdot.ru к худшим.
 */
export async function recheckQueue(db: Db, cfg: Config, userId: string, exclude: string[], limit: number): Promise<ContentCard[]> {
  const rows = await db.execute<{ id: string; short_id: string; text: string }>(sql`
    select c.id, c.short_id, c.text from content_items c
    where c.review_status = 'unchecked'
      and c.length_chars <= ${cfg.MAX_TEXT_LENGTH}
      and exists (select 1 from content_labels l where l.content_id = c.id and l.flagged)
      and not exists (select 1 from user_content_views v where v.user_id = ${userId} and v.content_id = c.id)
      ${exclude.length ? sql`and c.id not in (${idList(exclude)})` : sql``}
    order by c.source_score desc nulls last, c.id
    limit ${limit}`);
  const items = [...rows];
  if (!items.length) return [];
  // Метки и найденные слова для показа на карточке.
  const raw = await db.execute<{ content_id: string; label: string; words: string[] | null }>(sql`
    select l.content_id, l.label,
      (select array_agg(distinct w) from moderation_results m, jsonb_array_elements_text(m.raw -> l.label) w
        where m.content_id = l.content_id) as words
    from content_labels l
    where l.flagged and l.content_id in (${idList(items.map((i) => i.id))})`);
  const byId = new Map<string, { label: string; words: string[] }[]>();
  for (const r of raw) {
    const list = byId.get(r.content_id) ?? [];
    if (!list.some((x) => x.label === r.label)) list.push({ label: r.label, words: r.words ?? [] });
    byId.set(r.content_id, list);
  }
  return items.map((r) => ({ id: r.id, shortId: r.short_id, type: 'joke', text: r.text, pool: 'recheck', staff: { labels: byId.get(r.id) ?? [] } }));
}

/** Свайп админа/модератора: анекдот становится «проверен» (если не был заблокирован). */
export async function markChecked(tx: Tx, userId: string, contentId: string): Promise<boolean> {
  const r = await tx.execute(sql`
    update content_items set review_status = 'checked', reviewed_by = ${userId}, reviewed_at = now()
    where id = ${contentId} and review_status <> 'blocked' returning id`);
  return r.length > 0;
}

/** «Запрещенка!» админа/модератора: блокировка навсегда. Возвращает число жалоб и метки на момент блокировки. */
export async function blockContent(tx: Tx, userId: string, contentId: string) {
  const r = await tx.execute<{ reports: number; labels: string[] | null }>(sql`
    with upd as (
      update content_items set review_status = 'blocked', reviewed_by = ${userId}, reviewed_at = now()
      where id = ${contentId} and review_status <> 'blocked' returning id)
    select (select count(*)::int from reports where content_id = ${contentId}) as reports,
           (select array_agg(distinct label) from content_labels where content_id = ${contentId} and flagged) as labels
    from upd`);
  return r[0] ?? null;
}
