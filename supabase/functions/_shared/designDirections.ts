// Director creativo del Estudio (Etapa B del motor de diseño).
//
// Con lo que el vendedor ya contó (idea, nombre, estilo, productos) la IA arma un
// brief de marca y 3 direcciones creativas distintas. Cada dirección sale de un
// catálogo de 10 y se traduce a lo que la tienda sabe pintar hoy: diseño, paleta,
// letra del título y textos de portada, más el concepto de logo y la dirección
// fotográfica que usa ai-quick-setup al crear la tienda.
//
// Todo lo que devuelve la IA se revisa aquí (ids permitidos, colores válidos,
// contraste, direcciones y diseños sin repetir); lo que no pasa se corrige o se
// descarta, y si no queda nada el Estudio usa su motor local de siempre.

import {
  BANNED_PHRASES, LOGO_LAYOUTS, LOGO_MARKS, TYPE_FAMILIES, type LogoLayout, type LogoMark,
} from './creativeDirection.ts';

export interface DirectionDef {
  id: string;
  label: string;
  hint: string;
  templates: string[];
  fonts: string[];
  palette: string;
  /** Colores principales con personalidad, para cuando la IA manda puro negro/gris. */
  accents: string[];
  dark?: boolean;
}

// Diseños de la tienda que existen hoy y letras del título (tokens de heroFonts).
export const DIRECTIONS: DirectionDef[] = [
  { id: 'minimalista', label: 'Minimalista contemporánea', hint: 'mucho aire, pocos elementos, foco en el producto',
    templates: ['minimal', 'aurora', 'fashion_hero', 'default'], fonts: ['montserrat', 'sans', 'poppins'], palette: 'neutros con un solo acento', accents: ['#1E3A5F', '#B45309', '#0F766E'] },
  { id: 'editorial', label: 'Editorial de moda', hint: 'como portada de revista, tipografía grande y contraste',
    templates: ['bazar', 'fashion', 'bauhaus', 'fashion_hero', 'orbita'], fonts: ['bebas', 'playfair', 'oswald'], palette: 'blanco y negro con un color fuerte', accents: ['#E63946', '#1D4ED8', '#C2410C'] },
  { id: 'lujo', label: 'Lujo y sofisticación', hint: 'serif elegante, tonos profundos, detalles dorados o metálicos',
    templates: ['trendy_fashion', 'aurora', 'premium_brand', 'minimal'], fonts: ['playfair', 'serif'], palette: 'tonos profundos (negro, vino, verde botella, azul noche) con dorado o crema', accents: ['#5B2333', '#1F3A2E', '#7C2D12'] },
  { id: 'urbana', label: 'Urbana y streetwear', hint: 'energía de calle, títulos condensados, actitud',
    templates: ['bazar', 'simple_live', 'fashion', 'cyber', 'orbita'], fonts: ['oswald', 'bebas'], palette: 'colores intensos o negro con acento ácido', accents: ['#F43F5E', '#65A30D', '#EA580C'] },
  { id: 'artesanal', label: 'Artesanal y orgánica', hint: 'cálida y hecha a mano, solo si el negocio es de verdad artesanal',
    templates: ['terracota', 'nature', 'trendy_fashion', 'default'], fonts: ['playfair', 'serif', 'montserrat'], palette: 'tierras, barro, crema', accents: ['#8B5E3C', '#4D6B3C', '#B45309'] },
  { id: 'colorida', label: 'Colorida y juvenil', hint: 'alegre, colores vivos, cercana',
    templates: ['glow', 'orbita', 'default', 'simple_live', 'bauhaus'], fonts: ['fraunces', 'poppins', 'lobster', 'bebas'], palette: '2 colores vivos que contrasten (rosa, amarillo, naranja, azul, violeta)', accents: ['#DB2777', '#7C3AED', '#EA580C', '#0284C7'] },
  { id: 'tech', label: 'Tecnológica y futurista', hint: 'fondo oscuro, neón, precisión',
    templates: ['cyber'], fonts: ['oswald', 'montserrat', 'mono'], palette: 'fondo casi negro con neón (cian, lima, magenta)', accents: ['#22D3EE', '#A3E635', '#E879F9'], dark: true },
  { id: 'comercial', label: 'Comercial y promocional', hint: 'ofertas claras, botones grandes, vende rápido',
    templates: ['default', 'orbita', 'simple_live', 'premium_brand'], fonts: ['poppins', 'montserrat', 'oswald'], palette: 'un color fuerte de marca + amarillo o rojo para ofertas', accents: ['#DC2626', '#2563EB', '#EA580C'] },
  { id: 'retro', label: 'Retro y vintage', hint: 'nostalgia, letras con carácter, colores lavados',
    templates: ['bazar', 'bauhaus', 'trendy_fashion', 'default'], fonts: ['lobster', 'serif', 'bebas'], palette: 'mostaza, naranja quemado, verde azulado, crema', accents: ['#C2410C', '#A16207', '#0F766E'] },
  { id: 'corporativa', label: 'Corporativa moderna', hint: 'confiable, ordenada, profesional',
    templates: ['default', 'minimal', 'fashion_hero'], fonts: ['montserrat', 'sans', 'poppins'], palette: 'azul o verde profundo con gris claro', accents: ['#1D4ED8', '#047857', '#0E7490'] },
];

