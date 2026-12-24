import { luminance, mixColors } from './designEngine';
import { announcementColors } from './studioCreate';
import type { DesignProposal } from './types';
import type { TemplateSpec } from '@/templates/custom/spec';

// Arma, a partir de una propuesta, el mismo objeto que useToogoStore entrega a
// las plantillas — así la vista previa del Estudio usa las plantillas REALES
// sin que exista todavía una tienda en la base de datos.

export interface PreviewPayload {
  proposal: DesignProposal;
  storeName: string;
  logoDataUrl: string | null;
  /** Logo hecho en el Estudio: alto en la barra (rem) según lo ancho que es. */
  logoSize?: { desktop: number; tablet: number; mobile: number } | null;
}

// Se codifican también ( ) ' porque algunas plantillas usan la imagen en un
// background-image: url(...) sin comillas.
const svgUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/'/g, '%27')}`;

function productImage(p: DesignProposal, index: number): string {
  const { primary, secondary } = p.colors;
  const a = mixColors(primary, '#FFFFFF', 0.55 + (index % 2) * 0.15);
  const b = mixColors(secondary, '#FFFFFF', 0.25);
  const cx = 200 + (index * 137) % 400;
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
  <rect width="800" height="1000" fill="url(#g)"/>
  <circle cx="${cx}" cy="260" r="220" fill="#FFFFFF" fill-opacity="0.18"/>
  <circle cx="${800 - cx}" cy="820" r="260" fill="#FFFFFF" fill-opacity="0.12"/>
  <text x="400" y="430" font-size="240" text-anchor="middle" dominant-baseline="middle">${p.emoji}</text>
</svg>`);
}

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Plantillas que meten el banner en su propia caja (panel, cuadro o forma) y no
// detrás del título: ahí la imagen se recorta al centro, así que el dibujo va
// centrado. En las demás el título va encima a la izquierda y el dibujo, a la
// derecha.
const CENTERED_BANNER = new Set(['bauhaus', 'fashion', 'fashion_hero', 'trendy_fashion', 'cyber', 'aurora', 'terracota', 'orbita', 'bazar', 'glow']);

// Hero de las plantillas con el título encima de la imagen. En celular la caja
// es angosta y el texto ocupa casi todo el ancho, así que el dibujo de la
// derecha quedaba cortado o encima del texto. Para estas el banner principal
// cambia según la forma de la caja: ancha (compu) se ve igual que siempre;
// angosta (celular) usa `narrow`, pensado en un lienzo de 800×1000 pegado
// arriba. `ratio` es la proporción ancho/alto por debajo de la cual la caja
// cuenta como angosta.
type NarrowHero = { ratio: string; art: (emoji: string, light: (o: number) => string, shade: string) => string };
const NARROW_HERO: Record<string, NarrowHero> = {
  // El texto va abajo: el dibujo sube y se centra en la parte libre.
  nature: {
    ratio: '3/2',
    art: (e, light, shade) => `<circle cx="400" cy="200" r="190" ${light(0.22)}/>
    <circle cx="620" cy="80" r="80" ${light(0.16)}/>
    <circle cx="120" cy="860" r="220" ${shade}/>
    <text x="400" y="215" font-size="230" text-anchor="middle" dominant-baseline="middle">${e}</text>`,
  },
  // El texto va centrado a lo alto: el dibujo, chico, en la esquina de arriba.
  premium_brand: {
    ratio: '3/2',
    art: (e, light, shade) => `<circle cx="640" cy="112" r="88" ${light(0.22)}/>
    <circle cx="120" cy="880" r="220" ${shade}/>
    <text x="640" y="128" font-size="118" text-anchor="middle" dominant-baseline="middle">${e}</text>`,
  },
  // El texto llena la caja: solo el fondo suave, sin dibujo que estorbe.
  simple_live: {
    ratio: '3/2',
    art: (_e, light, shade) => `<circle cx="640" cy="160" r="230" ${light(0.22)}/>
    <circle cx="720" cy="40" r="90" ${light(0.16)}/>
    <circle cx="100" cy="900" r="240" ${shade}/>`,
  },
  minimal: {
    ratio: '2/1',
    art: (_e, light, shade) => `<circle cx="640" cy="160" r="230" ${light(0.22)}/>
    <circle cx="720" cy="40" r="90" ${light(0.16)}/>
    <circle cx="100" cy="900" r="240" ${shade}/>`,
  },
};

// Banners de en medio (no el hero) cuando la caja es angosta, como en celular.
// Con texto encima (Mediterráneo, Adriático, Índico, Pacífico, Bauhaus) el emoji
// va chico en la esquina para no taparlo; sin texto (carrusel de Atlántico,
// collage de Nature) va al centro para que no quede cortado en la orilla.
const CORNER_EMOJI = new Set(['minimal', 'fashion', 'fashion_hero', 'simple_live', 'bauhaus']);
const CENTER_EMOJI = new Set(['default', 'nature']);

// Parte un texto en renglones de hasta `max` letras (sin cortar palabras); como
// mucho `limit` renglones. Los SVG no acomodan el texto solos.
const wrapWords = (text: string, max: number, limit: number): string[] => {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + ' ' + word).length <= max) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  return lines.slice(0, limit);
};

// Banner de muestra: un degradado suave (claro u oscuro según la paleta) para
// que el título del hero, que va encima en casi todas las plantillas, se lea.
// Atlántico no pone texto encima del banner, así que ahí el título va dentro.
function bannerImage(p: DesignProposal, variant: number, isHero = false): string {
  const { primary, secondary, background } = p.colors;
  const dark = luminance(background) < 0.2;
  const from = dark ? mixColors(primary, background, 0.78) : mixColors(secondary, background, 0.45);
  const to = dark ? mixColors(secondary, background, 0.86) : mixColors(primary, background, 0.7);
  const withTitle = p.templateId === 'default' && variant === 0;
  const lines = p.heroTitle.split('\n').map(escapeXml);
  const titleColor = p.heroTitleColor ?? (dark ? '#FFFFFF' : '#111111');
  const subColor = dark ? '#E5E7EB' : '#374151';
  const title = withTitle
    ? `${lines.map((l, i) => `<text x="120" y="${300 + i * 125}" font-size="112" font-weight="700" font-family="Georgia, 'Times New Roman', serif" fill="${titleColor}">${l}</text>`).join('')}
  <text x="124" y="${300 + lines.length * 125 - 30}" font-size="38" font-family="Helvetica, Arial, sans-serif" fill="${subColor}">${escapeXml(p.heroMessage)}</text>`
    : '';
  const light = (o: number) => `fill="#FFFFFF" fill-opacity="${dark ? o / 3.5 : o}"`;
  const shade = `fill="#000000" fill-opacity="${dark ? 0.18 : 0.04}"`;
  // Centrado: lo importante cabe aunque la caja sea angosta (se ve más o menos
  // de x=500 a x=1100). A la derecha: deja libre la mitad izquierda para el título.
  const art = CENTERED_BANNER.has(p.templateId)
    ? `<circle cx="800" cy="400" r="300" ${light(0.22)}/>
  <circle cx="1020" cy="170" r="110" ${light(0.16)}/>
  <circle cx="560" cy="720" r="190" ${shade}/>
  <text x="800" y="420" font-size="300" text-anchor="middle" dominant-baseline="middle">${p.emoji}</text>`
    : `<circle cx="1250" cy="380" r="330" ${light(0.22)}/>
  <circle cx="1350" cy="120" r="140" ${light(0.16)}/>
  <circle cx="180" cy="760" r="260" ${shade}/>
  <text x="1250" y="400" font-size="300" text-anchor="middle" dominant-baseline="middle">${p.emoji}</text>`;
  const gradient = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`;
  if (withTitle) {
    // Atlántico lleva el título dentro de la imagen. En celular la caja es casi
    // cuadrada (4:3) y la imagen ancha se recortaba a los lados, con todo y
    // título; ahí se usa un lienzo de 800×600 con el texto en renglones cortos,
    // escalado completo (meet) para que nunca se corte.
    // Las flechas del carrusel van a media altura (≈ y 255–345 de este lienzo):
    // título y subtítulo quedan arriba de ellas.
    const titleLines = p.heroTitle.split('\n').flatMap((l) => wrapWords(l, 15, 3)).slice(0, 3);
    const subLines = wrapWords(p.heroMessage, 40, 2);
    const subTop = 88 + (titleLines.length - 1) * 72 + 46;
    const narrowText = `${titleLines.map((l, i) => `<text x="56" y="${88 + i * 72}" font-size="64" font-weight="700" font-family="Georgia, 'Times New Roman', serif" fill="${titleColor}">${escapeXml(l)}</text>`).join('')}
  ${subLines.map((l, i) => `<text x="58" y="${subTop + i * 34}" font-size="26" font-family="Helvetica, Arial, sans-serif" fill="${subColor}">${escapeXml(l)}</text>`).join('')}`;
    const narrowArt = `<circle cx="660" cy="490" r="95" ${light(0.22)}/>
  <circle cx="760" cy="380" r="45" ${light(0.16)}/>
  <circle cx="60" cy="600" r="150" ${shade}/>
  <text x="660" y="500" font-size="120" text-anchor="middle" dominant-baseline="middle">${p.emoji}</text>`;
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg">
  <style>.n{display:none}@media (max-aspect-ratio: 2/1){.w{display:none}.n{display:inline}}</style>
  ${gradient}
  <rect width="100%" height="100%" fill="url(#g)"/>
  <svg class="w" width="100%" height="100%" viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice">
  ${art}${title}
  </svg>
  <svg class="n" width="100%" height="100%" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid meet">
  ${narrowArt}
  ${narrowText}
  </svg>
</svg>`);
  }
  const sideMode = !isHero && !withTitle ? (CORNER_EMOJI.has(p.templateId) ? 'corner' : CENTER_EMOJI.has(p.templateId) ? 'center' : null) : null;
  if (sideMode) {
    const ratio = sideMode === 'corner' ? '4/1' : '2/1';
    const narrowArt = sideMode === 'corner'
      ? `<svg class="n" width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">
  <circle cx="820" cy="160" r="260" ${light(0.18)}/>
  <circle cx="140" cy="900" r="300" ${shade}/>
  </svg>
  <svg class="n" width="100%" height="100%" viewBox="0 0 400 400" preserveAspectRatio="xMaxYMin meet">
  <circle cx="335" cy="65" r="48" ${light(0.3)}/>
  <text x="335" y="70" font-size="56" text-anchor="middle" dominant-baseline="middle">${p.emoji}</text>
  </svg>`
      : `<svg class="n" width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid meet">
  <circle cx="500" cy="500" r="300" ${light(0.22)}/>
  <circle cx="760" cy="230" r="110" ${light(0.16)}/>
  <text x="500" y="520" font-size="300" text-anchor="middle" dominant-baseline="middle">${p.emoji}</text>
  </svg>`;
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg">
  <style>.n{display:none}@media (max-aspect-ratio: ${ratio}){.w{display:none}.n{display:inline}}</style>
  ${gradient}
  <rect width="100%" height="100%" fill="url(#g)"/>
  <svg class="w" width="100%" height="100%" viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice">
  ${art}
  </svg>
  ${narrowArt}
</svg>`);
  }
  const narrow = isHero ? NARROW_HERO[p.templateId] : undefined;
  if (narrow) {
    // Sin width/height/viewBox en la raíz: la imagen toma el tamaño de su caja y
    // la regla @media de adentro ve la forma real de esa caja. Cada versión es un
    // <svg> anidado con su propio lienzo, recortado como lo haría object-cover.
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg">
  <style>.n{display:none}@media (max-aspect-ratio: ${narrow.ratio}){.w{display:none}.n{display:inline}}</style>
  ${gradient}
  <rect width="100%" height="100%" fill="url(#g)"/>
  <svg class="w" width="100%" height="100%" viewBox="0 0 1600 800" preserveAspectRatio="xMidYMid slice">
  <rect width="1600" height="800" fill="url(#g)"/>
  ${art}
  </svg>
  <svg class="n" width="100%" height="100%" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMin slice">
  ${narrow.art(p.emoji, light, shade)}
  </svg>
</svg>`);
  }
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800" viewBox="0 0 1600 800">
  ${gradient}
  <rect width="1600" height="800" fill="url(#g)"/>
  ${art}${title}
</svg>`);
}

