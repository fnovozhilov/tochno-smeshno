import { describe, it, expect } from 'vitest';
import { computeRating, DEFAULT_RATING_PARAMS } from './rating.js';

describe('computeRating', () => {
  it('новый анекдот получает C/D', () => {
    expect(computeRating({ views: 0, likes: 0, shares: 0, saves: 0 })).toBeCloseTo(0.5);
  });
  it('совпадает с примером из калькулятора ТЗ', () => {
    expect(computeRating({ views: 100, likes: 30, shares: 5, saves: 0 })).toBeCloseTo(81 / 102);
  });
  it('сохранение весит как E лайков (пример из калькулятора: 100 показов, 30 лайков, 10 сохранений)', () => {
    expect(computeRating({ views: 100, likes: 30, shares: 0, saves: 10 })).toBeCloseTo(81 / 102);
  });
  it('пересылка весит как B лайков', () => {
    const one = computeRating({ views: 10, likes: 0, shares: 1, saves: 0 });
    const ten = computeRating({ views: 10, likes: DEFAULT_RATING_PARAMS.b, shares: 0, saves: 0 });
    expect(one).toBeCloseTo(ten);
  });
  it('параметры можно переопределить', () => {
    expect(computeRating({ views: 0, likes: 0, shares: 0, saves: 0 }, { a: 1, b: 1, c: 0, d: 1, e: 1 })).toBe(0);
  });
});
