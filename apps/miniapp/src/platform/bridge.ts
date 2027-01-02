import type { PlatformKind } from '@ts/core';

/**
 * Всё общение с платформой (Telegram, VK, мобильное приложение, веб) идёт через этот интерфейс.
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
  /**
   * Окно выбора чата для подготовленного сообщения. true — отправлено, false — отменено,
   * null — платформа так не умеет (тогда используется openLink с запасной ссылкой).
   */
  shareMessage(preparedMessageId: string): Promise<boolean | null>;
  /**
   * Отправка ссылки (и текста) в личные сообщения через окно платформы.
   * Есть у VK; у Telegram нет — там подготовленные сообщения.
   */
  shareLink?(link: string, text?: string): Promise<boolean | null>;
  /** Открыть ссылку внутри платформы (или в браузере вне её). */
  openLink(url: string): void;
  /** Попросить разрешение боту писать пользователю (системное окно Telegram). true — разрешено. */
  requestWriteAccess(): Promise<boolean>;
}