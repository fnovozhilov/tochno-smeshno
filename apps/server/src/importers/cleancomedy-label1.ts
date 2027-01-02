import { createHash } from 'node:crypto';
import type { Importer, RawItem } from './types.js';
import { parseCsv } from './csv.js';

/**
 * CleanComedy Russian, только humour_label = 1 (CC BY 4.0): ~26 372 шутки.
 * Отдельная база-«резерв»: в MVP не импортируется, подключается позже.
 * Файл: russian/clean_comedy_ru.csv (колонки text, humour_label).
 */
export const cleancomedyLabel1: Importer = {
  source: {
    code: 'cleancomedy-label1',
    name: 'CleanComedy Russian (label=1)',
    description: 'Очищенные русские шутки с меткой «смешно» (CC BY 4.0)',
    url: 'https://github.com/gorovuha/CleanComedy',
    license: 'CC-BY-4.0',
  },
  async *read(file: string): AsyncIterable<RawItem> {
    for await (const row of parseCsv(file)) {
      if (row.humour_label !== '1') continue;
      const text = row.text ?? '';
      yield {
        externalId: createHash('sha256').update(text).digest('hex').slice(0, 32),
        text,
        sourceScore: null,
        sourceDate: null,
      };
    }
  },
};