// Logos hechos con letra real (Etapa D del motor de diseño).
//
// La IA de imágenes se equivoca al escribir («34DZ3» dentro de una O, letras cruzadas).
// Aquí el nombre se escribe con una fuente de Google en un canvas y sale un PNG
// transparente:
//   - wordmark: solo el nombre, con la letra y el trato de la dirección elegida;
//   - monogram: iniciales en una figura + el nombre;
//   - symbol:   el símbolo que dibujó la IA (sin letras) + el nombre.
// Sin llamadas a la IA para wordmark y monograma (no cuestan nada).
//
// QA incluido: el color del logo siempre se lee sobre la barra de la tienda, los nombres
// largos van en dos líneas y el tamaño en la barra se calcula por lo ancho del logo,
// para que no se encime con los íconos en el celular.

import { contrastRatio } from '@/lib/heroStyleFor';
import type { DesignProposal, LogoChoice } from './types';

export type LogoFamily =
  | 'didone' | 'book' | 'slab' | 'script' | 'brush' | 'condensed'
  | 'rounded' | 'humanist' | 'display' | 'mono' | 'stencil' | 'grotesk';

export type LogoMark = 'wordmark' | 'monogram' | 'symbol';

type CaseRule = 'upper' | 'lower' | 'asis';

interface FontDef { family: string; weight: number; caseRule?: CaseRule; tracking?: number; fallback: string }

// Una fuente de Google por familia de letra del catálogo de logos.
const FONTS: Record<LogoFamily, FontDef> = {
  didone: { family: 'Bodoni Moda', weight: 700, fallback: '"Playfair Display", serif' },
  book: { family: 'Cormorant Garamond', weight: 700, fallback: '"Playfair Display", serif' },
  slab: { family: 'Zilla Slab', weight: 700, fallback: 'Georgia, serif' },
  script: { family: 'Great Vibes', weight: 400, caseRule: 'asis', tracking: 0, fallback: 'Lobster, cursive' },
  brush: { family: 'Kaushan Script', weight: 400, caseRule: 'asis', tracking: 0, fallback: 'Lobster, cursive' },
  condensed: { family: 'Oswald', weight: 600, caseRule: 'upper', fallback: '"Bebas Neue", sans-serif' },
  rounded: { family: 'Nunito', weight: 800, fallback: 'Poppins, sans-serif' },
  humanist: { family: 'Work Sans', weight: 600, fallback: 'Montserrat, sans-serif' },
  display: { family: 'Abril Fatface', weight: 400, caseRule: 'asis', fallback: '"Playfair Display", serif' },
  mono: { family: 'Space Mono', weight: 700, fallback: 'ui-monospace, monospace' },
  stencil: { family: 'Saira Stencil One', weight: 400, caseRule: 'upper', fallback: 'Oswald, sans-serif' },
  grotesk: { family: 'Archivo Black', weight: 400, caseRule: 'lower', tracking: -0.01, fallback: 'Montserrat, sans-serif' },
};

// La descripción de la letra que escribió la IA («serif de alto contraste…») → familia.
// El orden importa: «slab serif» antes que «serif», «script de pincel» antes que «script».
const FAMILY_HINTS: [RegExp, LogoFamily][] = [
  [/didone|alto contraste|bodoni/i, 'didone'],
  [/slab|egipcia/i, 'slab'],
  [/pincel|brush/i, 'brush'],
  [/caligr|script|cursiva|manuscrit/i, 'script'],
  [/condensad|estrecha|apretada/i, 'condensed'],
  [/redondead/i, 'rounded'],
  [/humanista/i, 'humanist'],
  [/mono|t[eé]cnica/i, 'mono'],
  [/stencil|cortada|estarcid/i, 'stencil'],
  [/grotesc|pesada|min[uú]scula/i, 'grotesk'],
  [/decorativ|display/i, 'display'],
  [/serif/i, 'book'],
  [/sans/i, 'humanist'],
];

// Sin descripción (motor local): la letra del título de la propuesta.
const FROM_TITLE_FONT: Record<string, LogoFamily> = {
  playfair: 'didone', serif: 'book', montserrat: 'humanist', poppins: 'rounded',
  oswald: 'condensed', bebas: 'condensed', lobster: 'display', sans: 'humanist',
};

