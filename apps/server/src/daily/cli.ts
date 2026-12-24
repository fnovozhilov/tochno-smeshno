import { Api } from 'grammy';
import { loadConfig } from '../config.js';
import { createDb, runMigrations } from '../db/client.js';
import { addDays, ensureCandidate, localNow, runScheduled, runSend } from './dailyTop.js';

/**
 * «Топ анекдот дня» — запуск по расписанию (сервис daily-top в Railway, Cron Schedule «5 * * * *» — раз в час).
 * Каждый запуск сам решает, что пора делать: выбрать кандидата на завтра (после 00:05) и/или разослать сегодняшний (после 04:00).
 *
 *   npm run daily-top            — обычный запуск
 *   npm run daily-top -- pick    — выбрать кандидата на завтра сейчас (для проверки)
 *   npm run daily-top -- send    — разослать сегодняшний сейчас (для проверки)
 *   npm run daily-top -- test    — ТОЛЬКО ДЛЯ STAGING: выбрать анекдот по прочитанным СЕГОДНЯ и сразу разослать
 */
const log = (s: string) => console.log(`[daily-top] ${s}`);

async function main() {
  const cfg = loadConfig();
  await runMigrations(cfg.DATABASE_URL);
  const { db, sql } = createDb(cfg.DATABASE_URL);
  const api = new Api(cfg.BOT_TOKEN, cfg.TELEGRAM_API_ROOT ? { apiRoot: cfg.TELEGRAM_API_ROOT } : undefined);
  try {
    const cmd = process.argv[2] ?? 'run';
    const { today } = await localNow(db, cfg.STATS_TIMEZONE);
    if (cmd === 'pick') log(await ensureCandidate(db, api, cfg, addDays(today, 1), log));
    else if (cmd === 'send') log((await runSend(db, api, cfg, today, log)).message);
    else if (cmd === 'test') {
      if (cfg.APP_ENV === 'production') throw new Error('Команда test — только для staging');
      log(await ensureCandidate(db, api, cfg, today, log, today));
      log((await runSend(db, api, cfg, today, log)).message);
    }
    else for (const line of await runScheduled(db, api, cfg, log)) log(line);
  } finally {
    await sql.end();
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(`[daily-top] ОШИБКА: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  },
);
