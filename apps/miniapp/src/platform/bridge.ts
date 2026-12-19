import type { PlatformKind } from '@ts/core';

/**
 * Всё общение с платформой (Telegram, позже VK, мобильное приложение, веб) идёт через этот интерфейс.
 * Остальной код Mini App не знает, где он запущен.
 */
export interface PlatformBridge {
  kind: PlatformKind;
  /** Строка для заголовка авторизации или null, если вход невозможен. */
  authHeader(): string | null;
  /** Параметр запуска (startapp), если есть. */
  startParam(): string | null;
  /** Сообщить платформе, что интерфейс готов. */
  ready(): void;
  colorScheme(): 'light' | 'dark';
}
