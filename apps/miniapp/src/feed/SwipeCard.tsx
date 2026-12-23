import { animate, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { LABEL_NAMES, type ContentCard, type Reaction } from '@ts/core';

const THRESHOLD = 110; // px
const FONT_MAX = 19; // px, как в макете
const FONT_MIN = 14; // мельче не уменьшаем — дальше текст прокручивается
const VELOCITY = 600; // px/s

export interface SwipeCardHandle {
  fling(r: Reaction): void;
  /** Улетает вверх — для «Запрещенки!». */
  flingUp(done: () => void): void;
}

/** Верхняя карточка: тянется по горизонтали, вертикально текст прокручивается. */
export const SwipeCard = forwardRef<SwipeCardHandle, { card: ContentCard; onSwiped: (r: Reaction) => void; draggable?: boolean }>(function SwipeCard(
  { card, onSwiped, draggable = true },
  ref,
) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-300, 0, 300], [-14, 0, 14]);
  const likeOpacity = useTransform(x, [20, THRESHOLD], [0, 1]);
  const nopeOpacity = useTransform(x, [-THRESHOLD, -20], [1, 0]);

  // Длинный анекдот: уменьшаем шрифт, пока текст не поместится на карточку целиком.
  const textRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    let fs = FONT_MAX;
    el.style.fontSize = `${fs}px`;
    while (fs > FONT_MIN && el.scrollHeight > el.clientHeight + 1) {
      fs -= 1;
      el.style.fontSize = `${fs}px`;
    }
  }, [card.text]);

  const hasBadge = card.staff?.reports !== undefined || (card.staff?.labels?.length ?? 0) > 0;

  const fling = (r: Reaction) => {
    const to = (r === 'like' ? 1 : -1) * (window.innerWidth + 200);
    animate(x, to, { duration: 0.28, ease: 'easeIn' }).then(() => onSwiped(r));
  };
  const flingUp = (done: () => void) => {
    animate(y, -window.innerHeight, { duration: 0.3, ease: 'easeIn' }).then(done);
  };
  useImperativeHandle(ref, () => ({ fling, flingUp }));

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > THRESHOLD || info.velocity.x > VELOCITY) fling('like');
    else if (info.offset.x < -THRESHOLD || info.velocity.x < -VELOCITY) fling('dislike');
    else animate(x, 0, { type: 'spring', stiffness: 400, damping: 30 });
  };

  return (
    <motion.article className={`card top${draggable ? '' : ' fixed'}${hasBadge ? ' with-badge' : ''}`} style={{ x, y, rotate }} drag={draggable ? 'x' : false} dragElastic={0.9} dragMomentum={false} onDragEnd={onDragEnd}>
      <motion.span className="stamp like" style={{ opacity: likeOpacity }}>Смешно</motion.span>
      <motion.span className="stamp nope" style={{ opacity: nopeOpacity }}>Не смешно</motion.span>
      {card.staff?.reports !== undefined && <div className="badge reports">🚩 Жалоба клиента · {card.staff.reports}</div>}
      {card.staff?.labels && card.staff.labels.length > 0 && (
        <div className="badge labels">
          🤖 Автоматика:{' '}
          {card.staff.labels.map((l, i) => (
            <span key={l.label}>
              {i > 0 && ' · '}
              <b>{LABEL_NAMES[l.label] ?? l.label}</b>
              {l.words.length ? ` (${l.words.slice(0, 3).join(', ')})` : ''}
            </span>
          ))}
        </div>
      )}
      <div className="card-text" ref={textRef}>{card.text}</div>
    </motion.article>
  );
});
