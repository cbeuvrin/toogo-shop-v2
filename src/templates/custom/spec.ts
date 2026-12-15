// Plantilla propia ("Mis plantillas"): en vez de código, una receta en JSON que
// Toogi arma platicando y que CustomTemplate pinta con bloques ya probados.
// Este módulo es la única fuente de verdad de la forma de la receta en el
// front; la función template-designer la valida igual del lado del servidor.

export const SPEC_VERSION = 1 as const;

export type HeaderStyle = 'clasico' | 'centrado' | 'minimal';
export type HeroVariant = 'banner' | 'dividido' | 'texto' | 'editorial';
export type CategoriesVariant = 'chips' | 'tarjetas' | 'lista';
export type ProductsVariant = 'rejilla' | 'carrusel' | 'destacado';
export type ProductsSource = 'todos' | 'destacados' | 'nuevos' | 'categoria';
export type Radius = 'recto' | 'suave' | 'redondo';
export type FooterStyle = 'simple' | 'completo';
export type Align = 'izquierda' | 'centro';
export type Height = 'bajo' | 'medio' | 'alto';
export type BenefitIcon = 'envio' | 'pago' | 'calidad' | 'soporte' | 'regalo' | 'estrella';

export interface SpecTheme {
  primary: string;
  secondary: string;
  background: string;
  navbar: string;
  text: string;
  /** Tokens de HERO_FONT_OPTIONS (montserrat, playfair, bebas…). */
  headingFont: string;
  bodyFont: string;
  radius: Radius;
}

export interface SpecHeader {
  style: HeaderStyle;
  sticky: boolean;
  showSearch: boolean;
  showCategories: boolean;
}

export interface SpecFooter {
  style: FooterStyle;
  bg: string | null;
  text: string | null;
  note: string;
}

export interface BenefitItem { icon: BenefitIcon; title: string; text: string }

export type SpecSection =
  | { id: string; type: 'anuncio'; text: string; bg: string | null }
  | { id: string; type: 'hero'; variant: HeroVariant; title: string; subtitle: string; cta: string; align: Align; height: Height; overlay: boolean; bg: string | null }
  | { id: string; type: 'categorias'; variant: CategoriesVariant; title: string }
  | { id: string; type: 'productos'; variant: ProductsVariant; source: ProductsSource; categoria: string | null; title: string; columns: 2 | 3 | 4; limit: number }
  | { id: string; type: 'banner'; slot: number; height: Height }
  | { id: string; type: 'texto'; title: string; body: string; align: Align; bg: string | null }
  | { id: string; type: 'beneficios'; items: BenefitItem[]; bg: string | null }
  | { id: string; type: 'testimonios'; title: string }
  | { id: string; type: 'cinta'; text: string }
  | { id: string; type: 'contacto' };

export type SectionType = SpecSection['type'];

export interface TemplateSpec {
  version: typeof SPEC_VERSION;
  theme: SpecTheme;
  header: SpecHeader;
  sections: SpecSection[];
  footer: SpecFooter;
}

export const SECTION_TYPES: SectionType[] = ['anuncio', 'hero', 'categorias', 'productos', 'banner', 'texto', 'beneficios', 'testimonios', 'cinta', 'contacto'];
export const FONT_TOKENS = ['default', 'sans', 'serif', 'mono', 'poppins', 'montserrat', 'oswald', 'bebas', 'playfair', 'lobster'];
const BENEFIT_ICONS: BenefitIcon[] = ['envio', 'pago', 'calidad', 'soporte', 'regalo', 'estrella'];

export const SECTION_LABEL: Record<SectionType, string> = {
  anuncio: 'Barra de anuncio',
  hero: 'Portada',
  categorias: 'Categorías',
  productos: 'Productos',
  banner: 'Banner',
  texto: 'Texto',
  beneficios: 'Beneficios',
  testimonios: 'Testimonios',
  cinta: 'Cinta',
  contacto: 'Contacto',
};

let seq = 0;
export const newSectionId = (type: string) => `${type}-${Date.now().toString(36)}${(seq++).toString(36)}`;