type MonoShape = 'circle' | 'circle-outline' | 'rounded' | 'square' | 'square-outline';

// El trato de cada dirección creativa.
const DIRECTION_STYLE: Record<string, { caseRule: CaseRule; tracking: number; dot: boolean; shape: MonoShape }> = {
  minimalista: { caseRule: 'upper', tracking: 0.18, dot: false, shape: 'square-outline' },
  editorial: { caseRule: 'upper', tracking: 0.03, dot: false, shape: 'square-outline' },
  lujo: { caseRule: 'upper', tracking: 0.26, dot: false, shape: 'circle-outline' },
  urbana: { caseRule: 'upper', tracking: 0.02, dot: false, shape: 'square' },
  artesanal: { caseRule: 'asis', tracking: 0.03, dot: false, shape: 'circle' },
  colorida: { caseRule: 'lower', tracking: 0, dot: true, shape: 'rounded' },
  tech: { caseRule: 'lower', tracking: 0, dot: true, shape: 'rounded' },
  comercial: { caseRule: 'asis', tracking: 0.01, dot: true, shape: 'rounded' },
  retro: { caseRule: 'asis', tracking: 0.02, dot: false, shape: 'circle' },
  corporativa: { caseRule: 'asis', tracking: 0.05, dot: false, shape: 'square' },
};
const DEFAULT_STYLE = DIRECTION_STYLE.minimalista;

export interface LogoSpec {
  name: string;
  mark: LogoMark;
  family: LogoFamily;
  direction: string;
  ink: string;      // color del nombre
  accent: string;   // figura del monograma, punto
  surface: string;  // fondo de la barra donde vive el logo
  /** Dos tonos: la segunda línea (o, en una línea, de la segunda palabra en adelante) va de este color. */
  ink2?: string;
  /** Interlineado en dos líneas (por la altura de H + g); sin él, el de siempre (más abierto). */
  leading?: number;
  /** Color del punto final (sin él, `accent`). */
  dotColor?: string;
}

export interface MadeLogo {
  dataUrl: string;
  width: number;
  height: number;
  spec: LogoSpec;
}

export function familyFor(p: DesignProposal): LogoFamily {
  const t = p.creative?.logo.typography ?? '';
  for (const [re, fam] of FAMILY_HINTS) if (re.test(t)) return fam;
  return FROM_TITLE_FONT[p.heroTitleFont ?? ''] ?? 'humanist';
}

function readable(c: string | undefined, bg: string, min: number): boolean {
  const r = c ? contrastRatio(c, bg) : null;
  return r != null && r >= min;
}

/** Qué logo le toca a esta propuesta. null = subió el suyo (ese no se toca). */
export function logoSpecFor(p: DesignProposal, storeName: string, choice: LogoChoice | null): LogoSpec | null {
  if (choice === 'subido' || !storeName.trim()) return null;
  const aiMark = p.creative?.logo.mark;
  const mark: LogoMark = choice === 'ia'
    ? aiMark === 'wordmark' ? 'wordmark' : aiMark === 'monogram' ? 'monogram' : 'symbol'
    : 'wordmark';
  const surface = p.colors.navbar || p.colors.background || '#FFFFFF';
  const darkBar = (contrastRatio(surface, '#000000') ?? 21) < 7;
  const plain = darkBar ? '#FFFFFF' : '#111827';
  const ink = readable(p.colors.primary, surface, 4.5) ? p.colors.primary : plain;
  const accent = readable(p.colors.secondary, surface, 3) && p.colors.secondary.toLowerCase() !== ink.toLowerCase()
    ? p.colors.secondary
    : readable(p.colors.primary, surface, 3) ? p.colors.primary : ink;
  const name = storeName.trim();
  const base = { name, mark, family: familyFor(p), direction: p.direction ?? '', accent, surface, leading: 1 };
  // Dos tonos (por defecto): con dos palabras o más, la primera va del color neutro
  // de la barra y el resto del color de la marca («persona» oscuro, «shopper 15»
  // rosa). En letra grande al color de la marca le basta contraste 3. Si el color
  // de la marca casi no se distingue del neutro, un solo tono.
  const twoTone = name.split(/\s+/).length >= 2
    && readable(p.colors.primary, surface, 3)
    && (contrastRatio(p.colors.primary, plain) ?? 1) >= 1.5;
  if (!twoTone) return { ...base, ink };
  const dotColor = accent.toLowerCase() === p.colors.primary.toLowerCase() ? plain : accent;
  return { ...base, ink: plain, ink2: p.colors.primary, dotColor };
}

