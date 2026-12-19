import { pgTable, pgEnum, uuid, text, timestamp, boolean, primaryKey, uniqueIndex, index } from 'drizzle-orm/pg-core';

// Этап 1: пользователи и учётные записи. Остальные таблицы ТЗ добавляются на следующих этапах.

export const userStatus = pgEnum('user_status', ['active', 'banned']);
export const identityProvider = pgEnum('identity_provider', ['telegram', 'phone', 'email', 'vk', 'apple', 'google']);
export const roleEnum = pgEnum('role', ['client', 'moderator', 'admin']);
export const swipeMode = pgEnum('swipe_mode', ['swipe', 'buttons']);

/** Пользователь с собственным внутренним ID (не Telegram ID). */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  status: userStatus('status').notNull().default('active'),
  displayName: text('display_name'),
  languageCode: text('language_code'),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  startParam: text('start_param'),
  // Заполняются на этапе 5 («Поделиться»); ссылки на content_items появятся вместе с таблицей.
  invitedByUserId: uuid('invited_by_user_id'),
  invitedWithContentId: uuid('invited_with_content_id'),
});

/** Учётные записи на платформах; к одному пользователю можно привязать несколько. */
export const identities = pgTable(
  'identities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    provider: identityProvider('provider').notNull(),
    providerUserId: text('provider_user_id').notNull(),
    username: text('username'),
    firstName: text('first_name'),
    lastName: text('last_name'),
    isPremium: boolean('is_premium'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('identities_provider_uid').on(t.provider, t.providerUserId), index('identities_user').on(t.userId)],
);

/** Роли. В MVP права админа берутся из ADMIN_TELEGRAM_IDS; таблица — заготовка. */
export const userRoles = pgTable(
  'user_roles',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull(),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

/** Настройки пользователя. В MVP экрана настроек нет; таблица — заготовка. */
export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  swipeMode: swipeMode('swipe_mode').notNull().default('swipe'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
