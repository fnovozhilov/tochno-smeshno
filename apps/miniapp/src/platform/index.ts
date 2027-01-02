import type { PlatformBridge } from './bridge';
import { createTelegramBridge, isTelegram } from './telegram';
import { createVkBridge, isVk } from './vk';
import { createWebBridge } from './web';

export type { PlatformBridge };
export const platform: PlatformBridge = isVk() ? createVkBridge() : isTelegram() ? createTelegramBridge() : createWebBridge();