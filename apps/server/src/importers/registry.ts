import type { Importer } from './types.js';
import { igorktechAnekdots } from './igorktech-anekdots.js';

/** Все загрузчики. Чтобы добавить базу, напишите загрузчик и добавьте его сюда. */
export const importers: Record<string, Importer> = {
  [igorktechAnekdots.source.code]: igorktechAnekdots,
};
