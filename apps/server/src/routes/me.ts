import type { FastifyInstance } from 'fastify';
import type { MeResponse } from '@ts/core';
import type { Config } from '../config.js';

export async function meRoutes(app: FastifyInstance, opts: { config: Config }) {
  app.get('/api/me', async (req): Promise<MeResponse> => {
    const u = req.currentUser;
    return { userId: u.id, displayName: u.displayName, roles: u.roles, isNewUser: u.isNewUser, env: opts.config.APP_ENV };
  });
}
