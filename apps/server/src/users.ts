import { and, eq, sql } from 'drizzle-orm';
import type { Role } from '@ts/core';
import type { Db } from './db/client.js';
import { identities, users } from './db/schema.js';
import type { TelegramUser } from './auth/initData.js';

export interface CurrentUser {
  id: string;
  telegramId: string;
  displayName: string | null;
  roles: Role[];
  isNewUser: boolean;
  /** Параметр запуска текущего открытия (startapp). */
  startParam: string | null;
  /** В initData сказано, что пользователь разрешил боту писать ему. */
  allowsWriteToPm: boolean;
}

function nameOf(u: TelegramUser): string | null {
  const n = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
  return n || u.username || null;
}

/**
 * Находит или создаёт пользователя по учётной записи Telegram.
 * Обновляет имя, username и дату последнего входа.
 */
export async function upsertTelegramUser(
  db: Db,
  tg: TelegramUser,
  startParam: string | null,
  adminIds: Set<string>,
  moderatorIds: Set<string> = new Set(),
): Promise<CurrentUser> {
  const providerUserId = String(tg.id);
  const displayName = nameOf(tg);

  return db.transaction(async (tx) => {
    const found = await tx
      .select({ userId: identities.userId })
      .from(identities)
      .where(and(eq(identities.provider, 'telegram'), eq(identities.providerUserId, providerUserId)))
      .limit(1);

    let userId: string;
    let isNewUser = false;
    if (found[0]) {
      userId = found[0].userId;
      // Профиль обновляем не чаще раза в 5 минут, чтобы не писать в базу на каждый свайп.
      const touched = await tx
        .update(users)
        .set({ lastSeenAt: sql`now()`, displayName, languageCode: tg.language_code ?? null })
        .where(and(eq(users.id, userId), sql`${users.lastSeenAt} < now() - interval '5 minutes'`))
        .returning({ id: users.id });
      if (touched.length) {
        await tx
          .update(identities)
          .set({
            username: tg.username ?? null,
            firstName: tg.first_name ?? null,
            lastName: tg.last_name ?? null,
            isPremium: tg.is_premium ?? null,
            updatedAt: sql`now()`,
          })
          .where(and(eq(identities.provider, 'telegram'), eq(identities.providerUserId, providerUserId)));
      }
    } else {
      const [u] = await tx
        .insert(users)
        .values({ displayName, languageCode: tg.language_code ?? null, startParam })
        .returning({ id: users.id });
      userId = u.id;
      isNewUser = true;
      // При одновременном первом входе с двух устройств выигрывает первая запись.
      const inserted = await tx
        .insert(identities)
        .values({
          userId,
          provider: 'telegram',
          providerUserId,
          username: tg.username ?? null,
          firstName: tg.first_name ?? null,
          lastName: tg.last_name ?? null,
          isPremium: tg.is_premium ?? null,
        })
        .onConflictDoNothing()
        .returning({ id: identities.id });
      if (!inserted[0]) throw new Error('Учётная запись создана параллельно, повторите запрос');
    }

    const roles: Role[] = ['client'];
    if (adminIds.has(providerUserId)) roles.push('admin');
    else if (moderatorIds.has(providerUserId)) roles.push('moderator');
    return { id: userId, telegramId: providerUserId, displayName, roles, isNewUser, startParam, allowsWriteToPm: tg.allows_write_to_pm === true };
  });
}

/** Админ или модератор: может проверять и блокировать анекдоты. */
export const isStaff = (u: { roles: Role[] }) => u.roles.includes('admin') || u.roles.includes('moderator');
export const isAdmin = (u: { roles: Role[] }) => u.roles.includes('admin');
export const staffRole = (u: { roles: Role[] }): 'admin' | 'moderator' | null =>
  u.roles.includes('admin') ? 'admin' : u.roles.includes('moderator') ? 'moderator' : null;
