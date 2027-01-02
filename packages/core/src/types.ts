/** Роли пользователей. В MVP работают client и admin; moderator — заготовка. */
export type Role = 'client' | 'moderator' | 'admin';

/** Платформы входа. В MVP только telegram. */
export type IdentityProvider = 'telegram' | 'phone' | 'email' | 'vk' | 'apple' | 'google';

/** Где запущен клиент. */
export type PlatformKind = 'telegram' | 'vk' | 'native' | 'web';

/** Ответ /api/me. */
export interface MeResponse {
  userId: string;
  displayName: string | null;
  roles: Role[];
  isNewUser: boolean;
  env: string;
  /** Сессия: передаётся в заголовке X-Session-Id со всеми событиями. */
  sessionId: string;
  config: ClientConfig;
  /** Открыто по ссылке «Поделиться» — этот анекдот показать первым. */
  sharedCard: ContentCard | null;
  settings: UserSettings;
  /** «Топ анекдот дня»: данные, чтобы приложение решило, когда задать вопрос о подписке. */
  dailyTop: DailyTopClientInfo;
}

/** «Топ анекдот дня» на стороне клиента (релиз 9.1). */
export interface DailyTopClientInfo {
  /** Рассылка включена админом (общий выключатель). */
  enabled: boolean;
  /** Бот может писать пользователю (нажат /start или дано разрешение). */
  canMessage: boolean;
  /** Сколько лайков у пользователя всего. */
  likes: number;
  /** После скольких лайков задать вопрос (DAILY_TOP_ASK_AFTER_LIKES). */
  askAfterLikes: number;
  /** Вопрос уже задавался. */
  asked: boolean;
}

/** Анекдот в ленте. */
export interface ContentCard {
  id: string;
  shortId: string;
  type: 'joke';
  text: string;
  /** Откуда взят в ленту (для статистики): новинка или по рейтингу. */
  pool: FeedPool;
  /** Только для админа и модератора: почему анекдот в их ленте. */
  staff?: StaffInfo;
}

export interface StaffInfo {
  /** Жалоб клиентов (анекдот из очереди жалоб). */
  reports?: number;
  /** Метки автоматики с найденными словами (режим перепроверки). */
  labels?: { label: string; words: string[] }[];
}

/** Режим ленты: обычная или перепроверка запрещенки (только админ и модератор). */
export type FeedMode = 'normal' | 'recheck';

/** Русские названия тем. */
export const LABEL_NAMES: Record<string, string> = {
  profanity: 'Мат',
  sexual: '18+',
  politics: 'Политика',
  religion: 'Религия',
  ethnicity: 'Национальности',
  military: 'Армия и война',
  lgbt: 'ЛГБТ',
  drugs: 'Наркотики',
  suicide: 'Суицид',
  outdated: 'Старьё',
};

export interface TopicSetting {
  label: string;
  enabled: boolean;
  /** Анекдотов с этой меткой. */
  count: number;
}

/**
 * new — новинка, top — лучшие, rest — остальные, shared — анекдот, которым поделились (показывается первым),
 * reports — очередь жалоб, recheck — перепроверка запрещенки.
 */
export type FeedPool = 'new' | 'top' | 'rest' | 'shared' | 'reports' | 'recheck' | 'saved';

/**
 * Элемент ленты. В MVP приходит только content; ad и system — заготовка
 * под рекламу и служебные сообщения (ТЗ, раздел 5.3).
 */
export type FeedItem =
  | { kind: 'content'; card: ContentCard }
  | { kind: 'ad'; id: string; payload: unknown }
  | { kind: 'system'; id: string; payload: unknown };

export interface FeedResponse {
  items: FeedItem[];
  /** true — непросмотренных анекдотов больше нет, показать заглушку. */
  exhausted: boolean;
}

/** Настройки клиента, которые задаёт сервер. */
export interface ClientConfig {
  feedPrefetchAt: number;
}

export type Reaction = 'like' | 'dislike';

export interface SharePrepareResponse {
  shareId: string;
  /** null — подготовить не вышло, использовать fallbackUrl. */
  preparedMessageId: string | null;
  /** Запасной вариант для старых версий Telegram: отправка ссылки с текстом. */
  fallbackUrl: string;
  /** VK: ссылка и текст для отправки в личные сообщения (VKWebAppShare). */
  vkShare?: { link: string; text: string };
}

export type StatsPeriod = 'today' | '7d' | '30d';

/** Экран статистики админа (ТЗ, раздел 4.7; приложение, лист «Метрики»). Доли — от 0 до 1, null — не из чего считать. */
export interface StatsResponse {
  period: StatsPeriod;
  /** Начало периода (полночь по STATS_TIMEZONE). */
  from: string;
  timezone: string;
  users: { total: number; new: number; newViaLink: number };
  activity: {
    dau: number | null;
    wau: number;
    activeInPeriod: number;
    d1: { rate: number | null; cohort: number };
    d7: { rate: number | null; cohort: number };
  };
  engagement: {
    views: number;
    likes: number;
    dislikes: number;
    shares: number;
    saves: number;
    saveRate: number | null;
    viewsPerUserDay: number | null;
    likeRate: number | null;
    sharesPerUser: number | null;
    shareRate: number | null;
  };
  virality: { referralOpens: number; invitesSent: number; kFactor: number | null };
  moderation: {
    reports: number;
    reportsAfterReview: number;
    queueNow: number;
    reviewedShare: number | null;
    blocked: number;
    recheck: { label: string; returned: number; blocked: number }[];
  };
  base: { total: number; available: number; long: number; hiddenTopics: number; blocked: number; pendingModeration: number };
  /** По темам — за всё время. */
  topics: { label: string; enabled: boolean; items: number; views: number; likeRate: number | null; shares: number; sharesPer100Views: number | null; savesPer100Views: number | null; reports: number; blocked: number }[];
  top: { shortId: string; text: string; rating: number; views: number; likes: number; shares: number; saves: number }[];
  /** «Топ анекдот дня» (релиз 9.1). Подписчики — на сейчас, остальное — за период. */
  dailyTop: {
    enabled: boolean;
    subscribers: number;
    reachable: number;
    delivered: number;
    failed: number;
    opens: number;
    openRate: number | null;
    unsubscribes: number;
    asked: number;
    answeredYes: number;
    recent: { date: string; status: string; text: string | null; delivered: number; opens: number }[];
  };
}

/** Сохранённый анекдот (экран «Сохранённые»). */
export interface SavedItem {
  card: ContentCard;
  savedAt: string;
}

export interface InvitePrepareResponse {
  preparedMessageId: string | null;
  fallbackUrl: string;
  /** VK: ссылка и текст приглашения для отправки в личные сообщения. */
  vkShare?: { link: string; text: string };
}

export type SwipeMode = 'swipe' | 'buttons';

/** Настройки пользователя. */
export interface UserSettings {
  /** swipe — свайпы, buttons — стрелки «Не смешно» / «Смешно». Работает только один режим. */
  swipeMode: SwipeMode;
  /** Подписка на «Топ анекдот дня»: not_asked — вопрос ещё не задавался (рассылка не приходит). */
  dailyTop: DailyTopState;
}

export type DailyTopState = 'not_asked' | 'on' | 'off';
