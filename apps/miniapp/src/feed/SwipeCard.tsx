import { animate, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import { forwardRef, useImperativeHandle } from 'react';
import type { ContentCard, Reaction } from '@ts/core';

const THRESHOLD = 110; // px
const VELOCITY = 600; // px/s

export interface SwipeCardHandle {
  fling(r: Reaction): void;
}

/** Верхняя карточка: тянется по горизонтали, вертикально текст прокручивается. */
export const SwipeCard = forwardRef<SwipeCardHandle, { card: ContentCard; onSwiped: (r: Reaction) => void }>(function SwipeCard(
  { card, onSwiped },
  ref,
) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-300, 0, 300], [-14, 0, 14]);
  const likeOpacity = useTransform(x, [20, THRESHOLD], [0, 1]);
  const nopeOpacity = useTransform(x, [-THRESHOLD, -20], [1, 0]);

  const fling = (r: Reaction) => {
    const to = (r === 'like' ? 1 : -1) * (window.innerWidth + 200);
    animate(x, to, { duration: 0.28, ease: 'easeIn' }).then(() => onSwiped(r));
  };
  useImperativeHandle(ref, () => ({ fling }));

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > THRESHOLD || info.velocity.x > VELOCITY) fling('like');
    else if (info.offset.x < -THRESHOLD || info.velocity.x < -VELOCITY) fling('dislike');
    else animate(x, 0, { type: 'spring', stiffness: 400, damping: 30 });
  };

  return (
    <motion.article className="card top" style={{ x, rotate }} drag="x" dragElastic={0.9} dragMomentum={false} onDragEnd={onDragEnd}>
      <motion.span className="stamp like" style={{ opacity: likeOpacity }}>Смешно</motion.span>
      <motion.span className="stamp nope" style={{ opacity: nopeOpacity }}>Не смешно</motion.span>
      <div className="card-text">{card.text}</div>
    </motion.article>
  );
});
