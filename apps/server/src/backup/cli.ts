import { createWriteStream, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import postgres from 'postgres';
import { runMigrations } from '../db/client.js';
import { dumpDatabase, restoreDatabase } from './dump.js';
import { createS3, s3ConfigFromEnv } from './s3.js';

/**
 * Резервные копии базы (ТЗ: ежедневные копии в Railway Bucket).
 *
 *   npm run backup                          — сделать копию, загрузить в бакет, удалить копии старше BACKUP_KEEP_DAYS
 *   npm run backup -- list                  — список копий в бакете
 *   npm run backup -- download <ключ> [файл] — скачать копию
 *   npm run backup -- dump <файл>           — сделать копию в локальный файл (без бакета)
 *   npm run backup -- restore <файл|ключ> [--force] — восстановить в базу RESTORE_DATABASE_URL
 *
 * В Railway сервис «backup» запускает первую команду по расписанию (Cron Schedule) и завершается.
 */

const env = process.env;
const PREFIX = env.BACKUP_PREFIX ?? 'backups/';
const KEEP_DAYS = Number(env.BACKUP_KEEP_DAYS ?? 14);
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} МБ`;
const log = (s: string) => console.log(`[backup] ${s}`);

function sslFor(url: string): 'prefer' | false {
  const host = new URL(url).hostname;
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.railway.internal') ? false : 'prefer';
}
const connect = (url: string) => postgres(url, { max: 1, ssl: sslFor(url), connect_timeout: 30, connection: { jit: 'off' }, onnotice: () => undefined });

function stamp(d = new Date()) {
  return d.toISOString().slice(0, 16).replace('T', '_').replace(':', '-'); // 2026-12-24_00-00
}

async function backup() {
  const url = env.DATABASE_URL;
  if (!url) throw new Error('Не задана переменная DATABASE_URL');
  const s3 = createS3(s3ConfigFromEnv());
  const appEnv = env.APP_ENV ?? 'local';
  const dir = mkdtempSync(path.join(tmpdir(), 'ts-backup-'));
  const file = path.join(dir, 'dump.sql.gz');
  try {
    const sql = connect(url);
    const r = await dumpDatabase(sql, file, { env: appEnv });
    await sql.end();
    const total = Object.values(r.rows).reduce((a, b) => a + b, 0);
    log(`копия готова: ${mb(r.bytes)}, ${total.toLocaleString('ru')} строк, ${r.seconds.toFixed(0)} с (анекдотов: ${r.rows.content_items ?? 0}, пользователей: ${r.rows.users ?? 0})`);
    const key = `${PREFIX}${appEnv}-${stamp()}.sql.gz`;
    await s3.putFile(key, file, r.sha256);
    log(`загружена в бакет: ${key}`);

    const all = await s3.list(PREFIX);
    const cutoff = Date.now() - KEEP_DAYS * 86400_000;
    const old = all.filter((o) => o.lastModified.getTime() < cutoff && o.key !== key);
    for (const o of old) {
      await s3.remove(o.key);
      log(`удалена старая копия: ${o.key}`);
    }
    const left = all.filter((o) => !old.includes(o));
    log(`в бакете ${left.length} копий (храним ${KEEP_DAYS} дней), всего ${mb(left.reduce((a, o) => a + o.size, 0))}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function list() {
  const all = await createS3(s3ConfigFromEnv()).list(PREFIX);
  if (!all.length) return log('копий нет');
  for (const o of all) console.log(`${o.key}\t${mb(o.size)}\t${o.lastModified.toISOString()}`);
}

async function download(key: string, file?: string) {
  const out = file ?? path.basename(key);
  await pipeline(await createS3(s3ConfigFromEnv()).getStream(key), createWriteStream(out));
  log(`скачано: ${out}`);
  return out;
}

async function restore(src: string, force: boolean) {
  const url = env.RESTORE_DATABASE_URL;
  if (!url) throw new Error('Укажите базу для восстановления в переменной RESTORE_DATABASE_URL (отдельно от DATABASE_URL — чтобы случайно не затереть рабочую базу).');
  let file = src;
  let tmp: string | null = null;
  if (!existsSync(src)) {
    tmp = mkdtempSync(path.join(tmpdir(), 'ts-restore-'));
    file = await download(src, path.join(tmp, 'dump.sql.gz'));
  }
  try {
    log('применяю миграции (создаю таблицы)…');
    await runMigrations(url);
    const sql = connect(url);
    const r = await restoreDatabase(sql, file, { force });
    await sql.end();
    const total = Object.values(r.rows).reduce((a, b) => a + b, 0);
    log(`восстановлено: ${total.toLocaleString('ru')} строк за ${r.seconds.toFixed(0)} с, число строк совпало с копией. Копия от ${(r.meta?.created as string) ?? '?'}`);
  } finally {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const [cmd = 'backup', ...args] = process.argv.slice(2);
  const force = args.includes('--force');
  const pos = args.filter((a) => !a.startsWith('--'));
  if (cmd === 'backup') return backup();
  if (cmd === 'list') return list();
  if (cmd === 'download' && pos[0]) return void (await download(pos[0], pos[1]));
  if (cmd === 'dump' && pos[0]) {
    const url = env.DATABASE_URL;
    if (!url) throw new Error('Не задана переменная DATABASE_URL');
    const sql = connect(url);
    const r = await dumpDatabase(sql, pos[0], { env: env.APP_ENV ?? 'local' });
    await sql.end();
    return log(`копия: ${pos[0]}, ${mb(r.bytes)}, ${r.seconds.toFixed(0)} с, строк: ${JSON.stringify(r.rows)}`);
  }
  if (cmd === 'restore' && pos[0]) return restore(pos[0], force);
  throw new Error(`Неизвестная команда «${cmd}». Команды: backup, list, download <ключ>, dump <файл>, restore <файл|ключ> [--force]`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(`[backup] ОШИБКА: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  },
);
