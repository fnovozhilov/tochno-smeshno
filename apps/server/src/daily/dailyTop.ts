import { sql } from 'drizzle-orm';
import { GrammyError, InlineKeyboard, type Api } from 'grammy';
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';

/**
 * «🎯 Топ анекдот дня» (релиз 9.1; ТЗ, раздел 4.4г).
 *
 * Расписание на примере рассылки 25.12:
 *   24.12 в 00:05 — выбор кандидата по анекдотам, прочитанным 23.12, и сообщение админам («✅ Ок» / «🔄 Другой»);
 *   25.12 в 04:00 — рассылка подписчикам (без ответа админа уходит выбранный).
 * Даты — по STATS_TIMEZONE (Минск).
 */

type Exec = Pick<Db, 'execute'>;
const rows = async <T extends Record<string, unknown>>(db: Exec, q: ReturnType<typeof sql>) => [...(await db.execute<T>(q))];

export interface Candidate {
  id: string;
  text: string;
  rating: number;
  views: number;
  likes: number;
}

// ───────────── выключатель (Настройки → Админка) ─────────────

export async function isDailyTopEnabled(db: Exec): Promise<boolean> {
  const [r] = await rows<{ value: unknown }>(db, sql`select value from app_settings where key = 'daily_top_enabled'`);
  return r ? r.value !== false : true; // по умолчанию включена
}

export async function setDailyTopEnabled(db: Exec, enabled: boolean, userId: string) {
  await db.execute(sql`
    insert into app_settings (key, value, updated_by) values ('daily_top_enabled', ${JSON.stringify(enabled)}::jsonb, ${userId})
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`);
}

// ───────────── даты ─────────────

