import { sql } from 'drizzle-orm';
import {
  pgTable, pgEnum, uuid, text, timestamp, boolean, primaryKey, uniqueIndex, index,
  integer, bigserial, jsonb, real, date, doublePrecision, smallint,
} from 'drizzle-orm/pg-core';

// Схема базы данных. Описание полей — приложение к ТЗ, лист «Модель данных».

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
  /** Может ли бот писать пользователю: да после /start или разрешения в Mini App, нет после ответа Telegram 403 (релиз 9.1). */
  canMessage: boolean('can_message').notNull().default(false),
  canMessageAt: timestamp('can_message_at', { withTimezone: true }),
  /** Когда бот прислал приветствие (один раз), чтобы бот появился в списке чатов. */
  welcomeSentAt: timestamp('welcome_sent_at', { withTimezone: true }),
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
export const dailyTopState = pgEnum('daily_top_state', ['not_asked', 'on', 'off']);

export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  swipeMode: swipeMode('swipe_mode').notNull().default('swipe'),
  /** Подписка на «Топ анекдот дня»: on — только после «Да» или включения в Настройках. */
  dailyTop: dailyTopState('daily_top').notNull().default('not_asked'),
  dailyTopAskedAt: timestamp('daily_top_asked_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ───────────────────────── Этап 2: контент, статистика, журнал ─────────────────────────

export const sourceKind = pgEnum('source_kind', ['import_db', 'user_content']);
export const contentType = pgEnum('content_type', ['joke', 'meme', 'reel']);
export const moderationStatus = pgEnum('moderation_status', ['pending', 'done', 'error']);
export const reviewStatus = pgEnum('review_status', ['unchecked', 'checked', 'blocked']);
export const viewReaction = pgEnum('view_reaction', ['none', 'like', 'dislike', 'report']);
export const shareStatus = pgEnum('share_status', ['prepared', 'sent', 'cancelled', 'error']);
export const feedItemKind = pgEnum('feed_item_kind', ['ad', 'system', 'admin']);

/** Источник контента: импортированная база или пользовательский контент. */
export const sources = pgTable('sources', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  kind: sourceKind('kind').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  url: text('url'),
  license: text('license'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Отчёт по каждому запуску импорта. */
export const importRuns = pgTable('import_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  sourceId: uuid('source_id').notNull().references(() => sources.id),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  status: text('status').notNull().default('running'),
  total: integer('total').notNull().default(0),
  imported: integer('imported').notNull().default(0),
  alreadyImported: integer('already_imported').notNull().default(0),
  duplicates: integer('duplicates').notNull().default(0),
  empty: integer('empty').notNull().default(0),
  errors: integer('errors').notNull().default(0),
  notes: jsonb('notes'),
});

/** Элемент контента: анекдот, позже мем или рилс. */
export const contentItems = pgTable(
  'content_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    shortId: text('short_id').notNull().unique(),
    type: contentType('type').notNull().default('joke'),
    sourceId: uuid('source_id').notNull().references(() => sources.id),
    externalId: text('external_id').notNull(),
    authorUserId: uuid('author_user_id').references(() => users.id),
    text: text('text'),
    mediaKey: text('media_key'),
    textHash: text('text_hash').notNull(),
    lengthChars: integer('length_chars').notNull(),
    sourceScore: doublePrecision('source_score'),
    sourceDate: date('source_date'),
    moderationStatus: moderationStatus('moderation_status').notNull().default('pending'),
    /** Каким набором провайдеров и версий размечен (например, keywords@1,profanity@1). */
    moderationVersion: text('moderation_version'),
    reviewStatus: reviewStatus('review_status').notNull().default('unchecked'),
    reviewedBy: uuid('reviewed_by').references(() => users.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('content_source_external').on(t.sourceId, t.externalId),
    uniqueIndex('content_text_hash').on(t.textHash),
    // Новинки выбираются в порядке оценки из исходной базы — индекс в том же порядке.
    index('content_source_score_desc').on(t.sourceScore.desc().nullsLast(), t.id),
    index('content_status').on(t.moderationStatus, t.reviewStatus),
    index('content_moderation_version').on(t.moderationVersion),
  ],
);

/** Метки тем от провайдеров модерации. */
export const contentLabels = pgTable(
  'content_labels',
  {
    contentId: uuid('content_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    provider: text('provider').notNull(),
    flagged: boolean('flagged').notNull(),
    score: real('score'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.contentId, t.label, t.provider] }), index('labels_label').on(t.label)],
);

/** Сырые ответы провайдеров модерации. */
export const moderationResults = pgTable('moderation_results', {
  id: uuid('id').primaryKey().defaultRandom(),
  contentId: uuid('content_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  raw: jsonb('raw'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Переключатели тем в админке (на запуске все включены). */
export const topicSettings = pgTable('topic_settings', {
  label: text('label').primaryKey(),
  enabled: boolean('enabled').notNull().default(true),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Счётчики и рейтинг анекдота. */
export const contentStats = pgTable(
  'content_stats',
  {
    contentId: uuid('content_id').primaryKey().references(() => contentItems.id, { onDelete: 'cascade' }),
    views: integer('views').notNull().default(0),
    likes: integer('likes').notNull().default(0),
    dislikes: integer('dislikes').notNull().default(0),
    shares: integer('shares').notNull().default(0),
    /** Сколько пользователей сейчас держат анекдот в сохранённых. */
    saves: integer('saves').notNull().default(0),
    reports: integer('reports').notNull().default(0),
    rating: doublePrecision('rating').notNull().default(0.5),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('stats_rating').on(t.rating), index('stats_views').on(t.views)],
);

/** Что пользователь уже видел: запрет повторов и итоговая реакция. */
export const userContentViews = pgTable(
  'user_content_views',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    contentId: uuid('content_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    reaction: viewReaction('reaction').notNull().default('none'),
    shared: boolean('shared').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.userId, t.contentId] }), index('ucv_first_seen').on(t.firstSeenAt)],
);

/** Жалобы («Запрещенка!» клиента). */
export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contentId: uuid('content_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    afterReview: boolean('after_review').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('reports_content').on(t.contentId)],
);

/** Картинка анекдота для «Поделиться». */
export const shareCards = pgTable(
  'share_cards',
  {
    contentId: uuid('content_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
    designVersion: smallint('design_version').notNull(),
    bucketKey: text('bucket_key').notNull(),
    telegramFileId: text('telegram_file_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.contentId, t.designVersion] })],
);

/** Попытки поделиться. */
export const shares = pgTable('shares', {
  id: uuid('id').primaryKey().defaultRandom(),
  contentId: uuid('content_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  preparedMessageId: text('prepared_message_id'),
  status: shareStatus('status').notNull().default('prepared'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Переходы по ссылке «Поделиться». */
export const referrals = pgTable('referrals', {
  id: uuid('id').primaryKey().defaultRandom(),
  invitedUserId: uuid('invited_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  inviterUserId: uuid('inviter_user_id').references(() => users.id, { onDelete: 'set null' }),
  contentId: uuid('content_id').references(() => contentItems.id, { onDelete: 'set null' }),
  startParam: text('start_param').notNull(),
  isNewUser: boolean('is_new_user').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Сессии для DAU и удержания. */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    lastEventAt: timestamp('last_event_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_started').on(t.userId, t.startedAt)],
);

/** Журнал событий (ТЗ, лист «События»). Хранится без срока удаления. */
export const events = pgTable(
  'events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    sessionId: uuid('session_id'),
    type: text('type').notNull(),
    contentId: uuid('content_id'),
    feedItemKind: text('feed_item_kind'),
    payload: jsonb('payload'),
    platform: text('platform'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('events_type_time').on(t.type, t.createdAt), index('events_user_time').on(t.userId, t.createdAt)],
);

/** Не-контентные элементы ленты (реклама, служебные сообщения). В MVP — заготовка. */
export const feedItems = pgTable('feed_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: feedItemKind('kind').notNull(),
  payload: jsonb('payload').notNull(),
  targeting: jsonb('targeting'),
  activeFrom: timestamp('active_from', { withTimezone: true }),
  activeTo: timestamp('active_to', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Сохранённые анекдоты. При блокировке анекдота строки удаляются. */
export const favorites = pgTable(
  'favorites',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    contentId: uuid('content_id').notNull().references(() => contentItems.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.contentId] }), index('favorites_user_time').on(t.userId, t.createdAt)],
);

// ───────────────────────── Релиз 9.1: «Топ анекдот дня» ─────────────────────────

export const dailyTopStatus = pgEnum('daily_top_status', ['candidate', 'approved', 'sending', 'sent', 'skipped']);
export const dailyTopSendStatus = pgEnum('daily_top_send_status', ['sent', 'failed', 'blocked']);

/** Анекдот дня на каждую дату рассылки. Анекдот, который уже был топом, не повторяется. */
export const dailyTops = pgTable(
  'daily_tops',
  {
    sendDate: date('send_date').primaryKey(),
    /** Дата, за которую брались прочитанные анекдоты (sendDate − 2 дня). */
    readDate: date('read_date').notNull(),
    contentId: uuid('content_id').references(() => contentItems.id),
    status: dailyTopStatus('status').notNull().default('candidate'),
    /** Кандидаты, которые админ заменил кнопкой «Другой» (для этой даты). */
    rejected: uuid('rejected').array().notNull().default(sql`'{}'::uuid[]`),
    chosenAt: timestamp('chosen_at', { withTimezone: true }).notNull().defaultNow(),
    approvedBy: uuid('approved_by').references(() => users.id),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [index('daily_tops_content').on(t.contentId)],
);

/** Кому отправлен анекдот дня: продолжение после перезапуска и статистика доставки. */
export const dailyTopSends = pgTable(
  'daily_top_sends',
  {
    sendDate: date('send_date').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    status: dailyTopSendStatus('status').notNull(),
    error: text('error'),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.sendDate, t.userId] }), index('daily_top_sends_time').on(t.sentAt)],
);

/** Общие настройки приложения (ключ → значение). daily_top_enabled — выключатель рассылки. */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
