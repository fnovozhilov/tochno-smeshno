import vkBridge from '@vkontakte/vk-bridge';
import type { PlatformBridge } from './bridge';

const BRAND_BG = '#7CE0C3';

/** Вызов методов VK без строгой типизации параметров: набор методов зависит от версии клиента. */
const send = vkBridge.send.bind(vkBridge) as (method: string, params?: Record<string, unknown>) => Promise<unknown>;

function params(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

/** Приложение открыто внутри VK: в адресе есть параметры запуска с подписью. */
export function isVk(): boolean {
  const p = params();
  return Boolean(p.get('vk_user_id') && p.get('sign'));
}

export function createVkBridge(): PlatformBridge {
  return {
    kind: 'vk',
    authHeader() {
      const raw = window.location.search.replace(/^\?/, '');
      return raw ? `vk ${raw}` : null;
    },
    startParam() {
      const p = params();
      const fromQuery = p.get('hash') || p.get('startapp') || p.get('start_param');
      if (fromQuery) return fromQuery;
      return window.location.hash ? window.location.hash.slice(1) : null;
    },
    ready() {
      // Без VKWebAppInit платформа считает приложение незапущенным.
      void send('VKWebAppInit').catch(() => {});
      // Шапка и системные панели — в цвет приложения (дизайн этапа 8). Не на всех клиентах поддерживается.
      void send('VKWebAppSetViewSettings', {
        status_bar_style: 'dark',
        action_bar_color: BRAND_BG,
        navigation_bar_color: BRAND_BG,
      }).catch(() => {});
    },
    // В приложении только светлая тема (ТЗ, раздел 2.3).
    colorScheme: () => 'light',
    // Подготовленные сообщения — механика Telegram; в VK используется shareLink.
    shareMessage: () => Promise.resolve(null),
    /** Окно VK «Поделиться»: друг получает личное сообщение от имени пользователя. */
    async shareLink(link: string, text?: string): Promise<boolean | null> {
      try {
        const res = await send('VKWebAppShare', text ? { link, text } : { link });
        const first = Array.isArray(res) ? res[0] : res;
        const type = (first as { type?: string } | undefined)?.type;
        // Пересылка засчитывается только при отправке в личные сообщения (не в историю).
        return type === 'message';
      } catch {
        return false;
      }
    },
    openLink: (url) => void window.open(url, '_blank'),
    // Бота в VK нет — разрешение на сообщения не нужно.
    requestWriteAccess: () => Promise.resolve(false),
  };
}