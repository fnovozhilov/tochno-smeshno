import satori from 'satori';
import sharp from 'sharp';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

/**
 * Картинка «Поделиться»: анекдот на карточке, внизу — подпись-водяной знак.
 * Оформление временное, утверждается на этапе 8; смена дизайна — увеличить SHARE_CARD_DESIGN_VERSION.
 */
export const CARD_W = 1080;
export const CARD_H = 1350;

function fontsDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const c = [path.resolve(here, '../assets/fonts'), path.resolve(here, '../../assets/fonts')];
  const d = c.find((p) => existsSync(path.join(p, 'Inter-Regular.otf')));
  if (!d) throw new Error('Не найдены шрифты assets/fonts');
  return d;
}

let fonts: { name: string; data: Buffer; weight: 400 | 700; style: 'normal' }[] | null = null;
function loadFonts() {
  if (!fonts) {
    const d = fontsDir();
    fonts = [
      { name: 'Inter', data: readFileSync(path.join(d, 'Inter-Regular.otf')), weight: 400, style: 'normal' },
      { name: 'Inter', data: readFileSync(path.join(d, 'Inter-Bold.otf')), weight: 700, style: 'normal' },
    ];
  }
  return fonts;
}

// Аватар бота (мишень-смайл, мятная палитра) — для подписи внизу.
const LOGO = `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><circle cx="256" cy="256" r="256" fill="#7CE0C3"/><circle cx="256" cy="262" r="186" fill="none" stroke="#1E1B16" stroke-width="16"/><circle cx="256" cy="262" r="146" fill="none" stroke="#1E1B16" stroke-width="16"/><circle cx="256" cy="262" r="104" fill="#FF5A36" stroke="#1E1B16" stroke-width="12"/><ellipse cx="222" cy="238" rx="11" ry="16" fill="#1E1B16"/><ellipse cx="290" cy="238" rx="11" ry="16" fill="#1E1B16"/><path d="M200 278 Q256 340 312 278" fill="none" stroke="#1E1B16" stroke-width="14" stroke-linecap="round"/></svg>`).toString('base64')}`;

const TEXT_W = CARD_W - 2 * 56 - 2 * 72; // ширина текста внутри белой карточки
const TEXT_H = CARD_H - 2 * 56 - 120 - 2 * 64; // высота: минус поля, подпись и отступы

/**
 * Самый крупный шрифт (30–64 px), при котором текст по оценке помещается в карточку.
 * Оценка грубая (средняя ширина буквы ≈ 0,53 кегля), поэтому берём с запасом.
 */
export function fontSizeFor(text: string): number {
  const paras = text.split('\n');
  for (let fs = 64; fs > 30; fs -= 2) {
    const perLine = Math.floor(TEXT_W / (0.53 * fs));
    const lines = paras.reduce((n, p) => n + Math.max(1, Math.ceil(p.length / perLine)), 0);
    const height = lines * fs * 1.38 + paras.length * fs * 0.25;
    if (height <= TEXT_H * 0.92) return fs;
  }
  return 30;
}

type El = { type: string; props: Record<string, unknown> & { children?: unknown } };
const h = (type: string, style: Record<string, unknown>, children?: unknown, extra: Record<string, unknown> = {}): El => ({
  type,
  props: { style, children, ...extra },
});

export async function renderShareCard(text: string, botUsername: string): Promise<Buffer> {
  const fs = fontSizeFor(text);
  const paragraphs = text.split('\n').map((line) => h('div', { display: 'flex', marginBottom: Math.round(fs * 0.25) }, line || ' '));
  const tree = h(
    'div',
    { width: CARD_W, height: CARD_H, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: '#7CE0C3', padding: 56, fontFamily: 'Inter' },
    [
      h(
        'div',
        {
          flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 0, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', background: '#FFFFFF', borderRadius: 48,
          padding: '64px 72px', color: '#1E1B16', fontSize: fs, lineHeight: 1.38, overflow: 'hidden',
        },
        paragraphs,
      ),
      h('div', { display: 'flex', alignItems: 'center', marginTop: 36, color: '#1E1B16' }, [
        h('img', { width: 84, height: 84, marginRight: 24 }, undefined, { src: LOGO, width: 84, height: 84 }),
        h('div', { display: 'flex', flexDirection: 'column' }, [
          h('div', { fontSize: 40, fontWeight: 700 }, 'Точно смешно'),
          h('div', { fontSize: 30, opacity: 0.75 }, `@${botUsername}`),
        ]),
      ]),
    ],
  );
  const svg = await satori(tree as never, { width: CARD_W, height: CARD_H, fonts: loadFonts() });
  return sharp(Buffer.from(svg)).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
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

/** Картинка приглашения («Пригласить друга»): логотип, название и одна строка о приложении. */
export async function renderInviteCard(botUsername: string): Promise<Buffer> {
  const W = 1080, H = 1080;
  const tree = h('div', { width: W, height: H, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#7CE0C3', padding: 80, fontFamily: 'Inter', color: '#1E1B16' }, [
    h('img', { width: 420, height: 420 }, undefined, { src: LOGO, width: 420, height: 420 }),
    h('div', { fontSize: 104, fontWeight: 700, marginTop: 48 }, 'Точно смешно'),
    h('div', { fontSize: 46, marginTop: 20, textAlign: 'center', display: 'flex' }, 'Анекдоты, которые смешны именно тебе'),
    h('div', { fontSize: 36, marginTop: 36, opacity: 0.75 }, `@${botUsername}`),
  ]);
  const svg = await satori(tree as never, { width: W, height: H, fonts: loadFonts() });
  return sharp(Buffer.from(svg)).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}
