import { useEffect, useRef, useState } from 'react';
import type { ContentCard, FeedMode, Reaction, SwipeMode } from '@ts/core';
import { shareCard } from './share';
import { api } from '../api/client';
import { useFeed } from './useFeed';
import { SwipeCard, type SwipeCardHandle } from './SwipeCard';

/** Экран ленты. Оформление временное: дизайн утверждается на этапе 8. */
export function Feed({ prefetchAt, first, mode = 'normal', staff = false, swipeMode = 'swipe' }: { prefetchAt: number; first: ContentCard | null; mode?: FeedMode; staff?: boolean; swipeMode?: SwipeMode }) {
  const buttons = swipeMode === 'buttons';
  const { queue, status, react, report, retry } = useFeed(prefetchAt, first, mode);
  const [sharing, setSharing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // Анекдоты, сохранённые в этой сессии ленты (кнопка меняется на «Сохранено»).
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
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
        {mode === 'recheck' ? (
          <p className="stub-title">Всё перепроверено</p>
        ) : (
          <>
            <p className="stub-title">Ты просмотрел все анекдоты</p>
            <p>Заходи попозже, чтобы увидеть свежие.</p>
          </>
        )}
      </div>
    );

  const [top, next] = queue;
  const onSwiped = (r: Reaction) => react(r);
  const onReport = () => {
    topRef.current?.flingUp(() => {
      report();
      setToast(staff ? 'Заблокировано' : 'Спасибо, передали модераторам');
      setTimeout(() => setToast(null), 1800);
    });
  };
  const onSave = async () => {
    const id = top.id;
    const next = !savedIds.has(id);
    setSavedIds((s) => {
      const n = new Set(s);
      if (next) n.add(id);
      else n.delete(id);
      return n;
    });
    try {
      await api.setSaved(id, next, 'feed');
    } catch {
      setSavedIds((s) => {
        const n = new Set(s);
        if (next) n.delete(id);
        else n.add(id);
        return n;
      });
      setToast('Не получилось сохранить');
      setTimeout(() => setToast(null), 1800);
    }
  };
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
    <div className={`stack${buttons ? ' with-arrows' : ''}`}>
      {next && (
        <article className="card under" key={next.id}>
          <div className="card-text">{next.text}</div>
        </article>
      )}
      <SwipeCard key={top.id} ref={topRef} card={top} onSwiped={onSwiped} draggable={!buttons} />
      {buttons && (
        <div className="arrows">
          <button className="arrow nope" onClick={() => topRef.current?.fling('dislike')} aria-label="Не смешно">
            ← Не смешно
          </button>
          <button className="arrow like" onClick={() => topRef.current?.fling('like')} aria-label="Смешно">
            Смешно →
          </button>
        </div>
      )}
      <div className="bottom">
        <button className="report" onClick={onReport} aria-label={staff ? 'Запрещенка: заблокировать анекдот' : 'Запрещенка: пожаловаться на анекдот'}>
          ⛔️ Запрещенка!
        </button>
        <button className="share" onClick={onShare} disabled={sharing} aria-label="Поделиться анекдотом">
          {sharing ? '…' : '✉️ Поделиться'}
        </button>
        <button className={`save${savedIds.has(top.id) ? ' on' : ''}`} onClick={onSave} aria-pressed={savedIds.has(top.id)}>
          {savedIds.has(top.id) ? '⭐ Сохранено' : '⭐ Сохранить'}
        </button>
      </div>
      {!buttons && <p className="hint">← не смешно · смешно →</p>}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
