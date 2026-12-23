import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { createGunzip, createGzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import type { Sql } from 'postgres';

/**
 * Резервная копия базы без pg_dump: схема создаётся миграциями (папка drizzle),
 * а в копию попадают только данные — команды COPY в формате psql, сжатые gzip.
 * Такой файл восстанавливается командой `restore` (или вручную через psql после миграций).
 */

const q = (ident: string) => `"${ident.replace(/"/g, '""')}"`;

export interface TableInfo {
  name: string;
  columns: string[];
}

/** Таблицы схемы public в порядке, где родитель идёт раньше ссылающихся на него. */
export async function listTables(sql: Sql): Promise<TableInfo[]> {
  const tables = (await sql<{ name: string }[]>`select tablename as name from pg_tables where schemaname = 'public' order by tablename`).map((r) => r.name);
  const fks = await sql<{ child: string; parent: string }[]>`
    select cl.relname as child, pl.relname as parent
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_class pl on pl.oid = c.confrelid
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace`;
  const deps = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const f of fks) if (f.child !== f.parent) deps.get(f.child)?.add(f.parent);
  const ordered: string[] = [];
  const visit = (t: string, path: Set<string>) => {
    if (ordered.includes(t) || path.has(t)) return;
    path.add(t);
    for (const p of deps.get(t) ?? []) visit(p, path);
    ordered.push(t);
  };
  for (const t of tables) visit(t, new Set());
  const out: TableInfo[] = [];
  for (const name of ordered) {
    const cols = await sql<{ attname: string }[]>`
      select attname from pg_attribute
      where attrelid = ${'public.' + q(name)}::regclass and attnum > 0 and not attisdropped and attgenerated = ''
      order by attnum`;
    out.push({ name, columns: cols.map((c) => c.attname) });
  }
  return out;
}

export interface DumpResult {
  file: string;
  bytes: number;
  sha256: string;
  rows: Record<string, number>;
  seconds: number;
}

export async function dumpDatabase(sql: Sql, file: string, meta: Record<string, string> = {}): Promise<DumpResult> {
  const started = Date.now();
  const gz = createGzip({ level: 6 });
  const out = createWriteStream(file);
  const done = pipeline(gz, out);
  const write = async (s: string | Buffer) => {
    if (!gz.write(s)) await once(gz, 'drain');
  };
  const rows: Record<string, number> = {};

  // Один снимок базы на всю копию: данные всех таблиц согласованы между собой.
  await sql.begin('isolation level repeatable read read only', async (tx) => {
    const migrations = await tx<{ n: number; last: string | null }[]>`
      select count(*)::int as n, max(created_at)::text as last from drizzle.__drizzle_migrations`.catch(() => [{ n: 0, last: null }]);
    await write(`-- Точно смешно: резервная копия данных\n`);
    await write(`-- meta: ${JSON.stringify({ created: new Date().toISOString(), migrations: migrations[0].n, lastMigration: migrations[0].last, ...meta })}\n`);
    await write(`-- Восстановление: npm run backup -- restore <файл> (схема создаётся миграциями приложения).\n`);
    for (const t of await listTables(tx as unknown as Sql)) {
      const cols = t.columns.map(q).join(', ');
      await write(`\nCOPY public.${q(t.name)} (${cols}) FROM stdin;\n`);
      // Данные COPY идут прямо в gzip; строки считаем по переводам строки (в формате COPY одна строка = одна запись).
      let n = 0;
      const src = await tx.unsafe(`copy (select ${cols} from public.${q(t.name)}) to stdout`).readable();
      for await (const chunk of src as AsyncIterable<Buffer>) {
        for (let i = 0; i < chunk.length; i++) if (chunk[i] === 10) n++;
        await write(chunk);
      }
      rows[t.name] = n;
      await write(`\\.\n`);
    }
    const seqs = await tx<{ name: string; last: string | null }[]>`
      select sequencename as name, last_value::text as last from pg_sequences where schemaname = 'public'`;
    await write('\n');
    for (const s of seqs) {
      await write(s.last === null ? `SELECT pg_catalog.setval('public.${q(s.name)}', 1, false);\n` : `SELECT pg_catalog.setval('public.${q(s.name)}', ${s.last}, true);\n`);
    }
    await write(`\n-- rows: ${JSON.stringify(rows)}\n`);
  });
  gz.end();
  await done;
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk as Buffer);
    bytes += (chunk as Buffer).length;
  }
  return { file, bytes, sha256: hash.digest('hex'), rows, seconds: (Date.now() - started) / 1000 };
}

