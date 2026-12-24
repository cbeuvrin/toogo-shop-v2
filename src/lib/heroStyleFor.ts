import type { CSSProperties } from 'react';
import { heroFontFamily } from '@/lib/heroFonts';

// Estilos por elemento del hero/pie (hero.styles[key]) que el Estudio o el editor
// guardan. Antes cada diseño armaba su propio objeto con llaves `undefined`, y al
// hacer `{ color: base, ...styleFor(k) }` el undefined borraba el color base
// (títulos del pie azul marino sobre negro). Además, un color elegido para un
// diseño (título blanco sobre foto) quedaba invisible en otro diseño donde el
// título va sobre fondo claro. Este helper resuelve ambas cosas en un solo lugar.

type Rgb = [number, number, number];

function parseColor(c?: string | null): Rgb | null {
  if (!c || typeof c !== 'string') return null;
  const s = c.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255];
  if (s === 'black') return [0, 0, 0];
  if (s.startsWith('#')) {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split('').map((x) => x + x).join('');
    if (h.length === 8) h = h.slice(0, 6);
    if (h.length !== 6) return null;
    const n = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return n.some(Number.isNaN) ? null : (n as Rgb);
  }
  const m = s.match(/^rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (parts.length >= 4 && parts[3] < 0.5) return null; // casi transparente: no sabemos qué hay detrás
    if (parts.length >= 3 && parts.slice(0, 3).every((v) => !Number.isNaN(v))) return parts.slice(0, 3) as Rgb;
  }
  return null;
}

function luminance([r, g, b]: Rgb): number {
  const ch = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function contrastRatio(a?: string | null, b?: string | null): number | null {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return null;
  const l1 = luminance(x);
  const l2 = luminance(y);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Devuelve `color` si se lee sobre `surface`; si no, undefined (el diseño usa su color). */
export function readableOn(color?: string | null, surface?: string | null, min = 2.2): string | undefined {
  if (!color) return undefined;
  const r = contrastRatio(color, surface);
  if (r != null && r < min) return undefined;
  return color;
}

/**
 * Tamaño de letra que respeta el valor elegido en computadora pero se encoge en
 * celular para que un título de 3 líneas no se corte ni se salga del hero.
 */
export function fluidFontSize(px: number): string {
  if (!Number.isFinite(px) || px < 30) return `${px}px`;
  const floor = Math.min(px, 26);
  return `min(${px}px, max(${floor}px, 10.5vw))`;
}

// Sobre foto: contraste mínimo contra negro. Blanco 21, amarillo pastel ~17,
// verde #34D399 ~11; morado #7C3AED ~3 (no pasa).
const PHOTO_MIN_CONTRAST = 7;

const TEXT_KEYS_ON_SURFACE = /^(eyebrow|title|subtitle|message|heroBadge|heroNumber|footer)/;

export interface StyleForOptions {
  /**
   * Fondo liso detrás del texto del hero. 'photo' si el texto va sobre una foto
   * oscurecida: ahí solo se respetan colores claros (blanco, pasteles); uno oscuro
   * o saturado (p. ej. morado #6D28D9) no se lee y el diseño usa su blanco.
   */
  heroSurface?: string | null;
  /** Fondo del pie de página. */
  footerSurface?: string | null;
  /**
   * Color propio del diseño para los textos del hero cuando no hay uno guardado
   * (el de sus clases, p. ej. text-gray-900). Si no se lee sobre `heroSurface`
   * (el vendedor oscureció la portada), esos textos pasan a negro o blanco. Si se
   * lee, no se toca nada y el diseño se ve como siempre.
   */
  heroInk?: string;
}

/** Negro o blanco, el que mejor se lea sobre `surface`. */
export function inkOn(surface?: string | null): '#111111' | '#FFFFFF' {
  const dark = contrastRatio('#111111', surface) ?? 21;
  const light = contrastRatio('#FFFFFF', surface) ?? 0;
  return dark >= light ? '#111111' : '#FFFFFF';
}

// El color propio del diseño debe leerse como texto grande (3:1).
const DESIGN_INK_MIN_CONTRAST = 3;

export type StyleFor = (k: string) => CSSProperties;

export function makeStyleFor(els: any, opts: StyleForOptions = {}): StyleFor {
  return (k: string) => {
    const e = els?.[k] || {};
    const st: CSSProperties = {};
    if (e.fontFamily) {
      const ff = heroFontFamily(e.fontFamily);
      if (ff) st.fontFamily = ff;
    }
    const size = Number(e.fontSize);
    if (e.fontSize && Number.isFinite(size) && size > 0) st.fontSize = fluidFontSize(size);
    if (e.bgColor) st.backgroundColor = e.bgColor;
    if (e.color) {
      let color: string | undefined = e.color;
      if (e.bgColor) {
        // Botón con fondo propio: el texto tiene que leerse sobre ese fondo.
        color = readableOn(color, e.bgColor);
      } else if (TEXT_KEYS_ON_SURFACE.test(k)) {
        const surface = k.startsWith('footer') ? opts.footerSurface : opts.heroSurface;
        color = surface === 'photo' ? readableOn(color, '#000000', PHOTO_MIN_CONTRAST) : readableOn(color, surface);
      }
      if (color) st.color = color;
    }
    const surface = opts.heroSurface;
    if (!st.color && !e.bgColor && opts.heroInk && surface && surface !== 'photo'
      && TEXT_KEYS_ON_SURFACE.test(k) && !k.startsWith('footer')
      && !readableOn(opts.heroInk, surface, DESIGN_INK_MIN_CONTRAST)) {
      st.color = inkOn(surface);
    }
    return st;
  };
}
