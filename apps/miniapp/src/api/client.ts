import type { FeedResponse, MeResponse, Reaction, FeedPool, FeedMode, SharePrepareResponse, TopicSetting, StatsPeriod, StatsResponse, SavedItem, InvitePrepareResponse, UserSettings, SwipeMode } from '@ts/core';

/** Ответ «нет разрешения писать» при включении «Топа дня». */
export const NO_WRITE_ACCESS = 409;
import { platform } from '../platform';

export class ApiError extends Error {
  constructor(public status: number) {
    super(`API ${status}`);
  }
}

let sessionId: string | null = null;

async function request<T>(path: string, init?: RequestInit & { keepalive?: boolean }): Promise<T> {
  const auth = platform.authHeader();
  if (!auth) throw new ApiError(401);
  const headers: Record<string, string> = { Authorization: auth, 'X-Platform': platform.kind };
  if (sessionId) headers['X-Session-Id'] = sessionId;
  if (init?.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { ...init, headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) } });
  if (!res.ok) throw new ApiError(res.status);
  return res.json() as Promise<T>;
}

/** Событие уходит в фоне; при обрыве — одна повторная попытка через 2 секунды. */
function fireAndForget(path: string, body: unknown) {
  const send = () => request(path, { method: 'POST', body: JSON.stringify(body), keepalive: true });
  send().catch(() => setTimeout(() => send().catch(() => {}), 2000));
}

export const api = {
  async me() {
    const me = await request<MeResponse>('/api/me');
    sessionId = me.sessionId;
    return me;
  },
  feed: (exclude: string[], mode: FeedMode) => request<FeedResponse>(`/api/feed?mode=${mode}&exclude=${encodeURIComponent(exclude.join(','))}`),
  view: (contentId: string, pool: FeedPool, position: number) => fireAndForget('/api/feed/view', { contentId, pool, position }),
  react: (contentId: string, reaction: Reaction, msOnCard: number, pool: FeedPool, mode: FeedMode) =>
    fireAndForget('/api/feed/react', { contentId, reaction, msOnCard, pool, mode }),
  report: (contentId: string, pool: FeedPool, mode: FeedMode) => fireAndForget('/api/feed/report', { contentId, pool, mode }),
  invitePrepare: () => request<InvitePrepareResponse>('/api/invite/prepare', { method: 'POST', body: '{}' }),
  inviteResult: (sent: boolean | null) => fireAndForget('/api/invite/result', { sent }),
  setSwipeMode: (swipeMode: SwipeMode) => request<UserSettings>('/api/settings', { method: 'POST', body: JSON.stringify({ swipeMode }) }),
  setDailyTop: (dailyTop: 'on' | 'off', writeAccess = false) =>
    request<UserSettings>('/api/settings', { method: 'POST', body: JSON.stringify({ dailyTop, writeAccess }) }),
  dailyTopAsked: (likes: number) => fireAndForget('/api/daily-top/ask', { likes }),
  dailyTopAnswer: (answer: 'yes' | 'no', writeAccess = false) =>
    request<UserSettings>('/api/daily-top/answer', { method: 'POST', body: JSON.stringify({ answer, writeAccess }) }),
  dailyTopAdmin: () => request<{ enabled: boolean }>('/api/admin/daily-top'),
  setDailyTopAdmin: (enabled: boolean) => request<{ enabled: boolean }>('/api/admin/daily-top', { method: 'POST', body: JSON.stringify({ enabled }) }),
  saved: () => request<SavedItem[]>('/api/saved'),
  setSaved: (contentId: string, saved: boolean, from: 'feed' | 'saved') =>
    request<{ ok: boolean }>('/api/saved', { method: 'POST', body: JSON.stringify({ contentId, saved, from }) }),
  topics: () => request<TopicSetting[]>('/api/admin/topics'),
  stats: (period: StatsPeriod) => request<StatsResponse>(`/api/admin/stats?period=${period}`),
  setTopic: (label: string, enabled: boolean) => request<{ ok: boolean }>('/api/admin/topics', { method: 'POST', body: JSON.stringify({ label, enabled }) }),
  sharePrepare: (contentId: string) => request<SharePrepareResponse>('/api/share/prepare', { method: 'POST', body: JSON.stringify({ contentId }) }),
  shareResult: (shareId: string, sent: boolean | null) => fireAndForget('/api/share/result', { shareId, sent }),
};
