import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as schema from './schema.js';

export type Db = ReturnType<typeof createDb>['db'];

export function createDb(url: string) {
  const sql = postgres(url, { max: 10 });
  const db = drizzle(sql, { schema });
  return { sql, db };
}

/** Применяет миграции из папки apps/server/drizzle при каждом запуске. */
export async function runMigrations(url: string) {
  const sql = postgres(url, { max: 1 });
  const here = path.dirname(fileURLToPath(import.meta.url));
  // Из dist/index.js и из src/db/client.ts папка миграций находится по-разному.
  const candidates = [path.resolve(here, '../drizzle'), path.resolve(here, '../../drizzle')];
  const fs = await import('node:fs');
  const folder = candidates.find((p) => fs.existsSync(path.join(p, 'meta/_journal.json')));
  if (!folder) throw new Error('Не найдена папка миграций drizzle');
  await migrate(drizzle(sql), { migrationsFolder: folder });
  await sql.end();
}
