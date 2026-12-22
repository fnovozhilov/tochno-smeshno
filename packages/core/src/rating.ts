/**
 * Формула «смешности» (ТЗ, раздел 4.3).
 * рейтинг = (A × лайки + B × пересылки + E × сохранения + C) / (показы + D)
 * Модуль отдельный, чтобы формулу можно было заменить целиком.
 */
export interface RatingParams {
  a: number; // вес лайка
  b: number; // вес отправленной пересылки
  c: number; // сглаживание числителя
  d: number; // сглаживание знаменателя
  e: number; // вес сохранения (сколько человек сейчас держат анекдот в сохранённых)
}

export interface RatingInput {
  views: number;
  likes: number;
  shares: number;
  saves: number;
}

export const DEFAULT_RATING_PARAMS: RatingParams = { a: 1, b: 10, c: 1, d: 2, e: 5 };

export function computeRating(s: RatingInput, p: RatingParams = DEFAULT_RATING_PARAMS): number {
  const denom = s.views + p.d;
  if (denom <= 0) return 0;
  return (p.a * s.likes + p.b * s.shares + p.e * s.saves + p.c) / denom;
}
