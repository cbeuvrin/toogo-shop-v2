// Dirección creativa mínima (Etapa A del motor de diseño).
//
// Va dentro de la misma llamada de texto de ai-quick-setup (no suma llamadas):
// la IA decide personalidad, tono, tipo de logo y dirección fotográfica, y con
// eso se arman los prompts de logo, banner y fotos. Antes los prompts eran
// iguales para todos los negocios y el Estudio les metía «artesanal, orgánico,
// hecho a mano»: todas las tiendas salían con un símbolo botánico encima del
// nombre, fotos cálidas de madera y frases como «hecho con amor».

export const LOGO_MARKS = ['wordmark', 'monogram', 'abstract', 'geometric', 'emblem', 'pictogram'] as const;
export const LOGO_LAYOUTS = ['horizontal', 'vertical', 'solo_texto'] as const;
export type LogoMark = typeof LOGO_MARKS[number];
export type LogoLayout = typeof LOGO_LAYOUTS[number];

export interface CreativeDirection {
  brand: { audience: string; personality: string[]; positioning: string; tone: string };
  logo: { mark: LogoMark; layout: LogoLayout; concept: string; typography: string; reason: string };
  photo: { setting: string; lighting: string; mood: string; composition: string; banner_scene: string };
}

export interface BrandColors { primary: string; secondary: string; background: string }

// Frases de relleno que salían en casi todas las tiendas.
export const BANNED_PHRASES = [
  'hecho con amor', 'hecha con amor', 'hechos con amor', 'hechas con amor', 'con amor',
  'que cuentan historias', 'cuentan una historia', 'para tu día a día', 'para tu dia a dia',
  'calidad y estilo', 'estilo único', 'estilo unico', 'experiencia única', 'experiencia unica',
  'descubre nuestra', 'descubre nuestros', 'inspirar tus días', 'raíces', 'esencia natural',
  'toques orgánicos', 'lo mejor para ti', 'tu mejor opción',
];

const HEX = /^#[0-9a-fA-F]{6}$/;
export function sanitizeBrandColors(raw: any): BrandColors | null {
  if (!raw || !HEX.test(raw.primary ?? '') || !HEX.test(raw.secondary ?? '') || !HEX.test(raw.background ?? '')) return null;
  return { primary: raw.primary, secondary: raw.secondary, background: raw.background };
}

const MARK_LABEL: Record<LogoMark, string> = {
  wordmark: 'wordmark (solo el nombre con tipografía propia)',
  monogram: 'monogram (iniciales combinadas + nombre)',
  abstract: 'abstract (forma abstracta + nombre)',
  geometric: 'geometric (símbolo con figuras geométricas + nombre)',
  emblem: 'emblem (sello o insignia que contiene el nombre)',
  pictogram: 'pictogram (dibujo simple del objeto que vende + nombre)',
};

// Familias de letra para el nombre. Sin esto la IA elegía siempre
// «sans geométrica en mayúsculas con espaciado amplio».
export const TYPE_FAMILIES = [
  'serif de alto contraste (tipo Didone)', 'serif clásica de libro', 'slab serif robusta', 'script caligráfica fluida',
  'script de pincel con energía', 'sans condensada alta y apretada', 'sans redondeada amigable', 'sans humanista cálida',
  'display decorativa con personalidad', 'monoespaciada técnica', 'stencil o cortada', 'grotesca pesada en minúsculas',
];

