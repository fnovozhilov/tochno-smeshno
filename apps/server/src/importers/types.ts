/** Одна запись из внешней базы до очистки. */
export interface RawItem {
  externalId: string;
  text: string;
  sourceScore?: number | null;
  /** Дата публикации в источнике. */
  sourceDate?: Date | null;
}

export interface SourceInfo {
  code: string;
  name: string;
  description?: string;
  url?: string;
  license?: string;
}

/**
 * Загрузчик одной базы. Новая база — новый загрузчик; остальной код импорта не меняется.
 */
export interface Importer {
  source: SourceInfo;
  /** Читает файл и отдаёт записи по одной. */
  read(file: string): AsyncIterable<RawItem>;
}