const DIRECTION_IDS = DIRECTIONS.map((d) => d.id);

// Estilo elegido en la entrevista del Estudio → dirección del catálogo que le corresponde.
export const STYLE_TO_DIRECTION: Record<string, string> = {
  Minimalista: 'minimalista', Elegante: 'lujo', Divertido: 'colorida', Natural: 'artesanal', Atrevido: 'urbana', Editorial: 'editorial',
};
const byId = (id: string) => DIRECTIONS.find((d) => d.id === id);

export interface DirectionInput {
  idea: string;
  storeName: string;
  style?: string | null;
  productTitles?: string[];
  logoColors?: string[];
  /** Direcciones ya mostradas (para «otro diseño»). */
  exclude?: string[];
  /** Diseño de la propuesta que se reemplaza (para que la nueva no lo repita). */
  excludeTemplates?: string[];
  /** Colores principales ya mostrados: la dirección nueva usa otro. */
  avoidColors?: string[];
  count: 1 | 3;
}

export interface StudioDirection {
  direction: string;
  directionLabel: string;
  name: string;
  rationale: string;
  templateId: string;
  font: string;
  colors: { primary: string; secondary: string; background: string; navbar: string };
  heroTitleColor: string;
  heroTitle: string;
  heroMessage: string;
  logo: { mark: LogoMark; layout: LogoLayout; concept: string; typography: string; reason: string };
  photo: { setting: string; lighting: string; mood: string; composition: string; banner_scene: string };
}

export interface StudioBrandBrief { audience: string; personality: string[]; positioning: string; tone: string }

