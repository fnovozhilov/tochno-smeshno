import type { PlatformBridge } from './bridge';

/** Запуск вне Telegram (обычный браузер). Для локальной отладки можно задать VITE_DEV_INIT_DATA. */
export function createWebBridge(): PlatformBridge {
  const dev = import.meta.env.VITE_DEV_INIT_DATA as string | undefined;
  return {
    kind: 'web',
    authHeader: () => (dev ? `tma ${dev}` : null),
    startParam: () => null,
    ready() {},
    colorScheme: () => (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
    shareMessage: () => Promise.resolve(null),
    openLink: (url) => void window.open(url, '_blank'),
    requestWriteAccess: () => Promise.resolve(false),
  };
}
