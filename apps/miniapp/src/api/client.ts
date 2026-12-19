import type { MeResponse } from '@ts/core';
import { platform } from '../platform';

export class ApiError extends Error {
  constructor(public status: number) {
    super(`API ${status}`);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const auth = platform.authHeader();
  if (!auth) throw new ApiError(401);
  const res = await fetch(path, { ...init, headers: { ...(init?.headers ?? {}), Authorization: auth } });
  if (!res.ok) throw new ApiError(res.status);
  return res.json() as Promise<T>;
}

export const api = {
  me: () => request<MeResponse>('/api/me'),
};
