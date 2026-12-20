import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contentItems, contentLabels, moderationResults, topicSettings } from '../db/schema.js';
import type { ModerationProvider } from './types.js';
import { allLabels } from './registry.js';

/**
 * Версия разметки = сумма версий включённых провайдеров и их состав.
 * Если она изменилась (поменяли словарь или включили провайдер), весь контент размечается заново.
 */
export function moderationVersion(providers: ModerationProvider[]): string {
  return providers
    .map((p) => `${p.name}@${p.version}`)
    .sort()
    .join(',');
}

/** Создаёт переключатели для всех тем (на запуске все включены). Существующие не трогает. */
export async function ensureTopicSettings(db: Db, providers: ModerationProvider[]) {
  const labels = allLabels(providers);
  if (labels.length) await db.insert(topicSettings).values(labels.map((label) => ({ label }))).onConflictDoNothing();
}

/**
 * Размечает одну пачку анекдотов, у которых разметка не текущей версии.
 * Возвращает число обработанных. FOR UPDATE SKIP LOCKED — чтобы два экземпляра сервера не делали одно и то же.
 */
export async function moderateBatch(db: Db, providers: ModerationProvider[], batchSize = 500): Promise<number> {
  const version = moderationVersion(providers);
  return db.transaction(async (tx) => {
    const rows = await tx.execute<{ id: string; text: string | null }>(sql`
      select id, text from content_items
      where moderation_version is distinct from ${version}
      order by source_score desc nulls last
      limit ${batchSize}
      for update skip locked`);
    const items = [...rows].map((r) => ({ id: r.id, text: r.text ?? '' }));
    if (!items.length) return 0;
    const ids = items.map((i) => i.id);
    const idList = sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);

    const labelRows: (typeof contentLabels.$inferInsert)[] = [];
    const rawRows: (typeof moderationResults.$inferInsert)[] = [];
    for (const p of providers) {
      const results = await p.classify(items);
      for (const r of results) {
        for (const l of r.labels) labelRows.push({ contentId: r.contentId, label: l.label, provider: p.name, flagged: l.flagged, score: l.score ?? null });
        if (r.raw !== undefined) rawRows.push({ contentId: r.contentId, provider: p.name, raw: r.raw });
      }
    }
    // Старая разметка этих анекдотов заменяется новой целиком.
    await tx.execute(sql`delete from content_labels where content_id in (${idList})`);
    await tx.execute(sql`delete from moderation_results where content_id in (${idList})`);
    for (let i = 0; i < labelRows.length; i += 2000) await tx.insert(contentLabels).values(labelRows.slice(i, i + 2000));
    for (let i = 0; i < rawRows.length; i += 2000) await tx.insert(moderationResults).values(rawRows.slice(i, i + 2000));
    await tx.execute(sql`update content_items set moderation_status = 'done', moderation_version = ${version} where id in (${idList})`);
    return items.length;
  });
}

/**
 * Фоновая разметка на сервере: обрабатывает всё неразмеченное, затем проверяет раз в минуту.
 * Разметка всей базы (~500 тыс.) занимает несколько минут.
 */
export function startModerationWorker(db: Db, providers: ModerationProvider[], log: { info: (o: object, m: string) => void; error: (o: object, m: string) => void }) {
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  const run = async () => {
    if (stopped) return;
    let total = 0;
    const started = Date.now();
    try {
      for (;;) {
        if (stopped) break;
        const n = await moderateBatch(db, providers);
        total += n;
        if (n === 0) break;
        if (total % 20000 < n) log.info({ total }, 'moderation progress');
      }
      if (total) log.info({ total, seconds: Math.round((Date.now() - started) / 1000) }, 'moderation done');
    } catch (e) {
      log.error({ err: String(e) }, 'moderation failed, retry in 60 s');
    }
    if (!stopped) timer = setTimeout(run, 60_000);
  };
  timer = setTimeout(run, 2_000);
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
