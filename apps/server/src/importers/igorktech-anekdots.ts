import type { Importer, RawItem } from './types.js';
import { parsePyColumns } from './pyliteral.js';

/**
 * igorktech/anekdots (Hugging Face, ODC-BY): анекдоты с anekdot.ru за 1996–2023 годы.
 * Файл anekdots.json — словарь колонок в синтаксисе Python. Колонки идут одна за другой,
 * поэтому сначала собираем нужные (total_mark, date, text, hash), затем отдаём строки.
 */
export const igorktechAnekdots: Importer = {
  source: {
    code: 'igorktech-anekdots',
    name: 'igorktech/anekdots',
    description: 'Russian anecdotes dump for 30 years (anekdot.ru, 1996–2023)',
    url: 'https://huggingface.co/datasets/igorktech/anekdots',
    license: 'ODC-BY',
  },
  async *read(file: string): AsyncIterable<RawItem> {
    const need = new Set(['total_mark', 'date', 'text', 'hash']);
    const cols: Record<string, unknown[]> = { total_mark: [], date: [], text: [], hash: [] };
    await parsePyColumns(file, (col, v) => {
      if (need.has(col)) cols[col].push(v);
    });
    const n = cols.text.length;
    for (const c of need) {
      if (cols[c].length !== n) throw new Error(`Колонка ${c}: ${cols[c].length} значений, а текстов ${n}`);
    }
    for (let i = 0; i < n; i++) {
      const mark = cols.total_mark[i];
      const ms = cols.date[i];
      yield {
        externalId: String(cols.hash[i]),
        text: String(cols.text[i] ?? ''),
        sourceScore: typeof mark === 'number' && Number.isFinite(mark) ? Math.round(mark) : null,
        sourceDate: typeof ms === 'number' && Number.isFinite(ms) ? new Date(ms) : null,
      };
    }
  },
};
