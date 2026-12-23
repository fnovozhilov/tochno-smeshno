import { animate, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import { forwardRef, useImperativeHandle } from 'react';
import { LABEL_NAMES, type ContentCard, type Reaction } from '@ts/core';

const THRESHOLD = 110; // px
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
    <motion.article className={`card top${draggable ? '' : ' fixed'}`} style={{ x, y, rotate }} drag={draggable ? 'x' : false} dragElastic={0.9} dragMomentum={false} onDragEnd={onDragEnd}>
      <motion.span className="stamp like" style={{ opacity: likeOpacity }}>Смешно</motion.span>
      <motion.span className="stamp nope" style={{ opacity: nopeOpacity }}>Не смешно</motion.span>
      {card.staff?.reports !== undefined && <div className="badge reports">Жалоба клиента · {card.staff.reports}</div>}
      {card.staff?.labels && card.staff.labels.length > 0 && (
        <div className="badge labels">
          Автоматика:{' '}
          {card.staff.labels.map((l) => `${LABEL_NAMES[l.label] ?? l.label}${l.words.length ? ` (${l.words.slice(0, 3).join(', ')})` : ''}`).join(' · ')}
        </div>
      )}
      <div className="card-text">{card.text}</div>
    </motion.article>
  );
});
