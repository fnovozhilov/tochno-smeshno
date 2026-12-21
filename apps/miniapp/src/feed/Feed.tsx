import { useEffect, useRef, useState } from 'react';
import type { ContentCard, Reaction } from '@ts/core';
import { shareCard } from './share';
import { useFeed } from './useFeed';
import { SwipeCard, type SwipeCardHandle } from './SwipeCard';

/** Экран ленты. Оформление временное: дизайн утверждается на этапе 8. */
export function Feed({ prefetchAt, first }: { prefetchAt: number; first: ContentCard | null }) {
  const { queue, status, react, retry } = useFeed(prefetchAt, first);
  const [sharing, setSharing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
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
  const onShare = async () => {
    if (sharing) return;
    setSharing(true);
    const r = await shareCard(top);
    setSharing(false);
    if (r === 'sent') setToast('Отправлено!');
    if (r === 'error') setToast('Не получилось, попробуй ещё раз');
    if (r === 'sent' || r === 'error') setTimeout(() => setToast(null), 2000);
  };
  return (
    <div className="stack">
      {next && (
        <article className="card under" key={next.id}>
          <div className="card-text">{next.text}</div>
        </article>
      )}
      <SwipeCard key={top.id} ref={topRef} card={top} onSwiped={onSwiped} />
      <div className="bottom">
        <span className="hint">← не смешно</span>
        <button className="share" onClick={onShare} disabled={sharing} aria-label="Поделиться анекдотом">
          {sharing ? '…' : 'Поделиться'}
        </button>
        <span className="hint">смешно →</span>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
