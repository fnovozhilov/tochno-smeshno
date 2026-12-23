import { describe, it, expect } from 'vitest';
import { profanityProvider } from './providers/profanity.js';
import { keywordsProvider } from './providers/keywords.js';

const labels = async (p: typeof profanityProvider, text: string) =>
  (await p.classify([{ id: 'x', text }]))[0].labels.map((l) => l.label).sort();

describe('словарь мата', () => {
  it('находит мат в разных формах', async () => {
    expect(await labels(profanityProvider, 'Да пошёл ты нахуй')).toEqual(['profanity']);
    expect(await labels(profanityProvider, 'Он всё спиздил')).toEqual(['profanity']);
    expect(await labels(profanityProvider, 'Заебал уже')).toEqual(['profanity']);
  });
  it('не путает с обычными словами', async () => {
    for (const t of ['тебе себе небо', 'художник похудел', 'мандарин', 'мудрый', 'оскорблять', 'потребовал']) {
      expect(await labels(profanityProvider, t), t).toEqual([]);
    }
  });
});

describe('темы по ключевым словам', () => {
  it('ставит политику, религию, национальности, 18+', async () => {
    expect(await labels(keywordsProvider, 'Путин звонит Байдену')).toEqual(['politics']);
    expect(await labels(keywordsProvider, 'Батюшка в церкви')).toEqual(['religion']);
    expect(await labels(keywordsProvider, 'Рабинович и Абрам')).toEqual(['ethnicity']);
    expect(await labels(keywordsProvider, 'Купил презерватив')).toEqual(['sexual']);
  });
  it('не путает похожие слова', async () => {
    for (const t of ['прыгнул с трамплина', 'жидкость для стёкол', 'он негромко сказал', 'господа офицеры', 'рыба мечется', 'администратор']) {
      expect(await labels(keywordsProvider, t), t).toEqual([]);
    }
  });
});

describe('новые темы', () => {
  it('армия, ЛГБТ, наркотики, суицид', async () => {
    expect(await labels(keywordsProvider, 'Пришла повестка из военкомата')).toEqual(['military']);
    expect(await labels(keywordsProvider, 'Генерал вылез из окопа')).toEqual(['military']);
    expect(await labels(keywordsProvider, 'Ушёл на СВО')).toEqual(['military']);
    expect(await labels(keywordsProvider, 'Два гея в баре')).toEqual(['lgbt']);
    expect(await labels(keywordsProvider, 'Наркоман нашёл закладку и кокаин')).toEqual(['drugs']);
    expect(await labels(keywordsProvider, 'Он повесился')).toEqual(['suicide']);
  });
  it('не путает похожие слова', async () => {
    for (const t of ['свой своя свое', 'гейзер и гейша', 'повесил картину', 'генеральная уборка', 'торчит из сумки']) {
      expect(await labels(keywordsProvider, t), t).toEqual([]);
    }
  });
});

describe('тема «Старьё»', () => {
  const has = async (t: string) => (await labels(keywordsProvider, t)).includes('outdated');
  it('ловит политиков прошлых лет и реалии', async () => {
    for (const t of ['Ельцин сказал', 'звонит Обаме', 'Джордж Буш', 'Новый русский купил', 'на пейджер пришло', 'секретарь парткома', 'бен Ладен'])
      expect(await has(t), t).toBe(true);
  });
  it('не ловит похожие слова и нынешний быт', async () => {
    for (const t of ['доширак на ужин', 'бушует ураган', 'живём в хрущевке', 'колхозница с дыней', 'кассета с яйцами', 'медовая пятилетка', 'ж-жж сказала пчела', 'в СССР было мороженое', 'Штирлиц шёл по коридору'])
      expect(await has(t), t).toBe(false);
  });
});
