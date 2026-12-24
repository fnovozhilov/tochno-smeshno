import type { PlatformBridge } from './bridge';

const BRAND_BG = '#7CE0C3';

interface TgWebApp {
  initData: string;
  initDataUnsafe: { start_param?: string };
  colorScheme: 'light' | 'dark';
  ready(): void;
  expand(): void;
  disableVerticalSwipes?: () => void;
  isVersionAtLeast(v: string): boolean;
  shareMessage?: (id: string, cb?: (sent: boolean) => void) => void;
  openTelegramLink(url: string): void;
  requestWriteAccess?: (cb?: (granted: boolean) => void) => void;
  setHeaderColor?: (c: string) => void;
  setBackgroundColor?: (c: string) => void;
  setBottomBarColor?: (c: string) => void;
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
      // Шапка и фон Telegram — в цвет приложения (дизайн этапа 8).
      try {
        if (app.isVersionAtLeast('6.1')) {
          app.setHeaderColor?.(BRAND_BG);
          app.setBackgroundColor?.(BRAND_BG);
        }
        if (app.isVersionAtLeast('7.10')) app.setBottomBarColor?.(BRAND_BG);
      } catch {
        /* старый клиент — оставляем цвета Telegram */
      }
    },
    colorScheme: () => app.colorScheme,
    shareMessage(id) {
      if (!app.isVersionAtLeast('8.0') || !app.shareMessage) return Promise.resolve(null);
      return new Promise((resolve) => app.shareMessage!(id, (sent) => resolve(Boolean(sent))));
    },
    openLink: (url) => app.openTelegramLink(url),
    requestWriteAccess: () =>
      new Promise<boolean>((resolve) => {
        // Bot API 6.9+. Если разрешение уже есть, Telegram сразу отвечает true без окна.
        if (!app.requestWriteAccess || !app.isVersionAtLeast('6.9')) return resolve(false);
        try {
          app.requestWriteAccess((granted) => resolve(!!granted));
        } catch {
          resolve(false);
        }
      }),
  };
}