function shuffled<T>(list: readonly T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Tipos de logo por dirección, sin repetirse entre las 3, para que no salgan iguales. */
export function logoSlots(count: number, rand: () => number = Math.random) {
  const marks = shuffled(LOGO_MARKS, rand);
  const fams = shuffled(TYPE_FAMILIES, rand);
  return Array.from({ length: count }, (_, i) => ({
    marks: [marks[(i * 2) % marks.length], marks[(i * 2 + 1) % marks.length]],
    families: [fams[(i * 2) % fams.length], fams[(i * 2 + 1) % fams.length]],
  }));
}

export function buildDirectionsPrompt(input: DirectionInput, rand: () => number = Math.random): string {
  const allowed = DIRECTIONS.filter((d) => !(input.exclude ?? []).includes(d.id));
  const slots = logoSlots(input.count, rand);
  const products = (input.productTitles ?? []).slice(0, 20).join('; ');
  return `Eres director creativo y especialista en branding. Diseñas la identidad de una tienda en línea mexicana a partir de lo que el vendedor contó en una plática. No le haces preguntas: decides con lo que hay.

NEGOCIO: "${input.idea}"
NOMBRE DE LA TIENDA: "${input.storeName}"
${products ? `SUS PRODUCTOS: ${products}\n` : ''}${input.style ? `PREFERENCIA DE AMBIENTE QUE ELIGIÓ: ${input.style} (pista, no obligación).\n` : ''}${input.logoColors?.length ? `YA TIENE LOGO con estos colores: ${input.logoColors.join(', ')}. Al menos una dirección debe usarlos como paleta.\n` : ''}
1) Escribe el brief de marca: público (concreto), 3 adjetivos de personalidad, posicionamiento (en qué se distingue) y tono de comunicación.

2) Propón ${input.count === 3 ? '3 direcciones creativas MUY distintas entre sí (no la misma idea con otro color)' : '1 dirección creativa nueva'}, cada una de una dirección distinta de este catálogo:
${allowed.map((d) => `- ${d.id}: ${d.label} — ${d.hint}. Diseños: ${shuffled(d.templates.filter((t) => !(input.excludeTemplates ?? []).includes(t)), rand).join(', ') || d.templates.join(', ')}. Letras: ${d.fonts.join(', ')}. Paleta típica: ${d.palette}.`).join('\n')}
${input.count === 3 ? `La primera debe ser la que mejor le queda a este negocio; las otras dos, alternativas que también tengan sentido pero con otra personalidad.${input.style && STYLE_TO_DIRECTION[input.style] && !(input.exclude ?? []).includes(STYLE_TO_DIRECTION[input.style]) ? ` Una de las 3 TIENE que ser "${STYLE_TO_DIRECTION[input.style]}", porque es el ambiente que eligió el vendedor (ponla primera si le queda al negocio).` : ''}` : ''}
${input.avoidColors?.length ? `El color principal NO puede parecerse a estos, que ya vio: ${input.avoidColors.join(', ')}.\n` : ''}PALETAS: cada dirección con una paleta claramente distinta. Máximo UNA puede tener negro, gris o azul marino como color principal; las demás llevan un color con personalidad acorde a su dirección (terracota, verde botella, violeta, coral, mostaza, cobalto, rosa, vino…).
No uses "artesanal" salvo que el negocio sea de verdad hecho a mano o el vendedor lo haya elegido como ambiente. NO INVENTES productos, ingredientes, usos ni detalles que el vendedor no dijo: si la descripción es general (p. ej. "productos naturales"), habla de su giro en general, sin suponer que es cosmética, piel, comida u otra cosa.

Para cada dirección:
- direction: id del catálogo. templateId: uno de los diseños de esa dirección (no repitas diseño entre direcciones). font: una de sus letras.
- name: nombre corto y evocador de la propuesta (2-3 palabras, p. ej. "Tinta violeta").
- rationale: una frase para el vendedor, en tú, de por qué le queda a su marca.
- colors: primary, secondary, background en hex #RRGGBB. background claro (salvo la dirección tech, que va casi negro). El primary debe leerse sobre el background.
- heroTitle: título de portada con el tono de la marca, concreto, máximo 6 palabras, usa \\n para cortar en 2 o 3 líneas. heroMessage: una frase.
- logo: ${slots.map((s, i) => `dirección ${i + 1} → mark uno de [${s.marks.join(', ')}], letra a partir de [${s.families.join(' / ')}]`).join('; ')}. layout: horizontal, vertical o solo_texto (solo_texto únicamente con wordmark). concept: la idea del logo en una frase; PROHIBIDO hojas, flores, ramas, brotes o plantas salvo que venda plantas o flores. typography: descripción de la letra del nombre. reason: por qué le queda.
- photo: setting, lighting, mood, composition y banner_scene (escena concreta del banner con sus productos). Que cada dirección tenga una fotografía distinta.

Prohibido en los textos: ${BANNED_PHRASES.map((p) => `"${p}"`).join(', ')}.

RESPONDE SOLO ESTE JSON:
{
  "brief": {"audience": "string", "personality": ["adj", "adj", "adj"], "positioning": "string", "tone": "string"},
  "directions": [
    {"direction": "id", "templateId": "id", "font": "token", "name": "string", "rationale": "string",
     "colors": {"primary": "#RRGGBB", "secondary": "#RRGGBB", "background": "#RRGGBB"},
     "heroTitle": "string", "heroMessage": "string",
     "logo": {"mark": "string", "layout": "string", "concept": "string", "typography": "string", "reason": "string"},
     "photo": {"setting": "string", "lighting": "string", "mood": "string", "composition": "string", "banner_scene": "string"}}
  ]
}`;
}

// ── Revisión de lo que devuelve la IA ───────────────────────────────────────────
const HEX = /^#[0-9a-fA-F]{6}$/;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
function mix(hex: string, withHex: string, amount: number): string {
  const a = rgb(hex);
  const b = rgb(withHex);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const DARK_BG = '#0F0F14';

/** Negro, gris o casi gris: sin color propio. */
export function isNeutral(hex: string): boolean {
  const [r, g, b] = rgb(hex);
  return Math.max(r, g, b) - Math.min(r, g, b) < 40;
}

/** Texto sin frases prohibidas; si queda vacío, null. */
function cleanCopy(text: string): string | null {
  const low = text.toLowerCase();
  if (!text || BANNED_PHRASES.some((p) => low.includes(p))) return null;
  return text;
}

export function sanitizeDirection(raw: any, used: { directions: Set<string>; templates: Set<string> }): StudioDirection | null {
  const def = byId(raw?.direction);
  if (!def || used.directions.has(def.id)) return null;
  let templateId = def.templates.includes(raw?.templateId) ? raw.templateId : def.templates.find((t) => !used.templates.has(t));
  if (!templateId || used.templates.has(templateId)) templateId = def.templates.find((t) => !used.templates.has(t));
  if (!templateId) return null;
  const font = def.fonts.includes(raw?.font) ? raw.font : def.fonts[0];

  let primary = HEX.test(raw?.colors?.primary ?? '') ? raw.colors.primary.toUpperCase() : null;
  let secondary = HEX.test(raw?.colors?.secondary ?? '') ? raw.colors.secondary.toUpperCase() : null;
  let background = HEX.test(raw?.colors?.background ?? '') ? raw.colors.background.toUpperCase() : null;
  if (!primary) return null;
  secondary = secondary ?? mix(primary, '#FFFFFF', 0.75);
  const isCyber = templateId === 'cyber';
  // Fondo oscuro solo en Cyber (en los demás diseños el nombre de la tienda queda oscuro sobre oscuro).
  if (isCyber) background = background && luminance(background) < 0.05 ? background : DARK_BG;
  else if (!background || luminance(background) < 0.6) background = mix(primary, '#FFFFFF', 0.94);
  // El color principal (botones, acentos) tiene que verse sobre el fondo.
  for (let i = 0; i < 8 && contrast(primary, background) < 3; i++) {
    primary = isCyber ? mix(primary, '#FFFFFF', 0.2) : mix(primary, '#000000', 0.2);
  }
  const navbar = isCyber ? background : luminance(background) > 0.9 ? background : '#FFFFFF';
  const heroTitleColor = isCyber || templateId === 'premium_brand'
    ? '#FFFFFF'
    : contrast(primary, background) >= 4.5 ? primary : '#111111';

  const heroTitle = cleanCopy(str(raw?.heroTitle, 80).replace(/\\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean).join('\n'));
  const heroMessage = cleanCopy(str(raw?.heroMessage, 160));
  if (!heroTitle || !heroMessage) return null;

  const mark: LogoMark = LOGO_MARKS.includes(raw?.logo?.mark) ? raw.logo.mark : 'wordmark';
  let layout: LogoLayout = LOGO_LAYOUTS.includes(raw?.logo?.layout) ? raw.logo.layout : 'horizontal';
  if (mark === 'wordmark') layout = 'solo_texto';
  if (layout === 'solo_texto' && mark !== 'wordmark') layout = 'horizontal';

  used.directions.add(def.id);
  used.templates.add(templateId);
  return {
    direction: def.id,
    directionLabel: def.label,
    name: str(raw?.name, 40) || def.label,
    rationale: str(raw?.rationale, 200),
    templateId,
    font,
    colors: { primary, secondary, background, navbar },
    heroTitleColor,
    heroTitle,
    heroMessage,
    logo: { mark, layout, concept: str(raw?.logo?.concept, 240), typography: str(raw?.logo?.typography, 160), reason: str(raw?.logo?.reason, 240) },
    photo: {
      setting: str(raw?.photo?.setting, 200), lighting: str(raw?.photo?.lighting, 160), mood: str(raw?.photo?.mood, 160),
      composition: str(raw?.photo?.composition, 160), banner_scene: str(raw?.photo?.banner_scene, 300),
    },
  };
}

/** Distancia simple entre dos colores (0-441). */
export function colorDistance(a: string, b: string): number {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** Cambia el color principal de una dirección (y lo que depende de él). */
function recolor(d: StudioDirection, primary: string): StudioDirection {
  const background = mix(primary, '#FFFFFF', 0.95);
  const navbar = luminance(background) > 0.9 ? background : '#FFFFFF';
  const heroTitleColor = d.templateId === 'premium_brand' ? '#FFFFFF' : contrast(primary, background) >= 4.5 ? primary : '#111111';
  return { ...d, colors: { primary, secondary: isNeutral(d.colors.secondary) ? mix(primary, '#FFFFFF', 0.7) : d.colors.secondary, background, navbar }, heroTitleColor };
}

export function sanitizeDirections(raw: any, exclude: string[] = [], excludeTemplates: string[] = [], avoidColors: string[] = []): { brief: StudioBrandBrief; directions: StudioDirection[] } {
  const used = { directions: new Set<string>(exclude.filter((d) => DIRECTION_IDS.includes(d))), templates: new Set<string>(excludeTemplates) };
  const list = Array.isArray(raw?.directions) ? raw.directions.slice(0, 3) : [];
  const directions = list.map((d: any) => sanitizeDirection(d, used)).filter(Boolean) as StudioDirection[];
  // Máximo una propuesta en negro/gris: a las demás se les da un color de su dirección.
  let neutrals = 0;
  for (let i = 0; i < directions.length; i++) {
    const d = directions[i];
    if (d.templateId === 'cyber' || !isNeutral(d.colors.primary)) continue;
    neutrals += 1;
    if (neutrals === 1) continue;
    const accent = byId(d.direction)?.accents[0];
    if (accent) directions[i] = recolor(d, accent);
  }
  // Ni entre ellas ni con lo que ya vio: un color casi igual se cambia por uno de su dirección.
  const seen = avoidColors.filter((c) => HEX.test(c));
  for (let i = 0; i < directions.length; i++) {
    const d = directions[i];
    if (d.templateId !== 'cyber' && seen.some((c) => colorDistance(c, d.colors.primary) < 40)) {
      const accent = byId(d.direction)?.accents.find((a) => !seen.some((c) => colorDistance(c, a) < 40));
      if (accent) directions[i] = recolor(d, accent);
    }
    seen.push(directions[i].colors.primary);
  }
  return {
    brief: {
      audience: str(raw?.brief?.audience, 240),
      personality: Array.isArray(raw?.brief?.personality) ? raw.brief.personality.map((p: unknown) => str(p, 30)).filter(Boolean).slice(0, 3) : [],
      positioning: str(raw?.brief?.positioning, 240),
      tone: str(raw?.brief?.tone, 120),
    },
    directions,
  };
}