export function logoKey(s: LogoSpec | null): string {
  return s ? [s.name, s.mark, s.family, s.direction, s.ink, s.accent, s.ink2 ?? '', s.dotColor ?? '', s.leading ?? ''].join('|') : '';
}

// ---------------------------------------------------------------- fuentes

const fontLoads = new Map<string, Promise<boolean>>();

function ensureFont(f: FontDef): Promise<boolean> {
  const key = `${f.family}:${f.weight}`;
  let p = fontLoads.get(key);
  if (!p) {
    p = (async () => {
      if (typeof document === 'undefined') return false;
      const fam = f.family.replace(/ /g, '+');
      const href = `https://fonts.googleapis.com/css2?family=${fam}${f.weight !== 400 ? `:wght@${f.weight}` : ''}&display=block`;
      if (!document.querySelector(`link[data-logo-font="${key}"]`)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.dataset.logoFont = key;
        document.head.appendChild(link);
        await new Promise<void>((ok) => { link.onload = () => ok(); link.onerror = () => ok(); setTimeout(ok, 4000); });
      }
      try {
        await Promise.race([
          document.fonts.load(`${f.weight} 64px "${f.family}"`, 'AaÑñ'),
          new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000)),
        ]);
      } catch { /* se revisa abajo */ }
      return document.fonts.check(`${f.weight} 64px "${f.family}"`);
    })();
    fontLoads.set(key, p);
  }
  return p;
}

// ---------------------------------------------------------------- texto

function applyCase(text: string, rule: CaseRule): string {
  if (rule === 'upper') return text.toLocaleUpperCase('es');
  if (rule === 'lower') return text.toLocaleLowerCase('es');
  return text;
}

export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const strong = words.filter((w) => w.length > 2 || /^[A-ZÁÉÍÓÚÑ]/.test(w));
  const ini = (strong.length ? strong : words).map((w) => [...w][0]).join('').slice(0, 2);
  return (ini || name.slice(0, 1)).toLocaleUpperCase('es');
}

/** Nombres largos de varias palabras: dos líneas parejas (en la barra se leen mejor). */
function splitLines(text: string, max = 16): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (text.length <= max || words.length < 2) return [text];
  let best = [text];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const d = Math.abs(a.length - b.length);
    if (d < bestDiff) { bestDiff = d; best = [a, b]; }
  }
  return best;
}

/** wordGap: espacio extra entre palabras (en las cursivas el espacio de la fuente casi no se ve). */
interface TextStyle { font: string; tracking: number; px: number; wordGap?: number }

function lineWidth(ctx: CanvasRenderingContext2D, line: string, st: TextStyle): number {
  if (st.wordGap && !st.tracking && line.includes(' ')) {
    const words = line.split(' ');
    return words.reduce((w, word) => w + ctx.measureText(word).width, 0) + (ctx.measureText(' ').width + st.wordGap) * (words.length - 1);
  }
  if (!st.tracking) return ctx.measureText(line).width;
  const chars = [...line];
  return chars.reduce((w, ch) => w + ctx.measureText(ch).width, 0) + st.tracking * st.px * (chars.length - 1);
}

function drawLine(ctx: CanvasRenderingContext2D, line: string, x: number, y: number, st: TextStyle) {
  if (st.wordGap && !st.tracking && line.includes(' ')) {
    let cx = x;
    for (const word of line.split(' ')) {
      ctx.fillText(word, cx, y);
      cx += ctx.measureText(word).width + ctx.measureText(' ').width + st.wordGap;
    }
    return;
  }
  if (!st.tracking) { ctx.fillText(line, x, y); return; }
  let cx = x;
  for (const ch of line) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + st.tracking * st.px;
  }
}

// ---------------------------------------------------------------- canvas

