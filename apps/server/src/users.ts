import { and, eq, sql } from 'drizzle-orm';
import type { Role } from '@ts/core';
import type { Db } from './db/client.js';
import { identities, users } from './db/schema.js';
import type { TelegramUser } from './auth/initData.js';

export interface CurrentUser {
  id: string;
  /** Платформа, с которой пришёл запрос. */
  provider: 'telegram' | 'vk';
  /** ID пользователя на его платформе (строкой). */
  providerUserId: string;
  /** Telegram ID строкой; для VK — пустая строка (бот не используется). */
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

interface ProfileInput {
  provider: 'telegram' | 'vk';
  providerUserId: string;
  displayName: string | null;
  languageCode?: string | null;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  isPremium?: boolean | null;
}

/**
 * Находит или создаёт пользователя по учётной записи платформы.
 * Обновляет имя и дату последнего входа. Общая для Telegram и VK.
 */
async function upsertProfile(
  db: Db,
  p: ProfileInput,
  startParam: string | null,
  adminIds: Set<string>,
  moderatorIds: Set<string>,
  allowsWriteToPm: boolean,
): Promise<CurrentUser> {
  return db.transaction(async (tx) => {
    const found = await tx
      .select({ userId: identities.userId })
      .from(identities)
      .where(and(eq(identities.provider, p.provider), eq(identities.providerUserId, p.providerUserId)))
      .limit(1);

    let userId: string;
    let isNewUser = false;
    if (found[0]) {
      userId = found[0].userId;
      // Профиль обновляем не чаще раза в 5 минут, чтобы не писать в базу на каждый свайп.
      const touched = await tx
        .update(users)
        .set({ lastSeenAt: sql`now()`, displayName: p.displayName, languageCode: p.languageCode ?? null })
        .where(and(eq(users.id, userId), sql`${users.lastSeenAt} < now() - interval '5 minutes'`))
        .returning({ id: users.id });
      if (touched.length) {
        await tx
          .update(identities)
          .set({
            username: p.username ?? null,
            firstName: p.firstName ?? null,
            lastName: p.lastName ?? null,
            isPremium: p.isPremium ?? null,
            updatedAt: sql`now()`,
          })
          .where(and(eq(identities.provider, p.provider), eq(identities.providerUserId, p.providerUserId)));
      }
    } else {
      const [u] = await tx
        .insert(users)
        .values({ displayName: p.displayName, languageCode: p.languageCode ?? null, startParam })
        .returning({ id: users.id });
      userId = u.id;
      isNewUser = true;
      // При одновременном первом входе с двух устройств выигрывает первая запись.
      const inserted = await tx
        .insert(identities)
        .values({
          userId,
          provider: p.provider,
          providerUserId: p.providerUserId,
          username: p.username ?? null,
          firstName: p.firstName ?? null,
          lastName: p.lastName ?? null,
          isPremium: p.isPremium ?? null,
        })
        .onConflictDoNothing()
        .returning({ id: identities.id });
      if (!inserted[0]) throw new Error('Учётная запись создана параллельно, повторите запрос');
    }

    const roles: Role[] = ['client'];
    if (adminIds.has(p.providerUserId)) roles.push('admin');
    else if (moderatorIds.has(p.providerUserId)) roles.push('moderator');
    return {
      id: userId,
      provider: p.provider,
      providerUserId: p.providerUserId,
      telegramId: p.provider === 'telegram' ? p.providerUserId : '',
      displayName: p.displayName,
      roles,
      isNewUser,
      startParam,
      allowsWriteToPm,
    };
  });
}

/** Вход из Telegram Mini App или из бота (/start). */
export async function upsertTelegramUser(
  db: Db,
  tg: TelegramUser,
  startParam: string | null,
  adminIds: Set<string>,
  moderatorIds: Set<string> = new Set(),
): Promise<CurrentUser> {
  return upsertProfile(
    db,
    {
      provider: 'telegram',
      providerUserId: String(tg.id),
      displayName: nameOf(tg),
      languageCode: tg.language_code ?? null,
      username: tg.username ?? null,
      firstName: tg.first_name ?? null,
      lastName: tg.last_name ?? null,
      isPremium: tg.is_premium ?? null,
    },
    startParam,
    adminIds,
    moderatorIds,
    tg.allows_write_to_pm === true,
  );
}

/** Вход из VK Mini App. Имя в параметрах запуска VK не приходит — заполнится позже. */
export async function upsertVkUser(
  db: Db,
  vkUserId: string,
  startParam: string | null,
  adminIds: Set<string>,
  moderatorIds: Set<string> = new Set(),
  displayName: string | null = null,
): Promise<CurrentUser> {
  return upsertProfile(db, { provider: 'vk', providerUserId: vkUserId, displayName }, startParam, adminIds, moderatorIds, false);
}

/** Админ или модератор: может проверять и блокировать анекдоты. */
export const isStaff = (u: { roles: Role[] }) => u.roles.includes('admin') || u.roles.includes('moderator');
export const isAdmin = (u: { roles: Role[] }) => u.roles.includes('admin');
export const staffRole = (u: { roles: Role[] }): 'admin' | 'moderator' | null =>
  u.roles.includes('admin') ? 'admin' : u.roles.includes('moderator') ? 'moderator' : null;