/** Сегодняшняя дата и время ЧЧ:ММ по часовому поясу. */
export async function localNow(db: Exec, tz: string): Promise<{ today: string; time: string }> {
  const [r] = await rows<{ today: string; time: string }>(db, sql`
    select (now() at time zone ${tz})::date::text as today, to_char(now() at time zone ${tz}, 'HH24:MI') as time`);
  return r;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const ddmm = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;
export const startParamFor = (sendDate: string) => `t${sendDate.replace(/-/g, '')}`;
export function sendDateFromStartParam(p: string | null | undefined): string | null {
  const m = /^t(\d{4})(\d{2})(\d{2})$/.exec(p ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

// ───────────── выбор анекдота ─────────────

/**
 * Лучший по общему рейтингу анекдот среди проверенных админом или модератором, которые ещё не были «Топом дня»
 * и которые читали (первый показ пользователю) в течение даты readDate. Без ограничений по показам, темам и длине.
 */
export async function pickCandidate(db: Exec, tz: string, readDate: string, exclude: string[] = []): Promise<Candidate | null> {
  const ex = exclude.length ? sql`and c.id not in (${sql.join(exclude.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``;
  const [r] = await rows<{ id: string; text: string; rating: number; views: number; likes: number }>(db, sql`
    select c.id, c.text, coalesce(s.rating, 0.5) as rating, coalesce(s.views, 0) as views, coalesce(s.likes, 0) as likes
    from content_items c
    left join content_stats s on s.content_id = c.id
    where c.review_status = 'checked'
      and exists (
        select 1 from user_content_views v
        where v.content_id = c.id
          and v.first_seen_at >= (${readDate}::date::timestamp at time zone ${tz})
          and v.first_seen_at < ((${readDate}::date + 1)::timestamp at time zone ${tz}))
      and not exists (select 1 from daily_tops d where d.content_id = c.id and d.status <> 'skipped')
      ${ex}
    order by coalesce(s.rating, 0.5) desc, c.source_score desc nulls last, c.id
    limit 1`);
  return r ? { ...r, rating: Number(r.rating), views: Number(r.views), likes: Number(r.likes) } : null;
}

function previewText(sendDate: string, readDate: string, time: string, c: Candidate, note = '') {
  return (
    `🎯 Кандидат в «Топ анекдот дня»\nРассылка ${ddmm(sendDate)} в ${time} · по прочитанным ${ddmm(readDate)}${note}\n\n` +
    `${c.text}\n\n` +
    `Рейтинг ${c.rating.toFixed(2)} · показов ${c.views} · лайков ${c.likes}\n` +
    `Если не ответить, уйдёт этот анекдот.`
  );
}
const previewKeyboard = (sendDate: string) =>
  new InlineKeyboard().text('✅ Ок', `dt:ok:${sendDate}`).text('🔄 Другой', `dt:next:${sendDate}`);

/** Сообщение всем админам. Ошибки (админ не нажимал /start) не мешают остальным. */
export async function notifyAdmins(api: Api, cfg: Config, text: string, keyboard?: InlineKeyboard, log?: (m: string) => void) {
  for (const id of cfg.ADMIN_TELEGRAM_IDS) {
    try {
      await api.sendMessage(Number(id), text, keyboard ? { reply_markup: keyboard } : {});
    } catch (e) {
      log?.(`админу ${id} не отправлено: ${e instanceof Error ? e.message : e}`);
    }
  }
}

/**
 * Выбрать кандидата на дату рассылки sendDate (если ещё не выбран) и прислать админам на проверку.
 * Возвращает строку состояния для журнала.
 */
export async function ensureCandidate(db: Db, api: Api, cfg: Config, sendDate: string, log: (m: string) => void = () => {}, readDateOverride?: string): Promise<string> {
  const readDate = readDateOverride ?? addDays(sendDate, -2);
  const [exists] = await rows<{ status: string }>(db, sql`select status from daily_tops where send_date = ${sendDate}`);
  if (exists) return `кандидат на ${sendDate} уже есть (${exists.status})`;
  const c = await pickCandidate(db, cfg.STATS_TIMEZONE, readDate);
  const inserted = await rows<{ send_date: string }>(db, sql`
    insert into daily_tops (send_date, read_date, content_id, status)
    values (${sendDate}, ${readDate}, ${c?.id ?? null}, ${c ? 'candidate' : 'skipped'})
    on conflict (send_date) do nothing returning send_date`);
  if (!inserted.length) return `кандидат на ${sendDate} выбран параллельно`;
  if (!c) {
    await notifyAdmins(api, cfg, `🎯 «Топ анекдот дня» на ${ddmm(sendDate)}: нечего отправить. За ${ddmm(readDate)} не читали ни одного проверенного анекдота, который ещё не был топом. Рассылки ${ddmm(sendDate)} не будет.`, undefined, log);
    return `на ${sendDate} кандидатов нет — день пропущен`;
  }
  await db.execute(sql`insert into events (type, content_id, payload) values ('daily_top_candidate', ${c.id}, ${JSON.stringify({ sendDate, readDate })}::jsonb)`);
  await notifyAdmins(api, cfg, previewText(sendDate, readDate, cfg.DAILY_TOP_TIME, c), previewKeyboard(sendDate), log);
  return `кандидат на ${sendDate} выбран и отправлен админам`;
}

/** Кнопка «✅ Ок» у админа. */
export async function approveCandidate(db: Exec, sendDate: string, adminUserId: string | null): Promise<'ok' | 'gone'> {
  const r = await rows<{ content_id: string }>(db, sql`
    update daily_tops set status = 'approved', approved_by = ${adminUserId}, approved_at = now()
    where send_date = ${sendDate} and status in ('candidate', 'approved') returning content_id`);
  if (!r.length) return 'gone';
  await db.execute(sql`insert into events (user_id, type, content_id, payload) values (${adminUserId}, 'daily_top_approve', ${r[0].content_id}, ${JSON.stringify({ sendDate })}::jsonb)`);
  return 'ok';
}

/** Кнопка «🔄 Другой»: следующий по рейтингу из тех же кандидатов. Возвращает новый текст превью или причину отказа. */
export async function replaceCandidate(db: Db, cfg: Config, sendDate: string, adminUserId: string | null): Promise<{ text: string; keyboard: InlineKeyboard | null }> {
  return db.transaction(async (tx) => {
    const [row] = await rows<{ content_id: string | null; read_date: string; status: string; rejected: string[] }>(tx, sql`
      select content_id, read_date::text, status, rejected::text[] as rejected from daily_tops where send_date = ${sendDate} for update`);
    if (!row || !['candidate', 'approved'].includes(row.status) || !row.content_id) {
      return { text: `🎯 «Топ анекдот дня» на ${ddmm(sendDate)}: заменить уже нельзя (рассылка идёт или прошла).`, keyboard: null };
    }
    const rejected = [...(row.rejected ?? []), row.content_id];
    const next = await pickCandidate(tx, cfg.STATS_TIMEZONE, row.read_date, rejected);
    if (!next) {
      const cur = await currentCandidate(tx, sendDate);
      return { text: previewText(sendDate, row.read_date, cfg.DAILY_TOP_TIME, cur!, '\n⚠️ Других кандидатов нет — остаётся этот'), keyboard: previewKeyboard(sendDate) };
    }
    await tx.execute(sql`
      update daily_tops set content_id = ${next.id}, status = 'candidate', approved_by = null, approved_at = null,
        rejected = ${`{${rejected.join(',')}}`}::uuid[]
      where send_date = ${sendDate}`);
    await tx.execute(sql`insert into events (user_id, type, content_id, payload) values (${adminUserId}, 'daily_top_replace', ${next.id}, ${JSON.stringify({ sendDate, replaced: row.content_id })}::jsonb)`);
    return { text: previewText(sendDate, row.read_date, cfg.DAILY_TOP_TIME, next), keyboard: previewKeyboard(sendDate) };
  });
}

async function currentCandidate(db: Exec, sendDate: string): Promise<Candidate | null> {
  const [r] = await rows<{ id: string; text: string; rating: number; views: number; likes: number }>(db, sql`
    select c.id, c.text, coalesce(s.rating, 0.5) as rating, coalesce(s.views, 0) as views, coalesce(s.likes, 0) as likes
    from daily_tops d join content_items c on c.id = d.content_id left join content_stats s on s.content_id = c.id
    where d.send_date = ${sendDate}`);
  return r ? { ...r, rating: Number(r.rating), views: Number(r.views), likes: Number(r.likes) } : null;
}

export const previewMessage = (sendDate: string, readDate: string, cfg: Config, c: Candidate) => previewText(sendDate, readDate, cfg.DAILY_TOP_TIME, c);

// ───────────── отправка ─────────────

/** Разбор ошибки Telegram: 429 — подождать, 403/«chat not found» — пользователь недоступен. */
export function classifyTelegramError(e: unknown): { kind: 'retry'; waitSec: number } | { kind: 'blocked'; message: string } | { kind: 'failed'; message: string } {
  if (e instanceof GrammyError) {
    if (e.error_code === 429) return { kind: 'retry', waitSec: Number(e.parameters?.retry_after ?? 5) };
    if (e.error_code === 403 || /chat not found|user is deactivated/i.test(e.description)) return { kind: 'blocked', message: `${e.error_code} ${e.description}` };
    return { kind: 'failed', message: `${e.error_code} ${e.description}` };
  }
  return { kind: 'failed', message: e instanceof Error ? e.message : String(e) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function markCannotMessage(db: Exec, userId: string) {
  await db.execute(sql`update users set can_message = false, can_message_at = now() where id = ${userId} and can_message`);
}

export interface SendResult {
  status: 'sent' | 'skipped' | 'not_due' | 'disabled' | 'busy';
  delivered: number;
  failed: number;
  blocked: number;
  message: string;
}

/**
 * Рассылка анекдота дня за sendDate. Повторный запуск продолжает с места остановки (кому уже отправлено — в daily_top_sends).
 * Одновременно работает только одна рассылка (блокировка в базе).
 */
export async function runSend(db: Db, api: Api, cfg: Config, sendDate: string, log: (m: string) => void = () => {}): Promise<SendResult> {
  const res: SendResult = { status: 'sent', delivered: 0, failed: 0, blocked: 0, message: '' };
  const [lock] = await rows<{ ok: boolean }>(db, sql`select pg_try_advisory_lock(hashtext('daily_top_send')) as ok`);
  if (!lock.ok) return { ...res, status: 'busy', message: 'другая рассылка уже идёт' };
  try {
    const [row] = await rows<{ content_id: string | null; read_date: string; status: string; rejected: string[] }>(db, sql`
      select content_id, read_date::text, status, rejected::text[] as rejected from daily_tops where send_date = ${sendDate}`);
    if (!row) return { ...res, status: 'not_due', message: `на ${sendDate} кандидат не выбирался` };
    if (row.status === 'sent' || row.status === 'skipped') return { ...res, status: 'not_due', message: `на ${sendDate} уже ${row.status}` };

    // Анекдот могли заблокировать за эти сутки — тогда берём следующий подходящий и сообщаем админам.
    let contentId = row.content_id;
    const [ok] = contentId ? await rows<{ ok: boolean }>(db, sql`select review_status = 'checked' as ok from content_items where id = ${contentId}`) : [];
    if (row.status !== 'sending' && !ok?.ok) {
      const next = await pickCandidate(db, cfg.STATS_TIMEZONE, row.read_date, [...(row.rejected ?? []), ...(contentId ? [contentId] : [])]);
      if (!next) {
        await db.execute(sql`update daily_tops set status = 'skipped', finished_at = now() where send_date = ${sendDate}`);
        await notifyAdmins(api, cfg, `🎯 «Топ анекдот дня» на ${ddmm(sendDate)}: выбранный анекдот больше не подходит (заблокирован), замены нет. Рассылки не будет.`, undefined, log);
        return { ...res, status: 'skipped', message: 'кандидат заблокирован, замены нет' };
      }
      await db.execute(sql`update daily_tops set content_id = ${next.id} where send_date = ${sendDate}`);
      await notifyAdmins(api, cfg, `🎯 «Топ анекдот дня» на ${ddmm(sendDate)}: выбранный анекдот больше не подходит (заблокирован). Отправляю замену:\n\n${next.text}`, undefined, log);
      contentId = next.id;
    }
    const [content] = await rows<{ text: string }>(db, sql`select text from content_items where id = ${contentId}`);
    await db.execute(sql`update daily_tops set status = 'sending', started_at = coalesce(started_at, now()) where send_date = ${sendDate}`);

    const link = `https://t.me/${cfg.BOT_USERNAME}/${cfg.MINIAPP_SHORT_NAME}?startapp=${startParamFor(sendDate)}`;
    const text = `🎯 Топ анекдот дня\n\n${content.text}`;
    const keyboard = new InlineKeyboard().url('😂 Ещё смешнее →', link);
    const gap = 1000 / cfg.DAILY_TOP_RATE;

    for (;;) {
      // Подписчики, которым бот может писать и которым ещё не отправляли сегодняшний анекдот.
      const batch = await rows<{ user_id: string; telegram_id: string }>(db, sql`
        select u.id as user_id, i.provider_user_id as telegram_id
        from users u
        join user_settings s on s.user_id = u.id and s.daily_top = 'on'
        join identities i on i.user_id = u.id and i.provider = 'telegram'
        where u.can_message and u.status = 'active'
          and not exists (select 1 from daily_top_sends d where d.send_date = ${sendDate} and d.user_id = u.id)
        order by u.id
        limit 500`);
      if (!batch.length) break;
      for (const r of batch) {
        let status: 'sent' | 'failed' | 'blocked' = 'sent';
        let error: string | null = null;
        for (let attempt = 0; ; attempt++) {
          const t0 = Date.now();
          try {
            await api.sendMessage(Number(r.telegram_id), text, { reply_markup: keyboard, disable_notification: cfg.DAILY_TOP_SILENT, link_preview_options: { is_disabled: true } });
            res.delivered++;
          } catch (e) {
            const c = classifyTelegramError(e);
            if (c.kind === 'retry' && attempt < 5) {
              log(`Telegram просит подождать ${c.waitSec} с (429)`);
              await sleep(c.waitSec * 1000 + 100);
              continue;
            }
            status = c.kind === 'blocked' ? 'blocked' : 'failed';
            error = c.kind === 'retry' ? '429 после 5 попыток' : c.message;
            if (status === 'blocked') {
              res.blocked++;
              await markCannotMessage(db, r.user_id);
            } else res.failed++;
          }
          const spent = Date.now() - t0;
          if (spent < gap) await sleep(gap - spent);
          break;
        }
        await db.execute(sql`
          insert into daily_top_sends (send_date, user_id, status, error) values (${sendDate}, ${r.user_id}, ${status}, ${error})
          on conflict do nothing`);
      }
    }
    await db.execute(sql`update daily_tops set status = 'sent', finished_at = now() where send_date = ${sendDate}`);
    const [t] = await rows<{ sent: number; failed: number; blocked: number }>(db, sql`
      select count(*) filter (where status = 'sent')::int as sent, count(*) filter (where status = 'failed')::int as failed,
             count(*) filter (where status = 'blocked')::int as blocked
      from daily_top_sends where send_date = ${sendDate}`);
    return { ...res, message: `разослано за ${sendDate}: доставлено ${t.sent}, ошибок ${t.failed}, заблокировали бота ${t.blocked}` };
  } finally {
    await db.execute(sql`select pg_advisory_unlock(hashtext('daily_top_send'))`);
  }
}

/**
 * Один запуск по расписанию (сервис daily-top, раз в час):
 *  - после DAILY_TOP_PICK_TIME — выбрать кандидата на завтра (если не выбран);
 *  - после DAILY_TOP_TIME — разослать сегодняшний (если не разослан; продолжить, если прервался).
 */
export async function runScheduled(db: Db, api: Api, cfg: Config, log: (m: string) => void): Promise<string[]> {
  if (!(await isDailyTopEnabled(db))) return ['рассылка выключена в Настройках → Админка'];
  const { today, time } = await localNow(db, cfg.STATS_TIMEZONE);
  const out: string[] = [`сейчас ${today} ${time} (${cfg.STATS_TIMEZONE})`];
  if (time >= cfg.DAILY_TOP_TIME) {
    const r = await runSend(db, api, cfg, today, log);
    out.push(r.message);
  } else out.push(`рассылка за ${today} — после ${cfg.DAILY_TOP_TIME}`);
  if (time >= cfg.DAILY_TOP_PICK_TIME) out.push(await ensureCandidate(db, api, cfg, addDays(today, 1), log));
  return out;
}

// ───────────── приветствие ─────────────

/**
 * Приветствие от бота, чтобы бот появился в списке чатов (один раз). Вызывается, когда бот может писать,
 * а приветствия ещё не было. Если Telegram отвечает 403 — бот писать не может, приветствие повторится позже.
 */
export async function sendWelcome(db: Exec, api: Api, cfg: Config, userId: string, telegramId: string): Promise<boolean> {
  const claimed = await rows<{ id: string }>(db, sql`
    update users set welcome_sent_at = now() where id = ${userId} and welcome_sent_at is null and can_message returning id`);
  if (!claimed.length) return false;
  const kb = cfg.publicUrl ? new InlineKeyboard().webApp('Открыть', `${cfg.publicUrl}/`) : new InlineKeyboard().url('Открыть', `https://t.me/${cfg.BOT_USERNAME}/${cfg.MINIAPP_SHORT_NAME}`);
  try {
    await api.sendMessage(Number(telegramId), WELCOME_TEXT, { reply_markup: kb });
    await db.execute(sql`insert into events (user_id, type) values (${userId}, 'welcome_sent')`);
    return true;
  } catch (e) {
    const c = classifyTelegramError(e);
    await db.execute(sql`update users set welcome_sent_at = null where id = ${userId}`);
    if (c.kind === 'blocked') await markCannotMessage(db, userId);
    return false;
  }
}

export const WELCOME_TEXT = 'Привет! Я — Точно смешно🎯😂\nЛистай анекдоты, которые смешны именно тебе: вправо — смешно, влево — нет.';
