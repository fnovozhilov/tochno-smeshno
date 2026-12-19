import type { PlatformBridge } from './bridge';
import { createTelegramBridge, isTelegram } from './telegram';
import { createWebBridge } from './web';

export type { PlatformBridge };
export const platform: PlatformBridge = isTelegram() ? createTelegramBridge() : createWebBridge();
