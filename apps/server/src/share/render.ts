import satori from 'satori';
import sharp from 'sharp';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/**
 * Картинка «Поделиться» по утверждённому дизайну этапа 8:
 * белая карточка с коралловой кавычкой, внизу — знак, «Точно смешно🎯😂» и @бот.
 * Смена оформления — увеличить SHARE_CARD_DESIGN_VERSION (Telegram кэширует картинки по адресу).
 */
export const CARD_W = 1080;
export const CARD_H = 1350;
export const TITLE = 'Точно смешно🎯😂';

const INK = '#1E1B16';
const MINT = '#7CE0C3';
const CORAL = '#FF5A36';

function assetsDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const c = [path.resolve(here, '../assets'), path.resolve(here, '../../assets')];
  const d = c.find((p) => existsSync(path.join(p, 'fonts', 'Inter-Regular.otf')));
  if (!d) throw new Error('Не найдены шрифты assets/fonts');
  return d;
}

type Font = { name: string; data: Buffer; weight: 400 | 700 | 800; style: 'normal' };
let fonts: Font[] | null = null;
function loadFonts(): Font[] {
  if (!fonts) {
    const d = path.join(assetsDir(), 'fonts');
    fonts = [
      { name: 'Inter', data: readFileSync(path.join(d, 'Inter-Regular.otf')), weight: 400, style: 'normal' },
      { name: 'Inter', data: readFileSync(path.join(d, 'Inter-Bold.otf')), weight: 700, style: 'normal' },
      { name: 'Unbounded', data: readFileSync(path.join(d, 'Unbounded-ExtraBold.ttf')), weight: 800, style: 'normal' },
    ];
  }
  return fonts;
}

/**
 * Эмодзи: на сервере нет цветного шрифта, поэтому нужные знаки лежат картинками в assets/emoji
 * (Noto Color Emoji, лицензия OFL). Неизвестные эмодзи satori просто пропустит.
 */
const emojiCache = new Map<string, string | null>();
function emojiDataUri(segment: string): string | null {
  if (emojiCache.has(segment)) return emojiCache.get(segment)!;
  const code = [...segment].map((c) => c.codePointAt(0)!.toString(16)).filter((c) => c !== 'fe0f').join('-');
  const file = path.join(assetsDir(), 'emoji', `emoji-${code}.png`);
  const uri = existsSync(file) ? `data:image/png;base64,${readFileSync(file).toString('base64')}` : null;
  emojiCache.set(segment, uri);
  return uri;
}
const loadAdditionalAsset = async (code: string, segment: string) => (code === 'emoji' ? (emojiDataUri(segment) ?? '') : []);

// Знак «мишень-смайл» без фона — как в макете.
const LOGO = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><circle cx="256" cy="262" r="186" fill="none" stroke="${INK}" stroke-width="16"/><circle cx="256" cy="262" r="146" fill="none" stroke="${INK}" stroke-width="16"/><circle cx="256" cy="262" r="104" fill="${CORAL}" stroke="${INK}" stroke-width="12"/><ellipse cx="222" cy="238" rx="11" ry="16" fill="${INK}"/><ellipse cx="290" cy="238" rx="11" ry="16" fill="${INK}"/><path d="M200 278 Q256 340 312 278" fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round"/></svg>`).toString('base64')}`;

const PAD = 56; // поле вокруг белой карточки
const CARD_PAD_X = 84;
const CARD_PAD_Y = 80;
const FOOTER = 104 + 40; // знак 104 px и отступ над ним
const QUOTE = 96 + 24; // кавычка и отступ под ней
const TEXT_W = CARD_W - 2 * PAD - 2 * CARD_PAD_X; // 800
const TEXT_H = CARD_H - 2 * PAD - FOOTER - 2 * CARD_PAD_Y - QUOTE; // 830

type El = { type: string; props: Record<string, unknown> & { children?: unknown } };
const h = (type: string, style: Record<string, unknown>, children?: unknown, extra: Record<string, unknown> = {}): El => ({
  type,
  props: { style, children, ...extra },
});

export const MIN_FONT = 22;
export const MAX_FONT = 56;
const LINE = 1.4;

const paragraphsOf = (text: string) => text.split('\n').map((line) => h('div', { display: 'flex' }, line || ' '));

/** Высота текста при данном кегле: satori раскладывает строки так же, как на итоговой картинке. */
async function measureHeight(text: string, fs: number): Promise<number> {
  const el = h('div', { display: 'flex', flexDirection: 'column', width: TEXT_W, fontSize: fs, lineHeight: LINE, fontFamily: 'Inter' }, paragraphsOf(text));
  const svg = await satori(el as never, { width: TEXT_W, fonts: loadFonts(), loadAdditionalAsset });
  const m = /height="([\d.]+)"/.exec(svg);
  return m ? Number(m[1]) : Infinity;
}