export interface RestoreResult {
  rows: Record<string, number>;
  expected: Record<string, number> | null;
  meta: Record<string, unknown> | null;
  seconds: number;
}

/**
 * Восстанавливает данные из копии в базу, где схема уже создана миграциями.
 * База должна быть пустой (или force = true — тогда все таблицы сначала очищаются).
 * Всё делается в одной транзакции: при ошибке база остаётся как была.
 */
export async function restoreDatabase(sql: Sql, file: string, opts: { force?: boolean } = {}): Promise<RestoreResult> {
  const started = Date.now();
  const tables = await listTables(sql);
  const counts = await Promise.all(tables.map(async (t) => (await sql.unsafe(`select count(*)::int as n from public.${q(t.name)}`))[0].n as number));
  const nonEmpty = tables.filter((_, i) => counts[i] > 0).map((t) => t.name);
  if (nonEmpty.length && !opts.force) {
    throw new Error(`База не пустая (${nonEmpty.slice(0, 5).join(', ')}…). Для восстановления поверх добавьте --force: все данные будут заменены копией.`);
  }

  const rows: Record<string, number> = {};
  let expected: Record<string, number> | null = null;
  let meta: Record<string, unknown> | null = null;

  await sql.begin(async (tx) => {
    if (nonEmpty.length) await tx.unsafe(`truncate ${tables.map((t) => `public.${q(t.name)}`).join(', ')} restart identity cascade`);
    // Внешние ключи снимаем на время загрузки (порядок строк внутри таблицы не важен) и создаём заново в конце —
    // Postgres при этом проверяет все связи. Работает с правами владельца таблиц, суперпользователь не нужен.
    const fks = await tx<{ tbl: string; name: string; def: string }[]>`
      select cl.relname as tbl, c.conname as name, pg_get_constraintdef(c.oid) as def
      from pg_constraint c join pg_class cl on cl.oid = c.conrelid
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace`;
    for (const f of fks) await tx.unsafe(`alter table public.${q(f.tbl)} drop constraint ${q(f.name)}`);

    const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
    let writer: import('node:stream').Writable | null = null;
    let current = '';
    try {
    for await (const line of lines) {
      if (writer) {
        if (line === '\\.') {
          writer.end();
          await once(writer, 'finish');
          writer = null;
          continue;
        }
        rows[current]++;
        if (!writer.write(line + '\n')) await once(writer, 'drain');
        continue;
      }
      const copy = /^COPY public\."((?:[^"]|"")+)" \((.*)\) FROM stdin;$/.exec(line);
      if (copy) {
        current = copy[1].replace(/""/g, '"');
        if (!tables.some((t) => t.name === current)) throw new Error(`В копии есть таблица ${current}, которой нет в базе. Обновите приложение (миграции) до версии копии.`);
        rows[current] = 0;
        writer = await tx.unsafe(`copy public.${q(current)} (${copy[2]}) from stdin`).writable();
        continue;
      }
      if (line.startsWith('SELECT pg_catalog.setval(')) {
        await tx.unsafe(line);
        continue;
      }
      if (line.startsWith('-- meta: ')) meta = JSON.parse(line.slice(9));
      if (line.startsWith('-- rows: ')) expected = JSON.parse(line.slice(9));
    }
    } catch (e) {
      // Файл повреждён или оборван посреди таблицы: прерываем COPY, транзакция откатится, база не изменится.
      if (writer) {
        writer.on('error', () => undefined);
        writer.destroy(new Error('файл копии оборван'));
      }
      writer = null;
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(/unexpected end|incorrect header|invalid|Z_/.test(msg) ? `Файл копии повреждён или оборван (${msg}). База не изменена.` : msg);
    }
    if (writer) throw new Error('Файл копии оборван: нет конца данных таблицы ' + current);
    if (!expected) throw new Error('Файл копии неполный: нет итоговой строки с числом записей');
    for (const [t, n] of Object.entries(expected)) {
      if (rows[t] !== n) throw new Error(`Таблица ${t}: в копии ${n} строк, загружено ${rows[t] ?? 0}`);
    }
    for (const f of fks) await tx.unsafe(`alter table public.${q(f.tbl)} add constraint ${q(f.name)} ${f.def}`);
  });
  return { rows, expected, meta, seconds: (Date.now() - started) / 1000 };
}
