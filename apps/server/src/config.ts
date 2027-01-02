import { z } from 'zod';

/** Все настройки берутся из переменных окружения (в Railway — вкладка Variables). */
const schema = z.object({
  APP_ENV: z.enum(['local', 'staging', 'production']).default('local'),
  /** Платформа этого сервера: telegram — Mini App + бот, vk — Mini App ВКонтакте. */
  PLATFORM: z.enum(['telegram', 'vk']).default('telegram'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL не задан'),
  BOT_TOKEN: z.string().default(''),
  BOT_USERNAME: z.string().default('').transform((s) => s.replace(/^@/, '')),
  MINIAPP_SHORT_NAME: z.string().default('app'),
  ADMIN_TELEGRAM_IDS: z
    .string()
    .default('')
    .transform((s) => new Set(s.split(/[\s,;]+/).filter(Boolean))),
  /** Модераторы: Telegram ID через запятую. */
  MODERATOR_TELEGRAM_IDS: z
    .string()
    .default('')
    .transform((s) => new Set(s.split(/[\s,;]+/).filter(Boolean))),
  /** VK: ID мини-приложения из кабинета разработчика VK. */
  VK_APP_ID: z.coerce.number().int().positive().optional(),
  /** VK: защищённый ключ приложения (client_secret). Секрет, в код не попадает. */
  VK_APP_SECRET: z.string().default(''),
  /** Админы и модераторы VK: числовые VK ID через запятую. */
  ADMIN_VK_IDS: z
    .string()
    .default('')
    .transform((s) => new Set(s.split(/[\s,;]+/).filter(Boolean))),
  MODERATOR_VK_IDS: z
    .string()
    .default('')
    .transform((s) => new Set(s.split(/[\s,;]+/).filter(Boolean))),
  /** Публичный адрес сервиса. В Railway подставляется сам из RAILWAY_PUBLIC_DOMAIN. */
  PUBLIC_URL: z.string().url().optional(),
  RAILWAY_PUBLIC_DOMAIN: z.string().optional(),
  /** webhook — для Railway; polling — для локальной отладки; off — бот выключен. */
  BOT_MODE: z.enum(['webhook', 'polling', 'off']).optional(),
  /** Включённые провайдеры модерации через запятую. */
  MODERATION_PROVIDERS: z.string().default('profanity,keywords'),
  /** Фоновая разметка на сервере: on/off. */
  MODERATION_WORKER: z.enum(['on', 'off']).default('on'),
  // ── Лента и рейтинг (ТЗ, раздел 4.3; приложение, лист «Параметры») ──
  RATING_A: z.coerce.number().default(1),
  RATING_B: z.coerce.number().default(10),
  RATING_C: z.coerce.number().default(1),
  RATING_D: z.coerce.number().default(2),
  RATING_E: z.coerce.number().default(5),
  NEW_CONTENT_SHARE: z.coerce.number().min(0).max(1).default(0.15),
  NEW_CONTENT_MAX_VIEWS: z.coerce.number().int().positive().default(5),
  FEED_BATCH_SIZE: z.coerce.number().int().positive().max(100).default(20),
  FEED_PREFETCH_AT: z.coerce.number().int().nonnegative().default(5),
  /** Длиннее — анекдот «длинный» и не показывается. Порог уточняется на этапе дизайна. */
  MAX_TEXT_LENGTH: z.coerce.number().int().positive().default(700),
  /** Версия оформления картинки «Поделиться»: при смене дизайна увеличить — картинки перерисуются. */
  SHARE_CARD_DESIGN_VERSION: z.coerce.number().int().positive().default(3),
  /** Часовой пояс для границ дней в статистике. */
  STATS_TIMEZONE: z.string().default('Europe/Minsk'),
  // ── «Топ анекдот дня» (релиз 9.1; ТЗ, раздел 4.4г) ──
  /** После скольких лайков спросить о подписке (только если бот может писать пользователю). */
  DAILY_TOP_ASK_AFTER_LIKES: z.coerce.number().int().positive().default(10),
  /** Время рассылки по STATS_TIMEZONE (ЧЧ:ММ). */
  DAILY_TOP_TIME: z.string().regex(/^\d{2}:\d{2}$/).default('04:00'),
  /** Время выбора кандидата на завтрашнюю рассылку — сразу после конца даты, за которую берутся прочитанные анекдоты. */
  DAILY_TOP_PICK_TIME: z.string().regex(/^\d{2}:\d{2}$/).default('00:05'),
  /** Беззвучная отправка. */
  DAILY_TOP_SILENT: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  /** Сообщений в секунду (бесплатный лимит Telegram — 30). */
  DAILY_TOP_RATE: z.coerce.number().positive().max(30).default(30),
  /** Адрес Bot API (только для проверки с имитацией Telegram). */
  TELEGRAM_API_ROOT: z.string().url().optional(),
  /** Сколько секунд initData считается свежей. */
  INIT_DATA_MAX_AGE_SEC: z.coerce.number().default(24 * 60 * 60),
});

export type Config = z.infer<typeof schema> & { publicUrl: string | null; botMode: 'webhook' | 'polling' | 'off'; vkAppUrl: string | null };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Ошибка в переменных окружения:\n${msg}`);
  }
  const c = parsed.data;
  // Обязательные поля зависят от платформы: для VK бот не нужен, для Telegram не нужен ключ VK.
  const missing: string[] = [];
  if (c.PLATFORM === 'telegram') {
    if (!c.BOT_TOKEN) missing.push('BOT_TOKEN: нужен при PLATFORM=telegram');
    if (!c.BOT_USERNAME) missing.push('BOT_USERNAME: нужен при PLATFORM=telegram');
  } else {
    if (!c.VK_APP_ID) missing.push('VK_APP_ID: нужен при PLATFORM=vk');
    if (!c.VK_APP_SECRET) missing.push('VK_APP_SECRET: нужен при PLATFORM=vk');
  }
  if (missing.length) throw new Error(`Ошибка в переменных окружения:\n${missing.join('\n')}`);
  const publicUrl = c.PUBLIC_URL ?? (c.RAILWAY_PUBLIC_DOMAIN ? `https://${c.RAILWAY_PUBLIC_DOMAIN}` : null);
  const botMode = c.PLATFORM === 'vk' ? 'off' : (c.BOT_MODE ?? (publicUrl ? 'webhook' : 'off'));
  const vkAppUrl = c.PLATFORM === 'vk' && c.VK_APP_ID ? `https://vk.com/app${c.VK_APP_ID}` : null;
  return { ...c, publicUrl, botMode, vkAppUrl };
}