function shuffled<T>(list: readonly T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Opciones de logo de esta tienda: 3 tipos y 4 familias de letra al azar. La IA
 * elige entre ellas la que mejor le queda al negocio, así dos tiendas parecidas
 * no terminan con el mismo logo.
 */
export function pickLogoOptions(rand: () => number = Math.random) {
  return { marks: shuffled(LOGO_MARKS, rand).slice(0, 3), families: shuffled(TYPE_FAMILIES, rand).slice(0, 4) };
}

/** Sección del prompt de texto: qué decidir y con qué reglas. */
export function creativePromptSection(opts: {
  stylePreference?: string;
  brandColors?: BrandColors | null;
  logoOptions?: { marks: LogoMark[]; families: string[] };
}): string {
  const lo = opts.logoOptions ?? pickLogoOptions();
  const colors = opts.brandColors
    ? `\nCOLORES DE LA MARCA (ya elegidos por el vendedor; el logo y las fotos deben combinar con ellos): principal ${opts.brandColors.primary}, secundario ${opts.brandColors.secondary}, fondo ${opts.brandColors.background}. En primary_color, secondary_color y background_color devuelve exactamente estos.`
    : '';
  const style = opts.stylePreference
    ? `\nPREFERENCIA DE AMBIENTE DEL VENDEDOR: ${opts.stylePreference}. Es una pista de ambiente, no una orden de usar hojas, flores, madera ni tonos tierra.`
    : '';
  return `${colors}${style}

DIRECCIÓN CREATIVA (decide como director creativo, a partir de lo que vende este negocio):
- brand.audience: quién le compra (concreto).
- brand.personality: 3 adjetivos de personalidad de marca, distintos de "natural", "artesanal" y "orgánico" salvo que sea literalmente su producto.
- brand.positioning: en qué se distingue, en una frase.
- brand.tone: cómo habla la marca (p. ej. "directo y con humor", "sobrio y experto", "cálido y cercano").
- logo.mark: elige SOLO entre estas opciones la que mejor exprese la personalidad: ${lo.marks.map((m) => MARK_LABEL[m]).join('; ')}.
- logo.layout: horizontal (símbolo a la izquierda del nombre), vertical (símbolo arriba del nombre) o solo_texto (únicamente si elegiste wordmark). Horizontal se ve mejor en la barra de la tienda; vertical solo si el símbolo es el protagonista.
- logo.concept: la idea del logo en una frase. PROHIBIDO usar hojas, flores, ramas, brotes, plantas, gotas o manos como símbolo, salvo que el producto que vende SEA una planta o una flor. "Natural", "artesanal", "orgánico" o "segunda mano" NO justifican una hoja ni un brote.
- logo.typography: la letra del nombre, partiendo de UNA de estas familias: ${lo.families.join('; ')}. Descríbela con un detalle propio (peso, mayúsculas o minúsculas, algún rasgo especial).
- logo.reason: por qué ese logo le queda a esta marca, en una frase.
- photo.setting, photo.lighting, photo.mood, photo.composition: dirección fotográfica propia de este negocio. No uses por defecto mesas de madera, plantas, luz cálida de ventana ni tonos tierra: elige lo que corresponda a su público (estudio con fondo de color, calle, flat lay sobre color, luz dura, neón, etc.).
- photo.banner_scene: la escena concreta del banner principal, con sus productos.

NO INVENTES: no agregues productos, ingredientes, usos ni detalles que el vendedor no dijo. Si la descripción es general (p. ej. "productos naturales"), habla de su giro en general, sin suponer que es cosmética, comida u otra cosa.

TEXTOS: hero_title y hero_message deben sonar con el tono de la marca y hablar de lo que vende, con palabras concretas. Prohibido usar estas frases: ${BANNED_PHRASES.map((p) => `"${p}"`).join(', ')}.`;
}

/** Campos que se agregan al JSON de respuesta. */
export const CREATIVE_JSON_FIELDS = `  "brand": {"audience": "string", "personality": ["adj", "adj", "adj"], "positioning": "string", "tone": "string"},
  "logo": {"mark": "uno de los tipos permitidos arriba", "layout": "horizontal|vertical|solo_texto", "concept": "string", "typography": "string", "reason": "string"},
  "photo": {"setting": "string", "lighting": "string", "mood": "string", "composition": "string", "banner_scene": "string"},`;

const str = (v: unknown, max = 240) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Valida lo que devolvió la IA; si falta algo, valores neutros (no botánicos). */
export function sanitizeCreative(raw: any): CreativeDirection {
  const mark = LOGO_MARKS.includes(raw?.logo?.mark) ? raw.logo.mark : 'wordmark';
  let layout: LogoLayout = LOGO_LAYOUTS.includes(raw?.logo?.layout) ? raw.logo.layout : 'horizontal';
  if (mark === 'wordmark') layout = 'solo_texto';
  if (layout === 'solo_texto' && mark !== 'wordmark') layout = 'horizontal';
  return {
    brand: {
      audience: str(raw?.brand?.audience),
      personality: Array.isArray(raw?.brand?.personality) ? raw.brand.personality.map((p: unknown) => str(p, 30)).filter(Boolean).slice(0, 3) : [],
      positioning: str(raw?.brand?.positioning),
      tone: str(raw?.brand?.tone, 120),
    },
    logo: { mark, layout, concept: str(raw?.logo?.concept), typography: str(raw?.logo?.typography, 160), reason: str(raw?.logo?.reason) },
    photo: {
      setting: str(raw?.photo?.setting), lighting: str(raw?.photo?.lighting, 160), mood: str(raw?.photo?.mood, 160),
      composition: str(raw?.photo?.composition, 160), banner_scene: str(raw?.photo?.banner_scene, 300),
    },
  };
}

/** Aspecto pedido a Gemini para el logo: los horizontales y los de solo texto salen anchos. */
export const logoAspect = (c: CreativeDirection): '16:9' | '1:1' =>
  c.logo.layout === 'horizontal' || c.logo.layout === 'solo_texto' ? '16:9' : '1:1';

const initials = (name: string) =>
  name.split(/\s+/).filter((w) => w.length > 2 || /^[A-ZÁÉÍÓÚÑ]/.test(w)).map((w) => w[0]).join('').slice(0, 3).toUpperCase() || name.slice(0, 2).toUpperCase();

const MARK_TEXT: Record<LogoMark, (name: string) => string> = {
  wordmark: () => 'Logotipo puramente tipográfico: solo el nombre, sin ningún símbolo ni ícono. La personalidad está en la letra (forma, peso, espaciado, algún detalle propio en una letra).',
  monogram: (name) => {
    const ini = initials(name);
    return ini.length > 1
      ? `Monograma con las iniciales «${ini}» entrelazadas o combinadas con ingenio, acompañado del nombre completo.`
      : `Monograma con la inicial «${ini}» dibujada con un detalle propio e ingenioso, acompañado del nombre completo.`;
  },
  abstract: () => 'Una forma abstracta simple y memorable (no un objeto reconocible), acompañada del nombre.',
  geometric: () => 'Un símbolo geométrico construido con figuras básicas (círculos, cuadrados, triángulos, líneas), acompañado del nombre.',
  emblem: () => 'Un sello o insignia compacta que contiene el nombre, con un trazo limpio.',
  pictogram: () => 'Un pictograma muy simple del objeto que vende la tienda (no una planta), acompañado del nombre.',
};

const LAYOUT_TEXT: Record<LogoLayout, string> = {
  horizontal: 'Composición horizontal: el símbolo a la izquierda y el nombre a la derecha, en una sola línea, alineados al centro.',
  vertical: 'Composición vertical: el símbolo arriba y el nombre abajo.',
  solo_texto: 'Composición horizontal en una sola línea.',
};

export function creativeLogoPrompt(storeName: string, c: CreativeDirection, colors: BrandColors): string {
  return `Diseña el logotipo de la marca "${storeName}".
Nombre exacto, letra por letra: ${storeName.split('').join(' ')}. Escríbelo sin errores ortográficos.
${MARK_TEXT[c.logo.mark](storeName)}
${LAYOUT_TEXT[c.logo.layout]}
Concepto: ${c.logo.concept || 'una marca contemporánea y memorable'}.
Tipografía del nombre: ${c.logo.typography || 'sans contemporánea bien espaciada'}.
Personalidad: ${c.brand.personality.join(', ') || 'clara, contemporánea'}.
Colores: ${colors.primary} como color principal y ${colors.secondary} como acento (máximo 2 o 3 colores planos, sin degradados, sin sombras, sin texturas).
Diseño vectorial plano, trazos limpios, que se lea bien en tamaño pequeño.
Fondo blanco sólido y liso. Sin maquetas, sin tarjetas, sin fotos, sin slogans.
El único texto permitido es el nombre (y las iniciales si es monograma): ninguna otra letra, número ni palabra, tampoco dentro del símbolo. Todo el nombre con la misma tipografía.
NO uses hojas, flores, ramas, brotes ni plantas, ni siquiera pequeñas o como detalle.`;
}

// Símbolo sin letras: el nombre lo escribe el Estudio con una letra real (la IA de
// imágenes se equivoca al escribir). Un wordmark o monograma no llega aquí (esos los
// arma el Estudio completos); si llegara, se pide una forma abstracta.
const SYMBOL_TEXT: Record<LogoMark, string> = {
  wordmark: 'Una forma abstracta simple y memorable (no un objeto reconocible).',
  monogram: 'Una forma abstracta simple y memorable (no un objeto reconocible).',
  abstract: 'Una forma abstracta simple y memorable (no un objeto reconocible).',
  geometric: 'Un símbolo geométrico construido con figuras básicas (círculos, cuadrados, triángulos, líneas).',
  emblem: 'Un sello o insignia compacta con un dibujo sencillo adentro, sin letras.',
  pictogram: 'Un pictograma muy simple del objeto que vende la tienda (no una planta).',
};

export function creativeSymbolPrompt(storeName: string, c: CreativeDirection, colors: BrandColors): string {
  return `Diseña SOLO el símbolo (isotipo) de la marca "${storeName}", sin el nombre.
${SYMBOL_TEXT[c.logo.mark]}
Concepto: ${c.logo.concept || 'una marca contemporánea y memorable'}.
Personalidad: ${c.brand.personality.join(', ') || 'clara, contemporánea'}.
Colores: ${colors.primary} como color principal y ${colors.secondary} como acento (máximo 2 o 3 colores planos, sin degradados, sin sombras, sin texturas).
Diseño vectorial plano, trazos limpios, que se reconozca en tamaño muy pequeño (como ícono de app). Un solo símbolo centrado, que ocupe casi todo el cuadro.
Fondo blanco sólido y liso. Sin maquetas, sin tarjetas, sin fotos.
PROHIBIDO cualquier texto: ninguna letra, inicial, número ni palabra, ni dentro ni alrededor del símbolo.
NO uses hojas, flores, ramas, brotes ni plantas, ni siquiera pequeñas o como detalle.`;
}

export function creativeBannerPrompt(
  storeName: string, businessHint: string, c: CreativeDirection, colors: BrandColors,
  hero?: { title: string; message: string } | null,
): string {
  // La foto va detrás del título: tiene que mostrar lo mismo que dice.
  const heroLine = hero?.title
    ? `\nTema de la foto: el título de la portada, que se pone encima después (NO lo escribas en la imagen): «${hero.title.replace(/\n/g, ' ')}»${hero.message ? `, «${hero.message}»` : ''}. La foto muestra exactamente eso, los productos o el servicio de los que habla, no otra cosa.`
    : '';
  return `Fotografía para el banner principal de la tienda online "${storeName}".
Negocio: ${businessHint}${heroLine}
Escena: ${c.photo.banner_scene || 'los productos de la tienda en una composición atractiva'}.
Lugar: ${c.photo.setting || 'acorde al producto'}. Luz: ${c.photo.lighting || 'profesional'}. Ambiente: ${c.photo.mood || 'atractivo'}. Composición: ${c.photo.composition || 'clara, con espacio para texto'}.
Paleta que debe dominar la imagen: ${colors.primary}, ${colors.secondary} y ${colors.background}.
Formato panorámico horizontal 16:9, con una zona despejada en el centro donde pueda ir un título. Sin texto, sin logos, sin marcas comerciales. Alta resolución, aspecto profesional.`;
}

export function creativeStoryPrompt(storeName: string, businessHint: string, shot: string, c: CreativeDirection, colors: BrandColors): string {
  return `Fotografía de estilo de vida para la sección «Nuestra Historia» de la tienda online "${storeName}".
Negocio: ${businessHint}
Escena: ${shot}.
Lugar: ${c.photo.setting || 'acorde al negocio'}. Luz: ${c.photo.lighting || 'natural'}. Ambiente: ${c.photo.mood || 'auténtico'}.
Que combine con ${colors.primary} y ${colors.secondary}. Sin texto, sin logos, sin marcas comerciales, alta resolución.`;
}
