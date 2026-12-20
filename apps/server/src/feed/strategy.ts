import { sql, type SQL } from 'drizzle-orm';
import { composeBatch, type ContentCard, type FeedPool } from '@ts/core';
import type { Db } from '../db/client.js';
import type { Config } from '../config.js';

/**
 * Стратегия ленты (ТЗ, раздел 4.3). Отдельный модуль: «умная» персонализация будет новой стратегией
 * с тем же интерфейсом.
 */
export interface FeedStrategy {
  nextBatch(userId: string, exclude: string[]): Promise<ContentCard[]>;
}

interface Row {
  id: string;
  short_id: string;
  text: string;
  [k: string]: unknown;
}

/** Средний рейтинг вышедших из новинок; пересчитывается не чаще раза в минуту. */
function averageRatingCache(db: Db, cfg: Config) {
  let value: number | null = null;
  let at = 0;
  return async (): Promise<number | null> => {
    if (Date.now() - at < 60_000) return value;
    const r = await db.execute<{ avg: number | null }>(
      sql`select avg(rating)::float8 as avg from content_stats where views >= ${cfg.NEW_CONTENT_MAX_VIEWS}`,
    );
    value = r[0]?.avg ?? null;
    at = Date.now();
    return value;
  };
}

export function createRatingStrategy(db: Db, cfg: Config): FeedStrategy {
  const avgRating = averageRatingCache(db, cfg);

  /** Условия показа анекдота конкретному пользователю. */
  const eligible = (userId: string, exclude: string[]): SQL => sql`
    c.type = 'joke'
    and c.length_chars <= ${cfg.MAX_TEXT_LENGTH}
    and c.review_status <> 'blocked'
    and c.moderation_version is not null
    and (
      c.review_status = 'checked'
      or not exists (
        select 1 from content_labels l join topic_settings t on t.label = l.label
        where l.content_id = c.id and l.flagged and not t.enabled
      )
    )
    and not exists (select 1 from user_content_views v where v.user_id = ${userId} and v.content_id = c.id)
    ${exclude.length ? sql`and c.id not in (${sql.join(exclude.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``}`;

  /** Новинки: идём по индексу оценки из исходной базы и берём первые подходящие. */
  const pickNew = async (where: SQL, limit: number): Promise<Row[]> => {
    if (limit <= 0) return [];
    return [
      ...(await db.execute<Row>(sql`
        select c.id, c.short_id, c.text from content_items c
        where ${where}
          and exists (select 1 from content_stats s where s.content_id = c.id and s.views < ${cfg.NEW_CONTENT_MAX_VIEWS})
        order by c.source_score desc nulls last, c.id limit ${limit}`)),
    ];
  };

  /** Вышедшие из новинок: идём по индексу рейтинга. */
  const pickRated = async (where: SQL, ratingCond: SQL, limit: number): Promise<Row[]> => {
    if (limit <= 0) return [];
    return [
      ...(await db.execute<Row>(sql`
        select c.id, c.short_id, c.text from content_stats s
        join content_items c on c.id = s.content_id
        where s.views >= ${cfg.NEW_CONTENT_MAX_VIEWS} and ${ratingCond} and ${where}
        order by s.rating desc limit ${limit}`)),
    ];
  };

  return {
    async nextBatch(userId, exclude) {
      const size = cfg.FEED_BATCH_SIZE;
      const base = eligible(userId, exclude);
      const avg = await avgRating();
      const newRows = await pickNew(base, size);
      const topRows = avg === null ? [] : await pickRated(base, sql`s.rating >= ${avg}`, size);
      const restRows =
        newRows.length + topRows.length >= size
          ? []
          : await pickRated(base, avg === null ? sql`true` : sql`s.rating < ${avg}`, size);

      return composeBatch({ new: newRows, top: topRows, rest: restRows }, size, cfg.NEW_CONTENT_SHARE).map(
        ({ item, pool }: { item: Row; pool: FeedPool }): ContentCard => ({ id: item.id, shortId: item.short_id, type: 'joke', text: item.text, pool }),
      );
    },
  };
}
