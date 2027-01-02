import { createReadStream } from 'node:fs';

/**
 * Потоковый разбор CSV (RFC 4180): кавычки, запятые и переносы строк внутри полей.
 * Первая строка файла — заголовки; каждая следующая отдаётся как объект {колонка: значение}.
 */
export async function* parseCsv(file: string): AsyncIterable<Record<string, string>> {
  let header: string[] | null = null;
  for await (const row of rows(file)) {
    if (!header) {
      header = row;
      continue;
    }
    const obj: Record<string, string> = {};
    for (let i = 0; i < header.length; i++) obj[header[i]] = row[i] ?? '';
    yield obj;
  }
}

async function* rows(file: string): AsyncIterable<string[]> {
  let field = '';
  let row: string[] = [];
  let quoted = false;
  let afterQuote = false;
  let first = true;

  const pushField = () => {
    row.push(field);
    field = '';
  };
  const pushRow = () => {
    pushField();
    const r = row;
    row = [];
    return r;
  };

  const stream = createReadStream(file, { encoding: 'utf-8', highWaterMark: 64 * 1024 });
  for await (const chunk of stream) {
    for (const ch of chunk as string) {
      if (first) {
        first = false;
        if (ch === '\uFEFF') continue; // BOM в начале файла
      }
      if (quoted) {
        if (ch === '"') {
          quoted = false;
          afterQuote = true;
        } else field += ch;
        continue;
      }
      if (afterQuote) {
        afterQuote = false;
        if (ch === '"') {
          field += '"';
          quoted = true;
          continue;
        }
      }
      if (ch === '"' && field === '') {
        quoted = true;
        continue;
      }
      if (ch === ',') {
        pushField();
        continue;
      }
      if (ch === '\n') {
        yield pushRow();
        continue;
      }
      if (ch === '\r') continue;
      field += ch;
    }
  }
  if (field !== '' || row.length) yield pushRow();
}