/** Самый крупный кегль (22–56 px, шаг 2), при котором текст целиком помещается в карточку. */
export async function fitFontSize(text: string): Promise<number> {
  let lo = MIN_FONT / 2, hi = MAX_FONT / 2; // ищем в «шагах по 2 px»
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if ((await measureHeight(text, mid * 2)) <= TEXT_H) lo = mid;
    else hi = mid - 1;
  }
  return lo * 2;
}

const toJpeg = (svg: string) => sharp(Buffer.from(svg)).jpeg({ quality: 88, mozjpeg: true }).toBuffer();

export async function renderShareCard(text: string, botUsername: string): Promise<Buffer> {
  const fs = await fitFontSize(text);
  const paragraphs = paragraphsOf(text);
  const tree = h(
    'div',
    { width: CARD_W, height: CARD_H, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: MINT, padding: PAD, fontFamily: 'Inter', color: INK },
    [
      h(
        'div',
        {
          flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 0, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center',
          background: '#FFFFFF', borderRadius: 56, padding: `${CARD_PAD_Y}px ${CARD_PAD_X}px`, overflow: 'hidden',
        },
        [
          // Кавычка: рисуем в своей рамке и обрезаем лишний «воздух» шрифта, чтобы она не наезжала на текст.
          h('div', { display: 'flex', flexShrink: 0, height: 96, marginBottom: 24, overflow: 'hidden', alignItems: 'flex-end' }, [
            h('div', { display: 'flex', fontFamily: 'Unbounded', fontWeight: 800, fontSize: 150, lineHeight: 1, height: 150, marginBottom: -36, color: CORAL }, '«'),
          ]),
          h('div', { display: 'flex', flexDirection: 'column', fontSize: fs, lineHeight: LINE }, paragraphs),
        ],
      ),
      h('div', { display: 'flex', alignItems: 'center', marginTop: 40 }, [
        h('img', { width: 104, height: 104, marginRight: 28, flexShrink: 0 }, undefined, { src: LOGO, width: 104, height: 104 }),
        h('div', { display: 'flex', flexDirection: 'column' }, [
          h('div', { display: 'flex', fontFamily: 'Unbounded', fontWeight: 800, fontSize: 46 }, TITLE),
          h('div', { display: 'flex', fontSize: 30, color: '#1F3F36', marginTop: 4 }, (botUsername.includes("/") ? botUsername : `@${botUsername}`)),
        ]),
      ]),
    ],
  );
  return toJpeg(await satori(tree as never, { width: CARD_W, height: CARD_H, fonts: loadFonts(), loadAdditionalAsset }));
}

/** Небольшой кэш готовых картинок в памяти. */
export function createImageCache(max = 300) {
  const m = new Map<string, Buffer>();
  return {
    get: (k: string) => {
      const v = m.get(k);
      if (v) {
        m.delete(k);
        m.set(k, v);
      }
      return v;
    },
    set: (k: string, v: Buffer) => {
      m.set(k, v);
      if (m.size > max) m.delete(m.keys().next().value as string);
    },
  };
}

/** Картинка приглашения («Пригласить друга»): знак, название, слоган и подсказка «Листай…». */
export async function renderInviteCard(_botUsername: string): Promise<Buffer> {
  const W = 1080, H = 1080;
  const tree = h(
    'div',
    { width: W, height: H, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: MINT, padding: 90, fontFamily: 'Inter', color: INK },
    [
      h('img', { width: 400, height: 400, flexShrink: 0 }, undefined, { src: LOGO, width: 400, height: 400 }),
      h('div', { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', marginTop: 36, maxWidth: 900, fontFamily: 'Unbounded', fontWeight: 800, fontSize: 104, letterSpacing: -2, lineHeight: 1.15, textAlign: 'center' }, TITLE),
      h('div', { display: 'flex', marginTop: 36, maxWidth: 820, fontSize: 48, lineHeight: 1.3, textAlign: 'center' }, 'Как Тиндер, только для анекдотов'),
      h('div', { display: 'flex', marginTop: 36, padding: '18px 40px', borderRadius: 60, background: INK, color: '#FFFFFF', fontSize: 36, fontWeight: 700 }, 'Листай: вправо — смешно, влево — нет'),
    ],
  );
  return toJpeg(await satori(tree as never, { width: W, height: H, fonts: loadFonts(), loadAdditionalAsset }));
}
