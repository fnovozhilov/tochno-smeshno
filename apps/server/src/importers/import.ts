import { eq, inArray, and, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { contentItems, contentStats, importRuns, sources } from '../db/schema.js';
import { cleanJokeText, newShortId, textHash } from '../content/clean.js';
import type { Importer, RawItem } from './types.js';

const TRANSIENT = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ECONNREFUSED', 'CONNECTION_CLOSED', 'CONNECTION_ENDED', 'CONNECT_TIMEOUT', '57P01', '08006', '08003']);

/** Повторяет шаг при обрыве связи с базой (через интернет это бывает): до 6 попыток с паузой. */
export async function withRetry<T>(what: string, fn: () => Promise<T>, attempts = 6): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const err = e as { code?: string; cause?: { code?: string } };
      const code = err.code ?? err.cause?.code ?? '';
      if (!TRANSIENT.has(code) || i >= attempts) throw e;
      const wait = Math.min(30, 2 ** i);
      console.warn(`  связь с базой прервалась (${code}) на шаге «${what}», повтор через ${wait} с (попытка ${i + 1} из ${attempts})`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
}

export interface ImportOptions {
  limit?: number;
  batchSize?: number;
  onProgress?: (done: number) => void;
}

export interface ImportReport {
  runId: string;
  total: number;
  imported: number;
  alreadyImported: number;
  duplicates: number;
  empty: number;
  errors: number;
}

/** Импорт одной базы: очистка → дедупликация → запись. Повторный запуск не создаёт дублей. */
export async function runImport(db: Db, importer: Importer, file: string, opts: ImportOptions = {}): Promise<ImportReport> {
  const batchSize = opts.batchSize ?? 1000;
  const s = importer.source;
  await withRetry('источник', () =>
    db
      .insert(sources)
      .values({ code: s.code, kind: 'import_db', name: s.name, description: s.description, url: s.url, license: s.license })
      .onConflictDoUpdate({ target: sources.code, set: { name: s.name, description: s.description, url: s.url, license: s.license } }),
  );
  const [src] = await withRetry('источник', () => db.select({ id: sources.id }).from(sources).where(eq(sources.code, s.code)));
  const [run] = await withRetry('отчёт', () => db.insert(importRuns).values({ sourceId: src.id }).returning({ id: importRuns.id }));

  const rep: ImportReport = { runId: run.id, total: 0, imported: 0, alreadyImported: 0, duplicates: 0, empty: 0, errors: 0 };
  let batch: RawItem[] = [];

  const flush = async () => {
    if (!batch.length) return;
    const items = batch;
    batch = [];
    // уже загруженные из этого источника
    const existing = await withRetry('проверка загруженных', () =>
      db
        .select({ ext: contentItems.externalId })
        .from(contentItems)
        .where(and(eq(contentItems.sourceId, src.id), inArray(contentItems.externalId, items.map((i) => i.externalId)))),
    );
    const seen = new Set(existing.map((e) => e.ext));
    const rows: (typeof contentItems.$inferInsert)[] = [];
    const hashesInBatch = new Set<string>();
    for (const it of items) {
      if (seen.has(it.externalId)) {
        rep.alreadyImported++;
        continue;
      }
      seen.add(it.externalId);
      const text = cleanJokeText(it.text);
      if (!text) {
        rep.empty++;
        continue;
      }
      const h = textHash(text);
      if (hashesInBatch.has(h)) {
        rep.duplicates++;
        continue;
      }
      hashesInBatch.add(h);
      rows.push({
        shortId: newShortId(),
        type: 'joke',
        sourceId: src.id,
        externalId: it.externalId,
        text,
        textHash: h,
        lengthChars: [...text].length,
        sourceScore: it.sourceScore ?? null,
        sourceDate: it.sourceDate ? it.sourceDate.toISOString().slice(0, 10) : null,
      });
    }
    if (!rows.length) return;
    try {
      // Пачка пишется одной транзакцией: при обрыве связи она откатывается целиком и повторяется.
      // Совпадение текста с уже загруженным (из любого источника) — дубль: строка пропускается.
      const inserted = await withRetry('запись пачки', () =>
        db.transaction(async (tx) => {
          const ins = await tx.insert(contentItems).values(rows).onConflictDoNothing().returning({ id: contentItems.id });
          if (ins.length) await tx.insert(contentStats).values(ins.map((r) => ({ contentId: r.id }))).onConflictDoNothing();
          return ins;
        }),
      );
      rep.imported += inserted.length;
      rep.duplicates += rows.length - inserted.length;
    } catch (e) {
      rep.errors += rows.length;
      console.error('Ошибка записи пачки:', (e as Error).message);
    }
  };

  try {
    for await (const it of importer.read(file)) {
      if (opts.limit && rep.total >= opts.limit) break;
      rep.total++;
      batch.push(it);
      if (batch.length >= batchSize) {
        await flush();
        opts.onProgress?.(rep.total);
      }
    }
    await flush();
    await withRetry('отчёт', () =>
      db.update(importRuns).set({ ...rep, status: 'done', finishedAt: sql`now()` }).where(eq(importRuns.id, run.id)),
    );
  } catch (e) {
    await db
      .update(importRuns)
      .set({ ...rep, status: 'failed', finishedAt: sql`now()`, notes: { error: String((e as Error).message) } })
      .where(eq(importRuns.id, run.id));
    throw e;
  }
  return rep;
}