export const DEFAULT_SPEC: TemplateSpec = {
  version: SPEC_VERSION,
  theme: {
    primary: '#111111',
    secondary: '#E7E5E4',
    background: '#FFFFFF',
    navbar: '#FFFFFF',
    text: '#111827',
    headingFont: 'montserrat',
    bodyFont: 'sans',
    radius: 'suave',
  },
  header: { style: 'clasico', sticky: true, showSearch: true, showCategories: true },
  sections: [
    { id: 'hero-1', type: 'hero', variant: 'banner', title: 'Bienvenido a tu tienda', subtitle: 'Lo que vendes, con tu propio estilo.', cta: 'Ver catálogo', align: 'izquierda', height: 'medio', overlay: true, bg: null },
    { id: 'cat-1', type: 'categorias', variant: 'chips', title: 'Explora' },
    { id: 'prod-1', type: 'productos', variant: 'rejilla', source: 'todos', categoria: null, title: 'Nuestros productos', columns: 3, limit: 8 },
    { id: 'ben-1', type: 'beneficios', bg: null, items: [
      { icon: 'envio', title: 'Envíos a todo México', text: 'Rápidos y con seguimiento.' },
      { icon: 'pago', title: 'Pago seguro', text: 'Tarjeta, transferencia o WhatsApp.' },
      { icon: 'soporte', title: 'Atención personal', text: 'Te respondemos en minutos.' },
    ] },
    { id: 'contact-1', type: 'contacto' },
  ],
  footer: { style: 'simple', bg: null, text: null, note: '' },
};

// ---------- utilidades de color (sin depender del Estudio) ----------

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v.trim());
const hex6 = (v: string) => {
  const h = v.trim();
  return h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`.toUpperCase() : h.toUpperCase();
};

export function luminanceOf(hex: string): number {
  const h = hex6(hex).slice(1);
  const c = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Texto que se lee sobre un fondo: casi negro en claros, blanco en oscuros. */
export const readableOn = (bg: string) => (luminanceOf(bg) > 0.5 ? '#111827' : '#FFFFFF');

/** Mezcla de dos colores (0 = a, 1 = b). */
export function mixHex(a: string, b: string, t: number): string {
  const pa = hex6(a).slice(1), pb = hex6(b).slice(1);
  const ch = (i: number) => Math.round(parseInt(pa.slice(i, i + 2), 16) * (1 - t) + parseInt(pb.slice(i, i + 2), 16) * t);
  return `#${[0, 2, 4].map((i) => ch(i).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

// ---------- normalización ----------

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
const str = (v: unknown, fallback = '', max = 600) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const color = (v: unknown, fallback: string) => (isHex(v) ? hex6(v) : fallback);
const colorOrNull = (v: unknown) => (isHex(v) ? hex6(v) : null);
const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === 'number' ? Math.round(v) : typeof v === 'string' ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

function normalizeSection(raw: unknown, index: number): SpecSection | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const type = pick(r.type, SECTION_TYPES, 'texto' as SectionType);
  if (!SECTION_TYPES.includes(r.type as SectionType)) return null;
  const id = str(r.id, '', 60) || `${type}-${index}`;
  switch (type) {
    case 'anuncio':
      return { id, type, text: str(r.text, 'Envíos a todo México', 160), bg: colorOrNull(r.bg) };
    case 'hero':
      return {
        id, type,
        variant: pick(r.variant, ['banner', 'dividido', 'texto', 'editorial'] as const, 'banner'),
        title: str(r.title, 'Bienvenido', 120),
        subtitle: str(r.subtitle, '', 240),
        cta: str(r.cta, 'Ver catálogo', 40),
        align: pick(r.align, ['izquierda', 'centro'] as const, 'izquierda'),
        height: pick(r.height, ['bajo', 'medio', 'alto'] as const, 'medio'),
        overlay: bool(r.overlay, true),
        bg: colorOrNull(r.bg),
      };
    case 'categorias':
      return { id, type, variant: pick(r.variant, ['chips', 'tarjetas', 'lista'] as const, 'chips'), title: str(r.title, 'Categorías', 80) };
    case 'productos':
      return {
        id, type,
        variant: pick(r.variant, ['rejilla', 'carrusel', 'destacado'] as const, 'rejilla'),
        source: pick(r.source, ['todos', 'destacados', 'nuevos', 'categoria'] as const, 'todos'),
        categoria: typeof r.categoria === 'string' && r.categoria.trim() ? r.categoria.slice(0, 80) : null,
        title: str(r.title, 'Productos', 80),
        columns: int(r.columns, 2, 4, 3) as 2 | 3 | 4,
        limit: int(r.limit, 1, 24, 8),
      };
    case 'banner':
      return { id, type, slot: int(r.slot, 0, 5, 0), height: pick(r.height, ['bajo', 'medio', 'alto'] as const, 'medio') };
    case 'texto':
      return { id, type, title: str(r.title, '', 120), body: str(r.body, '', 1200), align: pick(r.align, ['izquierda', 'centro'] as const, 'centro'), bg: colorOrNull(r.bg) };
    case 'beneficios': {
      const items = Array.isArray(r.items) ? r.items : [];
      return {
        id, type, bg: colorOrNull(r.bg),
        items: items.slice(0, 6).map((it) => {
          const o = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
          return { icon: pick(o.icon, BENEFIT_ICONS, 'estrella'), title: str(o.title, 'Beneficio', 60), text: str(o.text, '', 160) };
        }),
      };
    }
    case 'testimonios':
      return { id, type, title: str(r.title, 'Lo que dicen nuestros clientes', 80) };
    case 'cinta':
      return { id, type, text: str(r.text, 'Hecho con cariño', 160) };
    case 'contacto':
      return { id, type };
  }
  return null;
}