const slug = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');

export function buildMockStoreProps({ proposal: p, storeName, logoDataUrl, logoSize }: PreviewPayload) {
  const tenant = { id: 'studio-preview', name: storeName, plan: 'free', primary_host: 'preview.toogo.store', status: 'active' };
  const darkBg = luminance(p.colors.background) < 0.2; // fondos casi negros
  const settings = {
    template_id: p.templateId,
    store_name: storeName,
    primary_color: p.colors.primary,
    secondary_color: p.colors.secondary,
    store_background_color: p.colors.background,
    navbar_bg_color: p.colors.navbar,
    footer_bg_color: darkBg ? p.colors.background : '#FFFFFF',
    product_card_bg_color: darkBg ? mixColors(p.colors.background, '#FFFFFF', 0.06) : '#FFFFFF',
    product_card_hover_color: p.colors.primary,
    header_icon_color: darkBg ? '#E5E7EB' : '#374151',
    footer_icon_color: darkBg ? '#E5E7EB' : '#1F2937',
    header_icon_scale: 1,
    footer_icon_scale: 1,
    logo_url: logoDataUrl,
    // Sin logo, el nombre hace de logo: más chico para que quepa en una línea.
    logo_size: logoSize?.desktop ?? (logoDataUrl ? 7 : 3.5),
    logo_size_tablet: logoSize?.tablet ?? null,
    logo_size_mobile: logoSize?.mobile ?? null,
    whatsapp_number: null,
    payment_providers: [],
    shipping_enabled: false,
  };

  const categories = p.categories.map((name, i) => ({
    id: `cat-${i}`, name, slug: slug(name), show_on_home: true, sort: i,
  }));

  const products = p.products.map((prod, i) => {
    const img = productImage(p, i);
    const cat = categories.find((c) => c.name === prod.category) ?? categories[0];
    return {
      id: `prod-${i}`,
      title: prod.title,
      name: prod.title,
      description: prod.description,
      price_mxn: prod.price,
      sale_price_mxn: null,
      product_type: 'simple',
      status: 'active',
      stock: 10,
      features: i === 0 ? ['new_arrival'] : [],
      images: [{ id: `img-${i}`, url: img, sort: 0 }],
      image: img,
      image_url: img,
      categories: cat ? [{ id: cat.id, name: cat.name, slug: cat.slug }] : [],
      variations: [],
      priceVaries: false,
    };
  });

  const banners = [0, 1, 2, 3].map((i) => ({
    id: `banner-${i}`,
    image: bannerImage(p, i % 2, i === 0),
    imageUrl: bannerImage(p, i % 2, i === 0),
    title: i === 0 ? p.heroTitle.replace(/\n/g, ' ') : p.categories[i % p.categories.length],
    sort: i,
  }));

  const hero = {
    title: p.heroTitle,
    message: p.heroMessage,
    ...(p.ctaLabel ? { cta1Label: p.ctaLabel } : {}),
    styles: {
      title: {
        ...(p.heroTitleFont ? { fontFamily: p.heroTitleFont } : {}),
        ...(p.heroTitleColor ? { color: p.heroTitleColor } : {}),
      },
    },
    sectionBg: p.sectionBackgrounds ?? {},
  };

  return {
    storeData: { ok: true, tenant, settings },
    products,
    categories,
    banners,
    contactData: null,
    announcement: p.announcementText ? { text: p.announcementText, enabled: true, ...announcementColors(p.colors.primary) } : null,
    ticker: p.tickerText ? { text: p.tickerText, enabled: true } : null,
    textBanner: null,
    testimonials: null,
    hero,
    featuredProducts: products.map((x) => x.id),
    featuredProducts2: products.map((x) => x.id).reverse(),
    effectiveSettings: settings,
    tenant,
    isLoading: false,
    forcedTenantId: null,
    hostname: 'preview.toogo.store',
    hostOverride: null,
  };
}

