import type { Importer } from './types.js';
import { igorktechAnekdots } from './igorktech-anekdots.js';
import { cleancomedyGold } from './cleancomedy-gold.js';
import { cleancomedyLabel1 } from './cleancomedy-label1.js';

/** Все загрузчики. Чтобы добавить базу, напишите загрузчик и добавьте его сюда. */
export const importers: Record<string, Importer> = {
  [igorktechAnekdots.source.code]: igorktechAnekdots,
  [cleancomedyGold.source.code]: cleancomedyGold,
  [cleancomedyLabel1.source.code]: cleancomedyLabel1,
};