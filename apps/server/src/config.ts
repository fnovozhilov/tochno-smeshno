import { z } from 'zod';

/** Все настройки берутся из переменных окружения (в Railway — вкладка Variables). */
const schema = z.object({
  APP_ENV: z.enum(['local', 'staging', 'production']).default('local'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL не задан'),
  BOT_TOKEN: z.string().min(1, 'BOT_TOKEN не задан'),
  BOT_USERNAME: z.string().min(1).transform((s) => s.replace(/^@/, '')),
  MINIAPP_SHORT_NAME: z.string().default('app'),
  ADMIN_TELEGRAM_IDS: z
    .string()
    .default('')
    .transform((s) => new Set(s.split(/[\s,;]+/).filter(Boolean))),
  /** Публичный адрес сервиса. В Railway подставляется сам из RAILWAY_PUBLIC_DOMAIN. */
  PUBLIC_URL: z.string().url().optional(),
  RAILWAY_PUBLIC_DOMAIN: z.string().optional(),
  /** webhook — для Railway; polling — для локальной отладки; off — бот выключен. */
  BOT_MODE: z.enum(['webhook', 'polling', 'off']).optional(),
  /** Сколько секунд initData считается свежей. */
  INIT_DATA_MAX_AGE_SEC: z.coerce.number().default(24 * 60 * 60),
});

export type Config = z.infer<typeof schema> & { publicUrl: string | null; botMode: 'webhook' | 'polling' | 'off' };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Ошибка в переменных окружения:\n${msg}`);
  }
  const c = parsed.data;
  const publicUrl = c.PUBLIC_URL ?? (c.RAILWAY_PUBLIC_DOMAIN ? `https://${c.RAILWAY_PUBLIC_DOMAIN}` : null);
  const botMode = c.BOT_MODE ?? (publicUrl ? 'webhook' : 'off');
  return { ...c, publicUrl, botMode };
}
