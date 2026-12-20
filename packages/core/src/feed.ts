import type { FeedPool } from './types.js';

/**
 * Состав пачки ленты (ТЗ, раздел 4.3).
 * - Доля newShare — новинки (уже отсортированы по оценке из исходной базы).
 * - Остальное — анекдоты, вышедшие из новинок, с рейтингом не ниже среднего (top, уже по рейтингу).
 * - Если top кончились — добираем новинками; если и они кончились — остальными по рейтингу (rest).
 * Новинки равномерно вкраплены в пачку, а не идут подряд.
 */
export function composeBatch<T>(
  pools: { new: T[]; top: T[]; rest: T[] },
  size: number,
  newShare: number,
): { item: T; pool: FeedPool }[] {
  const wantNew = Math.round(size * newShare);
  const news = pools.new.slice(0, wantNew).map((item) => ({ item, pool: 'new' as const }));
  const tops = pools.top.slice(0, size - news.length).map((item) => ({ item, pool: 'top' as const }));
  let extraNew: { item: T; pool: FeedPool }[] = [];
  if (news.length + tops.length < size) {
    extraNew = pools.new.slice(news.length, news.length + size - news.length - tops.length).map((item) => ({ item, pool: 'new' as const }));
  }
  const have = news.length + tops.length + extraNew.length;
  const rest = pools.rest.slice(0, size - have).map((item) => ({ item, pool: 'rest' as const }));

  // Нет «лучших» — отдаём новинки подряд в порядке оценки, затем остальные.
  if (!tops.length) return [...news, ...extraNew, ...rest];
  // Иначе основной поток — top и добор; новинки вкраплены через равные промежутки.
  const main = [...tops, ...extraNew, ...rest];
  const total = main.length + news.length;
  const slots = new Set(news.map((_, k) => Math.floor(((k + 0.5) * total) / news.length)));
  const out: { item: T; pool: FeedPool }[] = [];
  let ni = 0;
  let mi = 0;
  for (let i = 0; i < total; i++) {
    if ((slots.has(i) && ni < news.length) || mi >= main.length) out.push(news[ni++]);
    else out.push(main[mi++]);
  }
  return out;
}
