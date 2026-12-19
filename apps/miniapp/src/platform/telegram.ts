import type { PlatformBridge } from './bridge';

interface TgWebApp {
  initData: string;
  initDataUnsafe: { start_param?: string };
  colorScheme: 'light' | 'dark';
  ready(): void;
  expand(): void;
  disableVerticalSwipes?: () => void;
  isVersionAtLeast(v: string): boolean;
}

function tg(): TgWebApp | null {
  const w = (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp;
  return w && w.initData ? w : null;
}

export function isTelegram() {
  return tg() !== null;
}

export function createTelegramBridge(): PlatformBridge {
  const app = tg()!;
  return {
    kind: 'telegram',
    authHeader: () => `tma ${app.initData}`,
    startParam: () => app.initDataUnsafe.start_param ?? null,
    ready() {
      app.ready();
      app.expand();
      // Вертикальный свайп Telegram закрывает приложение и мешает жестам ленты (ТЗ, раздел 6).
      if (app.isVersionAtLeast('7.7')) app.disableVerticalSwipes?.();
    },
    colorScheme: () => app.colorScheme,
  };
}