// ---------- Plantilla propia (Mis plantillas) ----------
// El diseñador manda al iframe la receta + una foto de la tienda REAL (productos,
// categorías, banners, contacto…) y el iframe pinta CustomTemplate con ella.

export interface StoreSnapshot {
  tenant: { id: string; name: string; plan: string; primary_host: string | null; status?: string };
  settings: Record<string, unknown>;
  products: any[];
  categories: any[];
  banners: any[];
  contactData: any;
  announcement: any;
  ticker: any;
  textBanner: any;
  hero: any;
  featuredProducts: string[];
  featuredProducts2: string[];
  testimonials: any;
}

export interface CustomPreviewPayload {
  kind: 'custom';
  spec: TemplateSpec;
  store: StoreSnapshot;
}

export type AnyPreviewPayload = PreviewPayload | CustomPreviewPayload;

export const isCustomPayload = (p: AnyPreviewPayload | null | undefined): p is CustomPreviewPayload =>
  !!p && (p as CustomPreviewPayload).kind === 'custom';

export function buildCustomStoreProps({ spec, store }: CustomPreviewPayload) {
  const settings = { ...store.settings, template_id: 'custom' };
  return {
    storeData: { ok: true, tenant: store.tenant, settings },
    products: store.products,
    categories: store.categories,
    banners: store.banners,
    contactData: store.contactData,
    announcement: store.announcement,
    ticker: store.ticker,
    textBanner: store.textBanner,
    testimonialsData: store.testimonials,
    hero: store.hero,
    featuredProducts: store.featuredProducts,
    featuredProducts2: store.featuredProducts2,
    customTemplate: spec,
    effectiveSettings: settings,
    tenant: store.tenant,
    isLoading: false,
    forcedTenantId: null,
    hostname: store.tenant.primary_host || 'preview.toogo.store',
    hostOverride: null,
  };
}
