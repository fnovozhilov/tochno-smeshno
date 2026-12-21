import { useCallback, useEffect, useRef, useState } from 'react';
import type { ContentCard, FeedMode, Reaction } from '@ts/core';
import { api } from '../api/client';

type Status = 'loading' | 'ready' | 'exhausted' | 'error';

/**
 * Очередь карточек ленты: подгрузка пачками заранее, учёт показов и свайпов.
 * Не зависит от способа ввода: свайп и (позже) кнопки вызывают один и тот же react().
 */
export function useFeed(prefetchAt: number, first: ContentCard | null = null, mode: FeedMode = 'normal') {
  // Анекдот из ссылки «Поделиться» стоит первым в очереди.
  const [queue, setQueue] = useState<ContentCard[]>(first ? [first] : []);
  const [status, setStatus] = useState<Status>('loading');
  const loading = useRef(false);
  const noMore = useRef(false);
  const shownAt = useRef<{ id: string; at: number } | null>(null);
  const position = useRef(0);

  const load = useCallback(async (current: ContentCard[]) => {
    if (loading.current) return;
    loading.current = true;
    try {
      const res = await api.feed(current.map((c) => c.id), mode);
      const cards = res.items.flatMap((i) => (i.kind === 'content' ? [i.card] : []));
      if (!cards.length) noMore.current = true;
      setQueue((q) => {
        const have = new Set(q.map((c) => c.id));
        const next = [...q, ...cards.filter((c) => !have.has(c.id))];
        if (!next.length) setStatus(res.exhausted ? 'exhausted' : 'ready');
        else setStatus('ready');
        return next;
      });
    } catch {
      setStatus((s) => (s === 'loading' ? 'error' : s));
    } finally {
      loading.current = false;
    }
  }, [mode]);

  useEffect(() => {
    void load(first ? [first] : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  // Показ верхней карточки и предзагрузка.
  const top = queue[0];
  useEffect(() => {
    if (!top) {
      // Очередь пуста, а сервер больше не дал — проверяем ещё раз без исключений (сервер запишет feed_exhausted).
      if (noMore.current && status === 'ready') void load([]);
      return;
    }
    if (shownAt.current?.id !== top.id) {
      shownAt.current = { id: top.id, at: Date.now() };
      api.view(top.id, top.pool, position.current++);
    }
    if (queue.length <= prefetchAt && !noMore.current) void load(queue);
  }, [top, queue, prefetchAt, load, status]);

  const react = useCallback(
    (reaction: Reaction) => {
      if (!top) return;
      const ms = shownAt.current?.id === top.id ? Date.now() - shownAt.current.at : 0;
      api.react(top.id, reaction, ms, top.pool, mode);
      setQueue((q) => q.slice(1));
    },
    [top, mode],
  );

  /** «Запрещенка!» верхней карточки: жалоба (клиент) или блокировка (админ, модератор). */
  const report = useCallback(() => {
    if (!top) return;
    api.report(top.id, top.pool, mode);
    setQueue((q) => q.slice(1));
  }, [top, mode]);

  const retry = useCallback(() => {
    setStatus('loading');
    noMore.current = false;
    void load([]);
  }, [load]);

  return { queue, status, react, report, retry };
}
