import { sql } from 'drizzle-orm';
import type { StatsPeriod, StatsResponse } from '@ts/core';
import type { Db } from '../db/client.js';
import type { Config } from '../config.js';
import { isDailyTopEnabled } from '../daily/dailyTop.js';

const DAYS: Record<StatsPeriod, number> = { today: 1, '7d': 7, '30d': 30 };
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const n = (v: unknown) => Number(v ?? 0);

/**
 * Метрики экрана статистики. Формулы — приложение к ТЗ, лист «Метрики».
 * Границы дней — по STATS_TIMEZONE. Активный пользователь — любое событие в журнале за день.
 */
export async function computeStats(db: Db, cfg: Config, period: StatsPeriod): Promise<StatsResponse> {
  const tz = cfg.STATS_TIMEZONE;
  const days = DAYS[period];
  // Начало периода: полночь (days-1) дней назад по местному времени.
  const [{ start, today }] = [
    ...(await db.execute<{ start: string; today: string }>(sql`
      select ((date_trunc('day', now() at time zone ${tz}) - make_interval(days => ${days - 1}::int)) at time zone ${tz})::text as start,
             (now() at time zone ${tz})::date::text as today`)),
  ];
  const startTs = sql`${start}::timestamptz`;
  const localDay = (col: ReturnType<typeof sql>) => sql`(${col} at time zone ${tz})::date`;

  const q = async <T extends Record<string, unknown>>(query: ReturnType<typeof sql>) => [...(await db.execute<T>(query))];

  const [users, act, eng, ret1, ret7, mod, recheck, base, topics, top, dt, dtRecent, dtEnabled] = await Promise.all([
    q<{ total: number; new: number; via: number }>(sql`
      select count(*) as total,
             count(*) filter (where first_seen_at >= ${startTs}) as new,
             count(*) filter (where first_seen_at >= ${startTs} and invited_by_user_id is not null) as via
      from users`),
    q<{ dau_sum: number; wau: number; active: number }>(sql`
      with daily as (
        select ${localDay(sql`created_at`)} as d, count(distinct user_id) as u
        from events where created_at >= ${startTs} and user_id is not null group by 1)
      select coalesce((select sum(u) from daily), 0) as dau_sum,
             (select count(distinct user_id) from events where created_at >= now() - interval '7 days') as wau,
             (select count(distinct user_id) from events where created_at >= ${startTs}) as active`),
    q<{ views: number; likes: number; dislikes: number; shares: number; saves: number; referrals: number; invites: number; reports: number; reports_after: number }>(sql`
      select count(*) filter (where type = 'card_view') as views,
             count(*) filter (where type = 'swipe_like') as likes,
             count(*) filter (where type = 'swipe_dislike') as dislikes,
             count(*) filter (where type = 'share_sent') as shares,
             count(*) filter (where type = 'save_add') as saves,
             count(*) filter (where type = 'referral_open') as referrals,
             count(*) filter (where type = 'invite_sent') as invites,
             count(*) filter (where type = 'report') as reports,
             count(*) filter (where type = 'report' and (payload->>'afterReview')::boolean) as reports_after
      from events where created_at >= ${startTs}`),
    retention(1),
    retention(7),
    q<{ queue: number; checked: number; blocked: number; total: number }>(sql`
      select (select count(distinct r.content_id) from reports r join content_items c on c.id = r.content_id where c.review_status = 'unchecked') as queue,
             count(*) filter (where review_status = 'checked') as checked,
             count(*) filter (where review_status = 'blocked') as blocked,
             count(*) as total
      from content_items`),
    q<{ label: string; returned: number; blocked: number }>(sql`
      select l.label,
             count(*) filter (where e.type = 'admin_review') as returned,
             count(*) filter (where e.type = 'admin_block') as blocked
      from events e join content_labels l on l.content_id = e.content_id and l.flagged
      where e.created_at >= ${startTs} and e.type in ('admin_review', 'admin_block') and e.payload->>'mode' = 'recheck'
      group by l.label order by 2 + 3 desc`),
    q<{ total: number; long: number; blocked: number; pending: number; hidden_topics: number; available: number }>(sql`
      with c as (
        select c.id, c.length_chars > ${cfg.MAX_TEXT_LENGTH} as long, c.review_status, c.moderation_version is null as pending,
          (c.review_status <> 'checked' and exists (
            select 1 from content_labels l join topic_settings t on t.label = l.label
            where l.content_id = c.id and l.flagged and not t.enabled)) as off
        from content_items c)
      select count(*) as total,
             count(*) filter (where long) as long,
             count(*) filter (where review_status = 'blocked') as blocked,
             count(*) filter (where pending and not long and review_status <> 'blocked') as pending,
             count(*) filter (where off and not long and review_status <> 'blocked' and not pending) as hidden_topics,
             count(*) filter (where not long and review_status <> 'blocked' and not pending and not off) as available
      from c`),
    q<{ label: string; enabled: boolean; items: number; views: number; likes: number; dislikes: number; shares: number; saves: number; reports: number; blocked: number }>(sql`
      select t.label, t.enabled, count(distinct l.content_id) as items,
             coalesce(sum(s.views), 0) as views, coalesce(sum(s.likes), 0) as likes, coalesce(sum(s.dislikes), 0) as dislikes,
             coalesce(sum(s.shares), 0) as shares, coalesce(sum(s.saves), 0) as saves, coalesce(sum(s.reports), 0) as reports,
             count(*) filter (where c.review_status = 'blocked') as blocked
      from topic_settings t
      left join (select distinct content_id, label from content_labels where flagged) l on l.label = t.label
      left join content_stats s on s.content_id = l.content_id
      left join content_items c on c.id = l.content_id
      group by t.label, t.enabled
      union all
      select '_none', true, count(*), coalesce(sum(s.views), 0), coalesce(sum(s.likes), 0), coalesce(sum(s.dislikes), 0),
             coalesce(sum(s.shares), 0), coalesce(sum(s.saves), 0), coalesce(sum(s.reports), 0), count(*) filter (where c.review_status = 'blocked')
      from content_items c join content_stats s on s.content_id = c.id
      where c.moderation_version is not null and not exists (select 1 from content_labels l where l.content_id = c.id and l.flagged)`),
    q<{ short_id: string; text: string; rating: number; views: number; likes: number; shares: number; saves: number }>(sql`
      select c.short_id, c.text, s.rating, s.views, s.likes, s.shares, s.saves
      from content_stats s join content_items c on c.id = s.content_id
      where s.views >= ${cfg.NEW_CONTENT_MAX_VIEWS} and c.review_status <> 'blocked'
      order by s.rating desc limit 10`),
    q<{ subscribers: number; reachable: number; delivered: number; failed: number; opens: number; unsubs: number; asked: number; yes: number }>(sql`
      select
        (select count(*) from user_settings where daily_top = 'on') as subscribers,
        (select count(*) from user_settings s join users u on u.id = s.user_id where s.daily_top = 'on' and u.can_message and u.status = 'active') as reachable,
        (select count(*) from daily_top_sends where sent_at >= ${startTs} and status = 'sent') as delivered,
        (select count(*) from daily_top_sends where sent_at >= ${startTs} and status <> 'sent') as failed,
        (select count(*) from events where type = 'daily_top_open' and created_at >= ${startTs}) as opens,
        (select count(*) from events where type = 'daily_top_unsubscribe' and created_at >= ${startTs}) as unsubs,
        (select count(*) from events where type = 'daily_top_ask' and created_at >= ${startTs}) as asked,
        (select count(*) from events where type = 'daily_top_answer' and payload->>'answer' = 'yes' and created_at >= ${startTs}) as yes`),
    q<{ date: string; status: string; text: string | null; delivered: number; opens: number }>(sql`
      select d.send_date::text as date, d.status::text as status, c.text,
             (select count(*) from daily_top_sends x where x.send_date = d.send_date and x.status = 'sent') as delivered,
             (select count(*) from events e where e.type = 'daily_top_open' and e.payload->>'sendDate' = d.send_date::text) as opens
      from daily_tops d left join content_items c on c.id = d.content_id
      order by d.send_date desc limit 7`),
    isDailyTopEnabled(db),
  ]);

  /**
   * Удержание DN: среди новых пользователей дня X — доля тех, кто был активен в день X+N.
   * Берутся дни X из периода, для которых X+N уже наступил (для «сегодня» — ровно N дней назад).
   */
  async function retention(nDays: number) {
    return q<{ cohort: number; returned: number }>(sql`
      with cohort as (
        select id, ${localDay(sql`first_seen_at`)} as d0 from users
        where ${localDay(sql`first_seen_at`)} between least((${start}::timestamptz at time zone ${tz})::date, ${today}::date - ${nDays}::int) and ${today}::date - ${nDays}::int)
      select count(*) as cohort,
             count(*) filter (where exists (
               select 1 from events e where e.user_id = cohort.id and ${localDay(sql`e.created_at`)} = cohort.d0 + ${nDays}::int)) as returned
      from cohort`);
  }

  const u = users[0];
  const a = act[0];
  const e = eng[0];
  const m = mod[0];
  const b = base[0];
  const userDays = n(a.dau_sum);
  return {
    period,
    from: start,
    timezone: tz,
    users: { total: n(u.total), new: n(u.new), newViaLink: n(u.via) },
    activity: {
      dau: period === 'today' ? userDays : ratio(userDays, days),
      wau: n(a.wau),
      activeInPeriod: n(a.active),
      d1: { rate: ratio(n(ret1[0].returned), n(ret1[0].cohort)), cohort: n(ret1[0].cohort) },
      d7: { rate: ratio(n(ret7[0].returned), n(ret7[0].cohort)), cohort: n(ret7[0].cohort) },
    },
    engagement: {
      views: n(e.views),
      likes: n(e.likes),
      dislikes: n(e.dislikes),
      shares: n(e.shares),
      saves: n(e.saves),
      saveRate: ratio(n(e.saves), n(e.views)),
      viewsPerUserDay: ratio(n(e.views), userDays),
      likeRate: ratio(n(e.likes), n(e.likes) + n(e.dislikes)),
      sharesPerUser: ratio(n(e.shares), n(a.active)),
      shareRate: ratio(n(e.shares), n(e.views)),
    },
    virality: { referralOpens: n(e.referrals), invitesSent: n(e.invites), kFactor: ratio(n(u.via), n(a.active)) },
    moderation: {
      reports: n(e.reports),
      reportsAfterReview: n(e.reports_after),
      queueNow: n(m.queue),
      reviewedShare: ratio(n(m.checked) + n(m.blocked), n(m.total)),
      blocked: n(m.blocked),
      recheck: recheck.map((r) => ({ label: r.label, returned: n(r.returned), blocked: n(r.blocked) })),
    },
    base: {
      total: n(b.total),
      available: n(b.available),
      long: n(b.long),
      hiddenTopics: n(b.hidden_topics),
      blocked: n(b.blocked),
      pendingModeration: n(b.pending),
    },
    topics: topics.map((t) => ({
      label: t.label,
      enabled: Boolean(t.enabled),
      items: n(t.items),
      views: n(t.views),
      likeRate: ratio(n(t.likes), n(t.likes) + n(t.dislikes)),
      shares: n(t.shares),
      sharesPer100Views: n(t.views) ? (100 * n(t.shares)) / n(t.views) : null,
      savesPer100Views: n(t.views) ? (100 * n(t.saves)) / n(t.views) : null,
      reports: n(t.reports),
      blocked: n(t.blocked),
    })),
    top: top.map((r) => ({ shortId: r.short_id, text: r.text, rating: Number(r.rating), views: n(r.views), likes: n(r.likes), shares: n(r.shares), saves: n(r.saves) })),
    dailyTop: {
      enabled: dtEnabled,
      subscribers: n(dt[0].subscribers),
      reachable: n(dt[0].reachable),
      delivered: n(dt[0].delivered),
      failed: n(dt[0].failed),
      opens: n(dt[0].opens),
      openRate: ratio(n(dt[0].opens), n(dt[0].delivered)),
      unsubscribes: n(dt[0].unsubs),
      asked: n(dt[0].asked),
      answeredYes: n(dt[0].yes),
      recent: dtRecent.map((r) => ({ date: r.date, status: r.status, text: r.text, delivered: n(r.delivered), opens: n(r.opens) })),
    },
  };
}
