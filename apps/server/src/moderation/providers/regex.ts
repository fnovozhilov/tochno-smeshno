import type { ModerationProvider, ProviderResult } from '../types.js';

/** Начало слова для русского текста (в JS \b не работает с кириллицей). */
export const W = '(?<![а-яёa-z])';
/** Конец слова. */
export const E = '(?![а-яёa-z])';

export interface RegexTopic {
  label: string;
  patterns: string[];
}

/** Провайдер на регулярных выражениях: тема отмечается, если найдено хотя бы одно совпадение. */
export function regexProvider(name: string, version: number, topics: RegexTopic[]): ModerationProvider {
  const compiled = topics.map((t) => ({ label: t.label, re: new RegExp(t.patterns.join('|'), 'giu') }));
  return {
    name,
    version,
    labels: topics.map((t) => t.label),
    async classify(items) {
      return items.map((it): ProviderResult => {
        const text = it.text.toLowerCase().replace(/ё/g, 'е');
        const labels = [];
        const raw: Record<string, string[]> = {};
        for (const { label, re } of compiled) {
          re.lastIndex = 0;
          const found = new Set<string>();
          for (const m of text.matchAll(re)) {
            found.add(m[0]);
            if (found.size >= 5) break;
          }
          if (found.size) {
            labels.push({ label, flagged: true });
            raw[label] = [...found];
          }
        }
        return { contentId: it.id, labels, raw: labels.length ? raw : undefined };
      });
    },
  };
}