/** Rellena faltantes, descarta lo desconocido y acota valores. Nunca lanza. */
export function normalizeSpec(input: unknown): TemplateSpec {
  const r = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const t = (r.theme && typeof r.theme === 'object' ? r.theme : {}) as Record<string, unknown>;
  const h = (r.header && typeof r.header === 'object' ? r.header : {}) as Record<string, unknown>;
  const f = (r.footer && typeof r.footer === 'object' ? r.footer : {}) as Record<string, unknown>;
  const d = DEFAULT_SPEC;
  const sectionsRaw = Array.isArray(r.sections) ? r.sections : d.sections;
  const seen = new Set<string>();
  const sections: SpecSection[] = [];
  sectionsRaw.slice(0, 14).forEach((s, i) => {
    const n = normalizeSection(s, i);
    if (!n) return;
    if (seen.has(n.id)) n.id = `${n.id}-${i}`;
    seen.add(n.id);
    sections.push(n);
  });
  return {
    version: SPEC_VERSION,
    theme: {
      primary: color(t.primary, d.theme.primary),
      secondary: color(t.secondary, d.theme.secondary),
      background: color(t.background, d.theme.background),
      navbar: color(t.navbar, d.theme.navbar),
      text: color(t.text, d.theme.text),
      headingFont: pick(t.headingFont, FONT_TOKENS, d.theme.headingFont),
      bodyFont: pick(t.bodyFont, FONT_TOKENS, d.theme.bodyFont),
      radius: pick(t.radius, ['recto', 'suave', 'redondo'] as const, d.theme.radius),
    },
    header: {
      style: pick(h.style, ['clasico', 'centrado', 'minimal'] as const, d.header.style),
      sticky: bool(h.sticky, d.header.sticky),
      showSearch: bool(h.showSearch, d.header.showSearch),
      showCategories: bool(h.showCategories, d.header.showCategories),
    },
    sections: sections.length ? sections : d.sections,
    footer: {
      style: pick(f.style, ['simple', 'completo'] as const, d.footer.style),
      bg: colorOrNull(f.bg),
      text: colorOrNull(f.text),
      note: str(f.note, '', 200),
    },
  };
}

/** Etiquetas cortas de las secciones, para las tarjetas de "Mis plantillas". */
export const specSummary = (spec: TemplateSpec): string[] => spec.sections.map((s) => SECTION_LABEL[s.type]);

export const specKey = (spec: TemplateSpec) => JSON.stringify(spec);
