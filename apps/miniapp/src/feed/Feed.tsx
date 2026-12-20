import { useEffect, useRef } from 'react';
import type { Reaction } from '@ts/core';
import { useFeed } from './useFeed';
import { SwipeCard, type SwipeCardHandle } from './SwipeCard';

/** Экран ленты. Оформление временное: дизайн утверждается на этапе 8. */
export function Feed({ prefetchAt }: { prefetchAt: number }) {
  const { queue, status, react, retry } = useFeed(prefetchAt);
  const topRef = useRef<SwipeCardHandle>(null);

  // Стрелки клавиатуры — для проверки в браузере на компьютере.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') topRef.current?.fling('like');
      if (e.key === 'ArrowLeft') topRef.current?.fling('dislike');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (status === 'loading' && !queue.length) return <p className="center">Загружаем анекдоты…</p>;
  if (status === 'error' && !queue.length)
    return (
      <div className="center">
        <p>Не удалось загрузить ленту.</p>
        <button className="btn" onClick={retry}>Повторить</button>
      </div>
    );
  if (!queue.length)
    return (
      <div className="center stub">
        <p className="stub-title">Ты просмотрел все анекдоты</p>
        <p>Заходи попозже, чтобы увидеть свежие.</p>
      </div>
    );

  const [top, next] = queue;
  const onSwiped = (r: Reaction) => react(r);
  return (
    <div className="stack">
      {next && (
        <article className="card under" key={next.id}>
          <div className="card-text">{next.text}</div>
        </article>
      )}
      <SwipeCard key={top.id} ref={topRef} card={top} onSwiped={onSwiped} />
      <p className="hint">← не смешно · смешно →</p>
    </div>
  );
}
