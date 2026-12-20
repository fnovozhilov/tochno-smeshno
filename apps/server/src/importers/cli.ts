/**
 * Запуск импорта:
 *   npm run import -- <код-базы> <путь-к-файлу> [--limit N]
 * Пример:
 *   npm run import -- igorktech-anekdots C:\Users\me\Downloads\anekdots.json --limit 20000
 * Нужна переменная DATABASE_URL (в файле .env в корне проекта).
 */
import { createDb, runMigrations } from '../db/client.js';
import { importers } from './registry.js';
import { runImport } from './import.js';

async function main() {
  const args = process.argv.slice(2);
  let limit: number | undefined;
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--limit') limit = Number(args[++i]);
    else positional.push(args[i]);
  }
  if (limit !== undefined && !(limit > 0)) throw new Error('--limit должен быть положительным числом');
  const [code, file] = positional;
  const importer = importers[code ?? ''];
  if (!importer || !file) {
    console.error(`Использование: npm run import -- <код> <файл> [--limit N]\nКоды: ${Object.keys(importers).join(', ')}`);
    process.exit(2);
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Не задан DATABASE_URL (файл .env в корне проекта)');

  const { existsSync } = await import('node:fs');
  if (!existsSync(file)) throw new Error(`Файл не найден: ${file}`);
  const { withRetry } = await import('./import.js');
  await withRetry('миграции', () => runMigrations(url));
  const { db, sql } = createDb(url, 2);
  const started = Date.now();
  console.log(`Импорт ${importer.source.name} из ${file}${limit ? `, не больше ${limit}` : ''}. Чтение файла займёт 1–2 минуты…`);
  const rep = await runImport(db, importer, file, {
    limit,
    onProgress: (n) => {
      if (n % 20000 === 0) console.log(`  обработано ${n.toLocaleString('ru')}`);
    },
  });
  console.log('\nГотово за', Math.round((Date.now() - started) / 1000), 'с');
  console.table({
    'Записей в файле (обработано)': rep.total,
    'Загружено новых': rep.imported,
    'Уже были загружены раньше': rep.alreadyImported,
    'Дубли по тексту': rep.duplicates,
    'Пустые': rep.empty,
    'Ошибки записи': rep.errors,
  });
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
