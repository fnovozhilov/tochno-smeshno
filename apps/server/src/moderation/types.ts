/** Одна метка темы от провайдера. */
export interface LabelResult {
  label: string;
  flagged: boolean;
  /** Оценка 0–1, если провайдер её даёт (у словарей нет). */
  score?: number | null;
}

export interface ProviderResult {
  contentId: string;
  labels: LabelResult[];
  /** Сырой ответ провайдера; сохраняется только для отмеченных анекдотов. */
  raw?: unknown;
}

/**
 * Провайдер модерации. Новый сервис (OpenAI, LLM и т. п.) — новый файл в providers/
 * и строка в registry.ts. Остальной код не меняется.
 */
export interface ModerationProvider {
  name: string;
  /** Метки, которые этот провайдер умеет ставить. */
  labels: readonly string[];
  /** Версия правил: при её смене весь контент размечается этим провайдером заново. */
  version: number;
  classify(items: { id: string; text: string }[]): Promise<ProviderResult[]>;
}
