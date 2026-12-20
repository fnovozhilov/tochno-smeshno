import type { ModerationProvider } from './types.js';
import { profanityProvider } from './providers/profanity.js';
import { keywordsProvider } from './providers/keywords.js';

/** Все провайдеры. Включённые задаются переменной MODERATION_PROVIDERS (через запятую). */
export const allProviders: Record<string, ModerationProvider> = {
  [profanityProvider.name]: profanityProvider,
  [keywordsProvider.name]: keywordsProvider,
};

export function enabledProviders(list: string): ModerationProvider[] {
  const names = list.split(/[\s,;]+/).filter(Boolean);
  const unknown = names.filter((n) => !allProviders[n]);
  if (unknown.length) throw new Error(`Неизвестные провайдеры модерации: ${unknown.join(', ')}`);
  return names.map((n) => allProviders[n]);
}

/** Все метки, которые могут поставить включённые провайдеры (для переключателей тем). */
export function allLabels(providers: ModerationProvider[]): string[] {
  return [...new Set(providers.flatMap((p) => p.labels))];
}
