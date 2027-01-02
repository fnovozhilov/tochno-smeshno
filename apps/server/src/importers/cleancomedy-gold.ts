import { createHash } from 'node:crypto';
import type { Importer, RawItem } from './types.js';
import { parseCsv } from './csv.js';

/**
 * CleanComedy Russian Gold (CC BY 4.0): 1000 русских шуток,
 * у каждой оценка смешности от 1 до 5 — среднее пяти живых оценок.
 * Файл: russian/clean_comedy_gold_ru.csv (колонки text, score, score1…score5).
 */
export const cleancomedyGold: Importer = {
  source: {
    code: 'cleancomedy-gold',
    name: 'CleanComedy Russian Gold',
    description: '1000 русских шуток с человеческими оценками смешности (CC BY 4.0)',
    url: 'https://github.com/gorovuha/CleanComedy',
    license: 'CC-BY-4.0',
  },
  async *read(file: string): AsyncIterable<RawItem> {
    for await (const row of parseCsv(file)) {
      const text = row.text ?? '';
      const score = Number.parseFloat(row.score ?? '');
      yield {
        externalId: createHash('sha256').update(text).digest('hex').slice(0, 32),
        text,
        sourceScore: Number.isFinite(score) ? score : null,
        sourceDate: null,
      };
    }
  },
};