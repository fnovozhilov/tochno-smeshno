import { createReadStream } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

/**
 * Потоковый разбор файла вида {'колонка': [значение, ...], ...} в синтаксисе Python
 * (так устроен anekdots.json из igorktech/anekdots: это не строгий JSON).
 * Файл читается кусками; для каждого значения вызывается onValue(колонка, значение).
 * Поддерживаются строки в '…' и "…" с экранированием Python, целые и дробные числа,
 * None, nan, inf, True, False.
 */
export async function parsePyColumns(
  file: string,
  onValue: (column: string, value: unknown) => void,
): Promise<void> {
  const S = { Top: 0, Str: 1, Esc: 2, Scalar: 3 } as const;
  type St = (typeof S)[keyof typeof S];
  let state = S.Top as St;
  let depth = 0;
  let key: string | null = null;
  let quote = '';
  let buf: string[] = [];
  let scalar = '';
  let esc = ''; // накопитель для \x, \u, \U

  const emit = (v: unknown) => {
    if (depth === 1) {
      if (typeof v !== 'string') throw new Error('Ожидалось имя колонки');
      key = v;
    } else if (depth === 2 && key !== null) onValue(key, v);
  };
  const scalarValue = (t: string): unknown => {
    if (t === 'None') return null;
    if (t === 'True') return true;
    if (t === 'False') return false;
    if (t === 'nan') return NaN;
    if (t === 'inf') return Infinity;
    if (t === '-inf') return -Infinity;
    const n = Number(t);
    if (Number.isNaN(n)) throw new Error(`Непонятное значение: ${t.slice(0, 40)}`);
    return n;
  };
  const SIMPLE: Record<string, string> = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', a: '\x07', b: '\b', f: '\f', v: '\v', '0': '\0' };

  const decoder = new StringDecoder('utf8');
  const stream = createReadStream(file, { highWaterMark: 1 << 20 });

  const feed = (chunk: string) => {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      switch (state) {
        case S.Str:
          if (c === '\\') state = S.Esc;
          else if (c === quote) {
            state = S.Top;
            emit(buf.join(''));
            buf = [];
          } else {
            // быстрый путь: копируем кусок до следующей кавычки или обратной косой
            let j = i;
            while (j < chunk.length && chunk[j] !== quote && chunk[j] !== '\\') j++;
            buf.push(chunk.slice(i, j));
            i = j - 1;
          }
          break;
        case S.Esc:
          if (esc) {
            esc += c;
            const need = esc[0] === 'x' ? 3 : esc[0] === 'u' ? 5 : 9;
            if (esc.length === need) {
              buf.push(String.fromCodePoint(parseInt(esc.slice(1), 16)));
              esc = '';
              state = S.Str;
            }
          } else if (c === 'x' || c === 'u' || c === 'U') esc = c;
          else {
            buf.push(SIMPLE[c] ?? '\\' + c);
            state = S.Str;
          }
          break;
        case S.Scalar:
          if (c === ',' || c === ']' || c === '}' || c === ' ' || c === '\n' || c === '\r' || c === '\t') {
            emit(scalarValue(scalar));
            scalar = '';
            state = S.Top;
            i--; // разделитель обработает S.Top
          } else scalar += c;
          break;
        case S.Top:
          if (c === "'" || c === '"') {
            quote = c;
            state = S.Str;
          } else if (c === '{' || c === '[') depth++;
          else if (c === '}' || c === ']') depth--;
          else if (c === ',' || c === ':' || c === ' ' || c === '\n' || c === '\r' || c === '\t') {
            /* разделители */
          } else {
            scalar = c;
            state = S.Scalar;
          }
          break;
      }
    }
  };

  for await (const chunk of stream) feed(decoder.write(chunk as Buffer));
  feed(decoder.end());
  if (state === S.Scalar && scalar) emit(scalarValue(scalar));
  if (state === S.Str || state === S.Esc) throw new Error('Файл оборван внутри строки');
}