function trim(src: HTMLCanvasElement, padRatio = 0.04): HTMLCanvasElement {
  const ctx = src.getContext('2d')!;
  const { width: w, height: h } = src;
  const data = ctx.getImageData(0, 0, w, h).data;
  let top = h, left = w, right = -1, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  if (right < 0) return src;
  const pad = Math.round((bottom - top) * padRatio);
  const out = document.createElement('canvas');
  out.width = right - left + 1 + pad * 2;
  out.height = bottom - top + 1 + pad * 2;
  out.getContext('2d')!.drawImage(src, left - pad, top - pad, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function textOn(fill: string): string {
  return (contrastRatio(fill, '#FFFFFF') ?? 0) >= (contrastRatio(fill, '#111827') ?? 0) ? '#FFFFFF' : '#111827';
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  return img;
}

/**
 * El nombre (una o dos líneas) dibujado en `ctx` a partir de (x, centerY), centrado en vertical.
 * Devuelve el ancho que ocupó.
 */
function drawName(ctx: CanvasRenderingContext2D, lines: string[], x: number, centerY: number, st: TextStyle, color: string, dot: string | null, color2?: string, leading?: number): number {
  ctx.font = st.font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText('HÁgy');
  const asc = m.actualBoundingBoxAscent || st.px * 0.75;
  const desc = m.actualBoundingBoxDescent || st.px * 0.2;
  let lineH = (asc + desc) * 1.08;
  if (leading && lines.length > 1) {
    // Sin el acento de la Á: la H y la g marcan cuánto mide de verdad una línea.
    const t = ctx.measureText('Hgy');
    lineH = ((t.actualBoundingBoxAscent || st.px * 0.72) + (t.actualBoundingBoxDescent || st.px * 0.2)) * leading;
  }
  const total = lineH * lines.length;
  let maxW = 0;
  lines.forEach((line, i) => {
    const baseline = centerY - total / 2 + lineH * i + asc;
    if (color2 && lines.length > 1) {
      ctx.fillStyle = i === 0 ? color : color2;
      drawLine(ctx, line, x, baseline, st);
    } else if (color2 && line.includes(' ')) {
      const [first, ...rest] = line.split(' ');
      ctx.fillStyle = color;
      drawLine(ctx, first, x, baseline, st);
      ctx.fillStyle = color2;
      const gap = ctx.measureText(' ').width + (st.wordGap ?? 0) + (st.tracking ? st.tracking * st.px * 2 : 0);
      drawLine(ctx, rest.join(' '), x + lineWidth(ctx, first, st) + gap, baseline, st);
    } else {
      drawLine(ctx, line, x, baseline, st);
    }
    const w = lineWidth(ctx, line, st);
    if (w > maxW) maxW = w;
    if (dot && i === lines.length - 1 && /[\p{L}\p{N}]$/u.test(line)) {
      const r = st.px * 0.085;
      ctx.save();
      ctx.fillStyle = dot;
      ctx.beginPath();
      ctx.arc(x + w + st.px * 0.06 + r, baseline - r, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      maxW = Math.max(maxW, w + st.px * 0.06 + r * 2);
    }
  });
  return maxW;
}

/**
 * Hace el logo. `symbolUrl`: el símbolo que dibujó la IA (mark 'symbol'); sin él, un
 * 'symbol' sale como wordmark (vista previa, o si la IA falló).
 */
export async function makeLogo(spec: LogoSpec, symbolUrl?: string | null): Promise<MadeLogo> {
  const def = FONTS[spec.family];
  const dir = DIRECTION_STYLE[spec.direction] ?? DEFAULT_STYLE;
  const ok = await ensureFont(def);
  const px = 180;
  const font = `${def.weight} ${px}px ${ok ? `"${def.family}", ` : ''}${def.fallback}`;
  // Script y display van como lo escribió (nunca en mayúsculas); condensada y stencil en mayúsculas.
  const caseRule: CaseRule = def.caseRule ?? dir.caseRule;
  const tracking = def.tracking ?? (caseRule === 'upper' ? Math.max(dir.tracking, 0.04) : Math.min(dir.tracking, 0.04));
  const text = applyCase(spec.name, caseRule);
  const lines = splitLines(text);
  const dot = dir.dot && def.caseRule !== 'asis' ? spec.accent : null;

  let symbol: HTMLCanvasElement | null = null;
  if (spec.mark === 'symbol' && symbolUrl) {
    try {
      const img = await loadImage(symbolUrl);
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      symbol = trim(c, 0);
    } catch (e) {
      console.warn('[logo] no pude leer el símbolo:', e);
    }
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = font;
  const cursive = spec.family === 'script' || spec.family === 'brush';
  const st: TextStyle = { font, tracking, px, wordGap: cursive ? px * 0.13 : 0 };
  const nameW = Math.max(...lines.map((l) => lineWidth(ctx, l, st))) + (dot ? px * 0.3 : 0);
  const hasFigure = spec.mark === 'monogram' || !!symbol;
  // Con figura, el nombre va más chico a su lado.
  const namePx = hasFigure ? Math.round(px * (lines.length > 1 ? 0.5 : 0.62)) : px;
  const S = Math.round(px * 1.25); // lado de la figura
  canvas.width = Math.ceil((hasFigure ? S + px * 0.4 : 0) + nameW * (namePx / px) + px * 1.2);
  canvas.height = Math.ceil(Math.max(S, px * 1.5 * lines.length) + px);
  const cy = canvas.height / 2;
  let x = px * 0.5;

  if (spec.mark === 'monogram') {
    const top = cy - S / 2;
    const ini = initialsOf(spec.name);
    const shape = dir.shape;
    const outline = shape.endsWith('outline');
    ctx.save();
    ctx.lineWidth = S * 0.05;
    ctx.strokeStyle = spec.accent;
    ctx.fillStyle = spec.accent;
    if (shape.startsWith('circle')) {
      ctx.beginPath();
      ctx.arc(x + S / 2, cy, S / 2 - (outline ? ctx.lineWidth / 2 : 0), 0, Math.PI * 2);
    } else if (shape === 'rounded') {
      roundRect(ctx, x, top, S, S, S * 0.24);
    } else {
      const inset = outline ? ctx.lineWidth / 2 : 0;
      ctx.beginPath();
      ctx.rect(x + inset, top + inset, S - inset * 2, S - inset * 2);
    }
    if (outline) ctx.stroke(); else ctx.fill();
    ctx.restore();
    const iniPx = Math.round(S * (ini.length > 1 ? 0.46 : 0.6));
    const iniFont = `${def.weight} ${iniPx}px ${ok ? `"${def.family}", ` : ''}${def.fallback}`;
    ctx.font = iniFont;
    ctx.fillStyle = outline ? spec.accent : textOn(spec.accent);
    const m = ctx.measureText(ini);
    const asc = m.actualBoundingBoxAscent || iniPx * 0.72;
    const desc = m.actualBoundingBoxDescent || 0;
    ctx.fillText(ini, x + S / 2 - m.width / 2, cy + (asc - desc) / 2);
    x += S + px * 0.32;
  } else if (symbol) {
    const scale = S / Math.max(symbol.width, symbol.height);
    const w = symbol.width * scale;
    const h = symbol.height * scale;
    ctx.drawImage(symbol, x + (S - w) / 2, cy - h / 2, w, h);
    x += S + px * 0.32;
  }

  const nameFont = `${def.weight} ${namePx}px ${ok ? `"${def.family}", ` : ''}${def.fallback}`;
  drawName(ctx, lines, x, cy, { font: nameFont, tracking, px: namePx, wordGap: cursive ? namePx * 0.13 : 0 }, spec.ink, dot && (spec.dotColor ?? dot), spec.ink2, spec.leading);

  const out = trim(canvas);
  return { dataUrl: out.toDataURL('image/png'), width: out.width, height: out.height, spec };
}

/**
 * Altura del logo en la barra según lo ancho que es, en rem ENTEROS (las columnas
 * logo_size* de tenant_settings son integer: 1 rem = 16 px). Escritorio hasta ~320 px
 * de ancho; en el celular 32 px (logos anchos) o 48 px (casi cuadrados): el ancho lo
 * limita LogoDisplay (40vw), que es lo que evita que se encime con los íconos.
 */
export function logoSizes(width: number, height: number): { desktop: number; tablet: number; mobile: number } {
  const a = Math.max(0.5, width / Math.max(1, height));
  const rem = (px: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(px / 16)));
  return {
    desktop: rem(Math.min(64, 320 / a), 2, 4),
    tablet: rem(Math.min(52, 240 / a), 2, 3),
    mobile: a >= 2.2 ? 2 : 3,
  };
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',');
  const type = head.match(/data:([^;]+)/)?.[1] ?? 'image/png';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
