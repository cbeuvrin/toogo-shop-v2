// Foto principal de la portada, a la medida del diseño de la tienda.
//
// Cada diseño recorta la foto principal distinto en computadora, tableta y
// celular (medido con scripts/legibilidad en 1440, 820 y 390 px de ancho, el
// 2026-12-25). Con una sola foto (no tres, para no subir el costo) se pide la
// proporción que deja la zona más pareja que se ve en las tres pantallas, y que
// lo importante quede dentro de esa zona del centro.
//
// A propósito NO importa nada: se prueba sin red.

export type HeroFrame = {
  /** Proporción que se le pide a Gemini (de las que acepta). */
  ratio: string;
  /** % del ancho y del alto, al centro, que se ve en todas las pantallas. */
  safeW: number;
  safeH: number;
};

// Medida (ancho/alto) de la foto principal: computadora / tableta / celular.
// default 2.67/1.6/1.33 · simple_live 2.33/2.34/0.81 · minimal 2.33/2.33/0.78
// fashion 1/0.8/0.8 · fashion_hero 1.23/0.8/0.8 · trendy_fashion 0.67/0.75/0.75
// nature 2/0.87/0.77 · premium_brand 2.29/1.64/0.78 · bauhaus 0.75 · cyber 1.79
// aurora 1.78 · terracota 0.8 · orbita 1 · bazar 0.86/0.76/1.45 · glow 1.24/0.81/1.05
export const HERO_FRAMES: Record<string, HeroFrame> = {
  default: { ratio: '16:9', safeW: 75, safeH: 67 },
  simple_live: { ratio: '4:3', safeW: 61, safeH: 57 },
  minimal: { ratio: '4:3', safeW: 59, safeH: 57 },
  fashion: { ratio: '1:1', safeW: 80, safeH: 100 },
  fashion_hero: { ratio: '1:1', safeW: 80, safeH: 81 },
  trendy_fashion: { ratio: '3:4', safeW: 89, safeH: 100 },
  nature: { ratio: '5:4', safeW: 62, safeH: 62 },
  premium_brand: { ratio: '4:3', safeW: 59, safeH: 58 },
  bauhaus: { ratio: '3:4', safeW: 100, safeH: 100 },
  cyber: { ratio: '16:9', safeW: 100, safeH: 99 },
  aurora: { ratio: '16:9', safeW: 100, safeH: 100 },
  terracota: { ratio: '4:5', safeW: 100, safeH: 100 },
  orbita: { ratio: '1:1', safeW: 100, safeH: 100 },
  bazar: { ratio: '1:1', safeW: 76, safeH: 69 },
  glow: { ratio: '1:1', safeW: 81, safeH: 81 },
};

// Diseño propio u otro que no esté en la lista: proporción media y aire de sobra.
const FALLBACK: HeroFrame = { ratio: '16:9', safeW: 60, safeH: 60 };

// Diseños con el título de la portada ENCIMA de la foto (heroText 'sobre_foto'
// en src/lib/templatesCatalog.ts; mantener en sincronía).
const TITLE_OVER_PHOTO = new Set(['simple_live', 'minimal', 'nature', 'premium_brand']);

const HEX = /^#[0-9a-fA-F]{6}$/;

export function heroFrameFor(templateId: string | null | undefined): HeroFrame {
  return HERO_FRAMES[templateId || 'default'] || FALLBACK;
}

/** '4:3' -> 1.333… */
export function ratioValue(ratio: string): number {
  const [w, h] = ratio.split(':').map(Number);
  return w > 0 && h > 0 ? w / h : 16 / 9;
}

/**
 * Lo que se agrega al prompt de Toogi para la foto principal: proporción,
 * dónde va lo importante, sin textos y con los colores de la tienda.
 */
export function heroPromptSuffix(
  templateId: string | null | undefined,
  colors: { primary?: string | null; secondary?: string | null; background?: string | null } = {},
): string {
  const f = heroFrameFor(templateId);
  const full = f.safeW >= 95 && f.safeH >= 95;
  const palette = [
    colors.primary && HEX.test(colors.primary) ? colors.primary : '',
    colors.secondary && HEX.test(colors.secondary) ? colors.secondary : '',
    colors.background && HEX.test(colors.background) ? `background ${colors.background}` : '',
  ].filter(Boolean);
  return [
    `This is the main photo at the top of an online store's home page. Aspect ratio ${f.ratio}.`,
    full
      ? 'Keep the main subject centered, with a little breathing room around it.'
      : `The page crops this photo differently on computer, tablet and phone: keep the main subject and everything important inside the central ${f.safeW}% of the width and ${f.safeH}% of the height, centered, with calm background around it that can be cut off.`,
    titleNote(templateId),
    'No text, letters, words, prices, logos or watermarks anywhere in the image.',
    palette.length ? `Colors and lighting that harmonize with the store palette: ${palette.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}

function titleNote(templateId: string | null | undefined): string {
  return TITLE_OVER_PHOTO.has(templateId || '')
    ? "The store's title is written over this photo: keep the background simple and not busy, with soft even light, so text on top stays readable."
    : '';
}
