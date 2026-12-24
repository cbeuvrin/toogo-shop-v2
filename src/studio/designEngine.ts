import type { DesignProposal, StudioBrief, StyleId, SampleProduct } from './types';
import { TEMPLATES } from '@/lib/templatesCatalog';

// Motor de diseño LOCAL del Estudio: con lo que contestó el vendedor arma 3
// propuestas al instante, sin llamar a ninguna IA (no cuesta nada y funciona
// antes de que exista la cuenta). Al crear la tienda, ai-quick-setup genera el
// logo, el banner y las fotos reales; la propuesta elegida se vuelve a aplicar
// encima para que la tienda quede como la vio en la vista previa.

// ── Giros de negocio ─────────────────────────────────────────────────────────
interface BusinessKind {
  id: string;
  label: string;
  emoji: string;
  keywords: string[];
  templates: string[];        // plantillas que mejor le quedan, en orden
  categories: string[];
  products: Omit<SampleProduct, 'category'>[];
  heroTitles: string[];       // usa \n para cortar líneas
  heroMessage: string;
  cta?: string;               // texto del botón de la portada; sin valor, el del diseño
}

const KINDS: BusinessKind[] = [
  {
    id: 'ropa', label: 'ropa y moda', emoji: '👗',
    keywords: ['ropa', 'playera', 'vestido', 'moda', 'boutique', 'blusa', 'pantal', 'sudadera', 'jeans', 'lencería', 'traje de baño', 'streetwear', 'vintage', 'segunda mano', 'bazar', 'ropa usada'],
    templates: ['bazar', 'fashion', 'trendy_fashion', 'fashion_hero', 'minimal'],
    categories: ['Novedades', 'Mujer', 'Hombre', 'Accesorios'],
    products: [
      { title: 'Playera esencial', price: 349, description: 'Algodón peinado, corte recto. Disponible en varios colores.' },
      { title: 'Vestido midi', price: 789, description: 'Tela fresca con caída ligera, ideal para cualquier ocasión.' },
      { title: 'Sudadera oversize', price: 699, description: 'Felpa suave por dentro, capucha y bolsa canguro.' },
      { title: 'Gorra bordada', price: 299, description: 'Ajustable, con bordado frontal.' },
    ],
    heroTitles: ['Nueva\ncolección', 'Tu estilo,\ntodos los días', 'Viste lo\nque eres'],
    heroMessage: 'Prendas pensadas para verse bien y sentirse mejor.',
  },
  {
    // Va después de ropa: en un empate («ropa y tenis») gana ropa.
    id: 'calzado', label: 'calzado', emoji: '👟',
    // Sin «bota» suelta: también está en «botana».
    keywords: ['zapat', 'calzado', 'tenis', 'sneaker', 'botas', 'botines', 'botín', 'sandalia', 'huarache', 'chancla', 'mocasín', 'mocasin', 'tacones', 'tacón', 'pantufla'],
    templates: ['bazar', 'minimal', 'fashion', 'trendy_fashion', 'fashion_hero'],
    categories: ['Tenis', 'Botas', 'Sandalias', 'Casual'],
    products: [
      { title: 'Tenis urbanos blancos', price: 1199, description: 'Suela de goma y plantilla acolchada; combinan con todo.' },
      { title: 'Botines de piel', price: 1490, description: 'Piel genuina, forro suave y tacón bajo.' },
      { title: 'Sandalias de piso', price: 549, description: 'Ligeras y cómodas para todo el día.' },
      { title: 'Mocasines casuales', price: 990, description: 'Hechos a mano, flexibles desde el primer día.' },
    ],
    heroTitles: ['Pasos\nque se notan', 'Camina\na tu estilo', 'Hechos\npara andar'],
    heroMessage: 'Calzado cómodo y con estilo para todos los días.',
    cta: 'Ver modelos',
  },
  {
    id: 'velas', label: 'velas, aromas y hogar', emoji: '🕯️',
    keywords: ['vela', 'aroma', 'difusor', 'incienso', 'decoración', 'decoracion', 'hogar', 'cojín', 'cojin', 'maceta', 'cerámica', 'ceramica'],
    templates: ['terracota', 'nature', 'minimal', 'trendy_fashion', 'default'],
    categories: ['Velas', 'Difusores', 'Sets de regalo'],
    products: [
      { title: 'Vela de soya lavanda', price: 289, description: 'Cera de soya natural y mecha de algodón. 40 horas de aroma.' },
      { title: 'Difusor de varitas', price: 349, description: 'Aroma constante por semanas, sin flama.' },
      { title: 'Set relajación', price: 599, description: 'Vela, difusor y bolsita aromática en caja de regalo.' },
      { title: 'Vela en vaso de concreto', price: 329, description: 'Hecha a mano; el vaso se queda como maceta.' },
    ],
    heroTitles: ['Aromas que\nse quedan', 'Calma\nhecha a mano', 'Tu casa,\ntu ritual'],
    heroMessage: 'Piezas artesanales para crear momentos en casa.',
  },
  {
    id: 'cafe', label: 'café y bebidas', emoji: '☕',
    keywords: ['café', 'cafe', 'té ', ' te ', 'matcha', 'cacao', 'mezcal', 'vino', 'cerveza', 'bebida'],
    templates: ['premium_brand', 'nature', 'default', 'minimal'],
    categories: ['En grano', 'Molido', 'Accesorios'],
    products: [
      { title: 'Café de Chiapas 500 g', price: 279, description: 'Tueste medio, notas de chocolate y nuez.' },
      { title: 'Café de Veracruz 500 g', price: 259, description: 'Tueste oscuro, cuerpo intenso.' },
      { title: 'Prensa francesa', price: 449, description: 'Vidrio de borosilicato, 600 ml.' },
      { title: 'Kit de regalo', price: 649, description: 'Dos cafés de origen y una taza de barro.' },
    ],
    heroTitles: ['Café de\norigen', 'Tu taza\nde cada día', 'Del grano\na tu casa'],
    heroMessage: 'Café mexicano de especialidad, tostado en pequeños lotes.',
  },
  {
    id: 'postres', label: 'postres y comida', emoji: '🍰',
    keywords: ['postre', 'pastel', 'galleta', 'panadería', 'panaderia', 'pan ', 'chocolate', 'repostería', 'reposteria', 'brownie', 'dulce', 'comida', 'salsa', 'mermelada', 'snack'],
    templates: ['orbita', 'default', 'simple_live', 'trendy_fashion', 'nature'],
    categories: ['Pasteles', 'Galletas', 'Para regalar'],
    products: [
      { title: 'Pastel de chocolate', price: 480, description: 'Bizcocho húmedo con ganache. Para 10 personas.' },
      { title: 'Caja de galletas (12)', price: 220, description: 'Mantequilla y chispas de chocolate, horneadas el mismo día.' },
      { title: 'Brownies (6)', price: 180, description: 'Con nuez, en caja lista para regalar.' },
      { title: 'Cheesecake de frutos rojos', price: 420, description: 'Base de galleta y coulis casero.' },
    ],
    heroTitles: ['Hecho con\ncariño', 'Antojos\nde verdad', 'Dulce\ncomo debe ser'],
    heroMessage: 'Postres caseros, horneados el mismo día de tu pedido.',
  },
  {
    id: 'joyeria', label: 'joyería y accesorios', emoji: '💍',
    keywords: ['joya', 'joyería', 'joyeria', 'arete', 'collar', 'pulsera', 'anillo', 'plata', 'oro', 'bisutería', 'bisuteria', 'reloj', 'bolsa', 'lentes'],
    templates: ['minimal', 'trendy_fashion', 'premium_brand', 'fashion_hero'],
    categories: ['Aretes', 'Collares', 'Pulseras', 'Anillos'],
    products: [
      { title: 'Aretes de aro', price: 390, description: 'Plata .925 con baño de oro de 14k.' },
      { title: 'Collar con dije', price: 520, description: 'Cadena fina de 45 cm, cierre de seguridad.' },
      { title: 'Pulsera tejida', price: 260, description: 'Ajustable, hecha a mano.' },
      { title: 'Anillo minimal', price: 340, description: 'Plata .925, varias tallas.' },
    ],
    heroTitles: ['Detalles\nque brillan', 'Piezas\npara siempre', 'Tu brillo\npropio'],
    heroMessage: 'Joyería delicada para usar todos los días.',
  },
  {
    id: 'belleza', label: 'belleza y cuidado personal', emoji: '💄',
    keywords: ['maquillaje', 'skincare', 'crema', 'jabón', 'jabon', 'cosmético', 'cosmetico', 'uñas', 'unas', 'cabello', 'perfume', 'belleza', 'shampoo', 'labial', 'serum', 'sérum'],
    templates: ['aurora', 'minimal', 'nature', 'trendy_fashion', 'default'],
    categories: ['Rostro', 'Cuerpo', 'Kits'],
    products: [
      { title: 'Sérum hidratante', price: 389, description: 'Ácido hialurónico y aloe. 30 ml.' },
      { title: 'Jabón artesanal', price: 129, description: 'Avena y miel, para piel sensible.' },
      { title: 'Bálsamo labial', price: 99, description: 'Manteca de karité y vitamina E.' },
      { title: 'Kit de rutina', price: 649, description: 'Limpiador, sérum y crema en tamaño viaje.' },
    ],
    heroTitles: ['Tu piel,\ntu ritual', 'Belleza\nnatural', 'Cuídate\nbonito'],
    heroMessage: 'Productos de cuidado personal con ingredientes que sí entiendes.',
  },
  {
    id: 'tech', label: 'tecnología y gaming', emoji: '🎧',
    keywords: ['celular', 'funda', 'audífono', 'audifono', 'gamer', 'gaming', 'tecnología', 'tecnologia', 'electrónica', 'electronica', 'cargador', 'computadora', 'teclado', 'mouse', 'consola', 'videojuego', 'cable'],
    templates: ['cyber', 'simple_live', 'default', 'bauhaus'],
    categories: ['Audio', 'Accesorios', 'Gaming'],
    products: [
      { title: 'Audífonos inalámbricos', price: 899, description: 'Bluetooth 5.3, 30 horas de batería.' },
      { title: 'Cargador rápido 20W', price: 299, description: 'USB-C, compatible con iPhone y Android.' },
      { title: 'Teclado mecánico', price: 1290, description: 'Switches rojos, retroiluminado RGB.' },
      { title: 'Funda antigolpes', price: 199, description: 'Bordes reforzados, varios modelos.' },
    ],
    heroTitles: ['Sube de\nnivel', 'Tech para\ntu día', 'Conecta\nsin límites'],
    heroMessage: 'Gadgets y accesorios con garantía y envío a todo México.',
  },
  {
    id: 'deporte', label: 'deporte y fitness', emoji: '🏋️',
    keywords: ['gym', 'deporte', 'suplemento', 'proteína', 'proteina', 'yoga', 'fitness', 'bici', 'running', 'correr', 'entrenamiento', 'pesas'],
    templates: ['simple_live', 'cyber', 'default', 'fashion'],
    categories: ['Ropa deportiva', 'Equipo', 'Suplementos'],
    products: [
      { title: 'Leggings de compresión', price: 549, description: 'Tela transpirable, cintura alta.' },
      { title: 'Tapete de yoga', price: 459, description: 'Antiderrapante, 6 mm de grosor.' },
      { title: 'Botella térmica', price: 329, description: 'Acero inoxidable, 750 ml.' },
      { title: 'Bandas de resistencia', price: 249, description: 'Set de 5 niveles con bolsa.' },
    ],
    heroTitles: ['Muévete\nmás', 'Entrena\na tu ritmo', 'Hecho para\nsudar'],
    heroMessage: 'Equipo y ropa para entrenar donde quieras.',
  },
  {
    id: 'arte', label: 'arte, diseño y papelería', emoji: '🎨',
    keywords: ['arte', 'cuadro', 'ilustración', 'ilustracion', 'póster', 'poster', 'papelería', 'papeleria', 'libreta', 'cuaderno', 'pluma', 'agenda', 'artesanía', 'artesania', 'sticker', 'pintura', 'fotografía', 'fotografia', 'diseño'],
    templates: ['glow', 'orbita', 'bauhaus', 'terracota', 'fashion', 'minimal', 'default'],
    categories: ['Prints', 'Papelería', 'Originales'],
    products: [
      { title: 'Print A3', price: 350, description: 'Impresión giclée en papel de algodón.' },
      { title: 'Libreta punteada', price: 189, description: 'Pasta dura, 120 hojas.' },
      { title: 'Set de stickers', price: 99, description: '12 diseños en vinil resistente al agua.' },
      { title: 'Pieza original', price: 2400, description: 'Acrílico sobre tela, pieza única firmada.' },
    ],
    heroTitles: ['Arte para\ntu espacio', 'Hecho\na mano', 'Diseño\nque se siente'],
    heroMessage: 'Piezas originales y prints de edición limitada.',
  },
  {
    id: 'mascotas', label: 'mascotas', emoji: '🐾',
    keywords: ['perro', 'gato', 'mascota', 'croqueta', 'collar para', 'cama para', 'premios para'],
    templates: ['orbita', 'default', 'nature', 'simple_live', 'trendy_fashion'],
    categories: ['Perros', 'Gatos', 'Premios'],
    products: [
      { title: 'Cama acolchada', price: 649, description: 'Funda lavable, tamaño mediano.' },
      { title: 'Collar ajustable', price: 219, description: 'Nylon resistente con placa grabada.' },
      { title: 'Premios naturales', price: 159, description: 'Horneados, sin conservadores. 200 g.' },
      { title: 'Juguete mordedor', price: 139, description: 'Hule natural, ideal para cachorros.' },
    ],
    heroTitles: ['Para tu\nmejor amigo', 'Consentidos\nde verdad', 'Felices\ny sanos'],
    heroMessage: 'Todo lo que tu mascota necesita, con envío a casa.',
  },
];

const GENERIC: BusinessKind = {
  id: 'general', label: 'tu negocio', emoji: '🛍️',
  keywords: [],
  templates: ['default', 'minimal', 'simple_live', 'trendy_fashion'],
  categories: ['Novedades', 'Más vendidos', 'Ofertas'],
  products: [
    { title: 'Producto estrella', price: 399, description: 'Tu producto más vendido, con foto y descripción.' },
    { title: 'Edición especial', price: 549, description: 'Una versión limitada para tus mejores clientes.' },
    { title: 'Paquete completo', price: 899, description: 'Combina tus productos y ofrece un mejor precio.' },
    { title: 'Básico', price: 199, description: 'La forma más fácil de probar tu marca.' },
  ],
  heroTitles: ['Bienvenido\na tu tienda', 'Lo mejor,\nen un click', 'Hecho para ti'],
  heroMessage: 'Compra fácil y seguro, con envío a todo México.',
};

export function detectBusiness(idea: string): BusinessKind {
  const text = ` ${idea.toLowerCase()} `;
  let best: { kind: BusinessKind; score: number } | null = null;
  for (const kind of KINDS) {
    const score = kind.keywords.reduce((n, k) => (text.includes(k) ? n + 1 : n), 0);
    if (score > 0 && (!best || score > best.score)) best = { kind, score };
  }
  return best?.kind ?? GENERIC;
}

// ── Estilos ───────────────────────────────────────────────────────────────────
export interface Palette { primary: string; secondary: string; background: string; navbar: string; title: string }

interface StylePreset {
  id: StyleId;
  label: string;
  hint: string;
  templates: string[];
  // Plantilla fija por propuesta (puede repetirse). Solo "Atrevido": el fondo
  // oscuro solo se ve bien en Cyber; en las demás el nombre de la tienda (sin
  // logo) queda oscuro sobre oscuro.
  fixedTemplates?: string[];
  fonts: string[];          // tokens de HERO_FONT_OPTIONS
  palettes: Palette[];      // 3 variantes
  names: string[];          // nombres de las 3 propuestas
}

export const STYLES: StylePreset[] = [
  {
    id: 'minimalista', label: 'Minimalista', hint: 'Limpio, con aire, sin ruido',
    templates: ['minimal', 'aurora', 'fashion_hero', 'default'],
    fonts: ['montserrat', 'sans', 'poppins'],
    palettes: [
      { primary: '#111111', secondary: '#E7E5E4', background: '#FFFFFF', navbar: '#FFFFFF', title: '#111111' },
      { primary: '#3F3F46', secondary: '#F4F4F5', background: '#FAFAF9', navbar: '#FAFAF9', title: '#18181B' },
      { primary: '#1E3A5F', secondary: '#E8EEF4', background: '#FFFFFF', navbar: '#FFFFFF', title: '#1E3A5F' },
    ],
    names: ['Blanco puro', 'Piedra', 'Azul tinta'],
  },
  {
    id: 'elegante', label: 'Elegante', hint: 'Lujo discreto, letra serif',
    templates: ['trendy_fashion', 'aurora', 'minimal', 'premium_brand'],
    fonts: ['playfair', 'serif', 'playfair'],
    palettes: [
      { primary: '#1C1917', secondary: '#C9A96E', background: '#FBF8F3', navbar: '#FBF8F3', title: '#1C1917' },
      { primary: '#1F3A2E', secondary: '#D4B483', background: '#F7F4EE', navbar: '#F7F4EE', title: '#1F3A2E' },
      { primary: '#5B2333', secondary: '#E8D5C4', background: '#FFFBF7', navbar: '#FFFBF7', title: '#5B2333' },
    ],
    names: ['Champaña', 'Esmeralda', 'Vino'],
  },
  {
    id: 'divertido', label: 'Divertido', hint: 'Cercano, juguetón, con energía',
    templates: ['glow', 'orbita', 'default', 'simple_live', 'bauhaus'],
    fonts: ['poppins', 'lobster', 'bebas'],
    palettes: [
      { primary: '#F43F5E', secondary: '#FACC15', background: '#FFF7ED', navbar: '#FFFFFF', title: '#BE123C' },
      { primary: '#7C3AED', secondary: '#34D399', background: '#FAF5FF', navbar: '#FFFFFF', title: '#6D28D9' },
      { primary: '#F97316', secondary: '#0EA5E9', background: '#FFFBEB', navbar: '#FFFFFF', title: '#C2410C' },
    ],
    names: ['Sandía', 'Uva', 'Mango'],
  },
  {
    id: 'natural', label: 'Natural', hint: 'Artesanal, orgánico, hecho a mano',
    templates: ['terracota', 'nature', 'aurora', 'minimal', 'default'],
    fonts: ['playfair', 'montserrat', 'serif'],
    palettes: [
      { primary: '#4D6B3C', secondary: '#D9C7A7', background: '#F5F1E8', navbar: '#F5F1E8', title: '#3A5230' },
      { primary: '#8B5E3C', secondary: '#E6D5BE', background: '#FAF6F0', navbar: '#FAF6F0', title: '#6B4428' },
      { primary: '#2F5D62', secondary: '#C8D9C3', background: '#F4F7F2', navbar: '#F4F7F2', title: '#2F5D62' },
    ],
    names: ['Olivo', 'Barro', 'Salvia'],
  },
  {
    id: 'atrevido', label: 'Atrevido', hint: 'Fondo oscuro, de impacto',
    templates: ['cyber', 'simple_live', 'bauhaus'],
    fixedTemplates: ['cyber', 'cyber', 'simple_live'],
    fonts: ['oswald', 'bebas', 'bebas'],
    palettes: [
      { primary: '#22D3EE', secondary: '#A855F7', background: '#0B0B12', navbar: '#0B0B12', title: '#F0FDFF' },
      { primary: '#A3E635', secondary: '#18181B', background: '#0A0A0A', navbar: '#0A0A0A', title: '#ECFCCB' },
      { primary: '#F43F5E', secondary: '#FBBF24', background: '#FFFFFF', navbar: '#FFFFFF', title: '#111111' },
    ],
    names: ['Neón', 'Ácido', 'Fuego'],
  },
  {
    id: 'editorial', label: 'Editorial', hint: 'Estilo revista, tipografía grande',
    templates: ['bazar', 'bauhaus', 'orbita', 'fashion', 'fashion_hero'],
    fonts: ['bebas', 'oswald', 'playfair'],
    palettes: [
      { primary: '#E63946', secondary: '#F4C430', background: '#FFFFFF', navbar: '#FFFFFF', title: '#111111' },
      { primary: '#111111', secondary: '#E63946', background: '#F5F5F0', navbar: '#F5F5F0', title: '#111111' },
      { primary: '#1D4ED8', secondary: '#F4C430', background: '#FFFFFF', navbar: '#FFFFFF', title: '#1D4ED8' },
    ],
    names: ['Portada', 'Tinta roja', 'Primario'],
  },
];

export const styleById = (id: StyleId | null) => STYLES.find((s) => s.id === id) ?? STYLES[0];

// Estilo sugerido según el giro (para preseleccionar en la entrevista).
export function suggestStyle(idea: string): StyleId {
  const kind = detectBusiness(idea).id;
  const map: Record<string, StyleId> = {
    ropa: 'editorial', calzado: 'editorial', velas: 'natural', cafe: 'elegante', postres: 'divertido',
    joyeria: 'elegante', belleza: 'minimalista', tech: 'atrevido', deporte: 'atrevido',
    arte: 'editorial', mascotas: 'divertido', general: 'minimalista',
  };
  return map[kind] ?? 'minimalista';
}

// ── Utilidades de color ──────────────────────────────────────────────────────
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function mix(hex: string, withHex: string, amount: number): string {
  const a = hexToRgb(hex);
  const b = hexToRgb(withHex);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * amount));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

const DARK_BG = '#0F0F14';

// Paleta a partir de los colores del logo subido (primer color = el más fuerte).
function paletteFromLogo(colors: string[], dark: boolean): Palette {
  const primary = colors[0];
  const secondary = colors[1] ?? mix(primary, '#FFFFFF', 0.7);
  if (dark) {
    return { primary, secondary, background: '#0E0E12', navbar: '#0E0E12', title: '#FFFFFF' };
  }
  const background = mix(primary, '#FFFFFF', 0.94);
  return { primary, secondary, background, navbar: '#FFFFFF', title: luminance(primary) < 0.5 ? primary : '#111111' };
}

// ── Propuestas ───────────────────────────────────────────────────────────────
function pickTemplates(style: StylePreset, kind: BusinessKind): string[] {
  // 1ª: la favorita del estilo que también le queda al giro; luego alternamos
  // estilo / giro sin repetir, para que las 3 propuestas se vean distintas.
  const out: string[] = [];
  const first = style.templates.find((t) => kind.templates.includes(t)) ?? style.templates[0];
  out.push(first);
  const pool = [...style.templates, ...kind.templates];
  for (const t of pool) {
    if (out.length >= 3) break;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

function announcementFor(brief: StudioBrief): string {
  if (brief.payments === 'whatsapp') return 'Haz tu pedido y te atendemos por WhatsApp';
  if (brief.payments === 'mercadopago') return 'Paga seguro con tarjeta a través de Mercado Pago';
  return 'Paga con tarjeta o haz tu pedido por WhatsApp';
}

export function buildProposals(brief: StudioBrief): DesignProposal[] {
  const kind = detectBusiness(brief.idea);
  const style = styleById(brief.style);
  const templates = style.fixedTemplates ?? pickTemplates(style, kind);
  const products: SampleProduct[] = kind.products.map((p, i) => ({
    ...p,
    category: kind.categories[i % kind.categories.length],
  }));

  // Si eligió color en la entrevista, las 3 propuestas lo usan (en Cyber, su versión oscura).
  const chosen = brief.palette ?? null;
  return [0, 1, 2].map((i) => {
    const useLogo = i === 0 && brief.logoColors.length > 0;
    const palette = useLogo
      ? paletteFromLogo(brief.logoColors, templates[i] === 'cyber')
      : chosen
        ? (templates[i] === 'cyber' ? { ...chosen, background: DARK_BG, navbar: DARK_BG, title: '#FFFFFF' } : chosen)
        : style.palettes[i];
    return {
      id: `${style.id}-${templates[i]}-${i}`,
      name: useLogo ? 'Colores de tu logo' : chosen ? templateLabel(templates[i]) : style.names[i],
      rationale: useLogo
        ? 'Tomé los colores de tu logo para que todo combine.'
        : chosen
          ? `Tu color con la plantilla ${templateLabel(templates[i])}.`
          : `${style.label} con la plantilla ${templateLabel(templates[i])}, pensada para ${kind.label}.`,
      templateId: templates[i],
      colors: {
        primary: palette.primary,
        secondary: palette.secondary,
        background: palette.background,
        navbar: palette.navbar,
      },
      heroTitleFont: style.fonts[i],
      heroTitleColor: templates[i] === 'premium_brand' ? '#FFFFFF' : palette.title,
      announcementText: announcementFor(brief),
      heroTitle: kind.heroTitles[i % kind.heroTitles.length],
      heroMessage: kind.heroMessage,
      categories: kind.categories,
      products,
      emoji: kind.emoji,
      ...(kind.cta ? { ctaLabel: kind.cta } : {}),
    };
  });
}

// Pequeños ajustes pedidos desde el chat ("más oscuro", "otro color"…).
export type Tweak = 'mas-claro' | 'mas-oscuro' | 'otro-color' | 'otra-plantilla' | 'otra-letra';
export const ALL_TEMPLATES = TEMPLATES.map((template) => template.id);
const ALL_FONTS = ['montserrat', 'poppins', 'playfair', 'oswald', 'bebas', 'serif', 'lobster', 'fraunces'];

export function applyTweak(p: DesignProposal, tweak: Tweak, seed: number): DesignProposal {
  const c = p.colors;
  switch (tweak) {
    case 'mas-claro':
      if (isDark(p)) {
        // De oscuro a claro: Cyber solo funciona en oscuro, así que se cambia a Pacífico.
        return { ...p, templateId: p.templateId === 'cyber' ? 'simple_live' : p.templateId,
          colors: { ...c, background: '#FAFAFA', navbar: '#FFFFFF' },
          heroTitleColor: luminance(c.primary) < 0.4 ? c.primary : '#111111' };
      }
      return { ...p, colors: { ...c, background: mix(c.background, '#FFFFFF', 0.6), navbar: mix(c.navbar, '#FFFFFF', 0.6) },
        heroTitleColor: luminance(c.primary) < 0.4 ? c.primary : '#111111' };
    case 'mas-oscuro':
      // Fondo oscuro = plantilla Cyber (ver fixedTemplates arriba).
      return { ...p, templateId: 'cyber', colors: { ...c, background: DARK_BG, navbar: DARK_BG, secondary: mix(c.secondary, '#000000', 0.3) },
        heroTitleColor: '#FFFFFF' };
    case 'otro-color': {
      const hues = ['#E11D48', '#7C3AED', '#0EA5E9', '#16A34A', '#EA580C', '#0F766E', '#B45309', '#1D4ED8'];
      const next = hues[(hues.indexOf(c.primary.toUpperCase()) + 1 + seed) % hues.length];
      return { ...p, colors: { ...c, primary: next, secondary: mix(next, '#FFFFFF', 0.75) },
        heroTitleColor: luminance(c.background) < 0.2 ? '#FFFFFF' : next };
    }
    case 'otra-plantilla': {
      // Cyber solo se ofrece con fondo oscuro ("Más oscuro"); en claro se salta.
      const pool = isDark(p) ? ALL_TEMPLATES : ALL_TEMPLATES.filter((t) => t !== 'cyber');
      const at = Math.max(0, pool.indexOf(p.templateId));
      let next = pool[(at + 1 + seed) % pool.length];
      if (next === p.templateId) next = pool[(at + 1) % pool.length];
      if (isDark(p) && next !== 'cyber') {
        // Saliendo de Cyber, el fondo vuelve a claro para que el nombre se lea.
        return { ...p, templateId: next,
          colors: { ...c, background: mix(c.primary, '#FFFFFF', 0.94), navbar: '#FFFFFF' },
          heroTitleColor: luminance(c.primary) < 0.4 ? c.primary : '#111111' };
      }
      return { ...p, templateId: next };
    }
    case 'otra-letra': {
      const idx = ALL_FONTS.indexOf(p.heroTitleFont ?? '');
      return { ...p, heroTitleFont: ALL_FONTS[(idx + 1) % ALL_FONTS.length] };
    }
  }
}

export const isDark = (p: DesignProposal) => luminance(p.colors.background) < 0.2;

export function templateLabel(id: string): string {
  const names: Record<string, string> = {
    default: 'Atlántico', simple_live: 'Pacífico', minimal: 'Mediterráneo', fashion: 'Adriático',
    fashion_hero: 'Índico', trendy_fashion: 'Caribe', nature: 'Nature & Earth',
    premium_brand: 'Premium Brand', bauhaus: 'Bauhaus', cyber: 'Cyber',
    aurora: 'Aurora', terracota: 'Terracota', orbita: 'Órbita', bazar: 'Bazar Segunda Vida', glow: 'Glow',
  };
  return names[id] ?? id;
}

// Nombre sugerido si todavía no tiene uno.
export function suggestNames(idea: string): string[] {
  const kind = detectBusiness(idea);
  const base: Record<string, string[]> = {
    ropa: ['Hilo Norte', 'Casa Vestir', 'Tela & Co'],
    calzado: ['Paso Firme', 'Suela Norte', 'Andar & Co'],
    velas: ['Luz de Soya', 'Calma Casa', 'Cera Viva'],
    cafe: ['Grano Alto', 'Tueste Lento', 'Taza Norte'],
    postres: ['Horno Dulce', 'La Antojería', 'Miga y Azúcar'],
    joyeria: ['Brillo Fino', 'Plata Luna', 'Oro Suave'],
    belleza: ['Piel Clara', 'Ritual Natural', 'Flor de Sal'],
    tech: ['Pixel Store', 'Voltio', 'Next Gear'],
    deporte: ['Ritmo Fit', 'Pulso', 'Zona Activa'],
    arte: ['Taller Tinta', 'Papel Vivo', 'Estudio Norte'],
    mascotas: ['Patitas Felices', 'Huella Casa', 'Peludos & Co'],
    general: ['Mi Tienda', 'Casa Norte', 'La Tiendita'],
  };
  return base[kind.id] ?? base.general;
}

export function toSubdomain(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, 'y')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 30);
}

// ── Personalización libre: carrusel de plantillas, paletas y letras ──────────
export const TEMPLATE_HINTS: Record<string, string> = {
  default: 'Clásica: carrusel de banners y catálogo',
  simple_live: 'Hero grande, con energía',
  minimal: 'Sobria y centrada, mucho aire',
  fashion: 'Estilo revista, hero partido en dos',
  fashion_hero: 'Foto a la izquierda, texto a la derecha',
  trendy_fashion: 'Formas suaves, muy visual',
  nature: 'Cálida y artesanal',
  premium_brand: 'Marca premium, botones redondos',
  bauhaus: 'Editorial, tipografía enorme',
  cyber: 'Oscura con neón (siempre fondo oscuro)',
  aurora: 'Suave, título centrado y fotografía amplia',
  terracota: 'Cálida, letra serif y fotos asimétricas',
  orbita: 'Colorida, tipografía grande y bloques redondos',
  bazar: 'Roja, titular grande y fotografía editorial en blanco y negro',
  glow: 'Rosa y amarillo, formas orgánicas y categorías de color',
};

export function paletteFromColor(hex: string, dark = false): Palette {
  return paletteFromLogo([hex], dark);
}
export const isDarkPalette = (pal: Palette) => luminance(pal.background) < 0.2;

export interface PaletteOption { id: string; name: string; palette: Palette }
const EXTRA_PALETTES: [string, string][] = [['Rosa', '#DB2777'], ['Cielo', '#0284C7'], ['Menta', '#0F766E'], ['Arena', '#A16207'], ['Lavanda', '#6D28D9'], ['Coral', '#EA580C']];
export const PALETTES: PaletteOption[] = [
  ...STYLES.flatMap((s) => s.palettes.map((palette, i) => ({ id: `${s.id}-${i}`, name: s.names[i], palette }))),
  ...EXTRA_PALETTES.map(([name, hex]) => ({ id: `extra-${name.toLowerCase()}`, name, palette: paletteFromColor(hex) })),
];

export const FONTS: { token: string; label: string }[] = [
  { token: 'montserrat', label: 'Montserrat' }, { token: 'poppins', label: 'Poppins' }, { token: 'playfair', label: 'Playfair' },
  { token: 'serif', label: 'Serif' }, { token: 'oswald', label: 'Oswald' }, { token: 'bebas', label: 'Bebas' }, { token: 'lobster', label: 'Lobster' },
  { token: 'fraunces', label: 'Fraunces' },
];

const colorsFrom = (pal: Palette) => ({ primary: pal.primary, secondary: pal.secondary, background: pal.background, navbar: pal.navbar });

// Color de título que se lee: blanco en oscuro y en Premium Brand (esa plantilla
// oscurece el hero); si no, el principal cuando es fuerte, o casi negro.
const titleOn = (p: DesignProposal) =>
  isDark(p) || p.templateId === 'premium_brand' ? '#FFFFFF' : luminance(p.colors.primary) < 0.45 ? p.colors.primary : '#111111';

// Cambiar de plantilla respetando la regla: Cyber solo en oscuro, las demás solo en claro.
export function withTemplate(p: DesignProposal, templateId: string): DesignProposal {
  const c = p.colors;
  let next: DesignProposal;
  if (templateId === 'cyber' && !isDark(p)) {
    next = { ...p, templateId, colors: { ...c, background: DARK_BG, navbar: DARK_BG } };
  } else if (templateId !== 'cyber' && isDark(p)) {
    next = { ...p, templateId, colors: { ...c, background: mix(c.primary, '#FFFFFF', 0.94), navbar: '#FFFFFF' } };
  } else {
    next = { ...p, templateId };
  }
  // Entrando o saliendo de Premium Brand / oscuro, el título cambia de color; si no, se conserva.
  const recolor = next.templateId !== p.templateId && (next.templateId === 'premium_brand' || p.templateId === 'premium_brand' || isDark(next) !== isDark(p));
  return recolor ? { ...next, heroTitleColor: titleOn(next) } : next;
}

// Cambiar de paleta: una paleta oscura lleva a Cyber; en Cyber una paleta clara
// solo cambia los acentos (el fondo sigue oscuro).
export function withPalette(p: DesignProposal, pal: Palette): DesignProposal {
  if (isDarkPalette(pal)) return { ...p, templateId: 'cyber', colors: colorsFrom(pal), heroTitleColor: pal.title };
  if (p.templateId === 'cyber') {
    return { ...p, colors: { ...colorsFrom(pal), background: DARK_BG, navbar: DARK_BG }, heroTitleColor: '#FFFFFF' };
  }
  return { ...p, colors: colorsFrom(pal), heroTitleColor: p.templateId === 'premium_brand' ? '#FFFFFF' : pal.title };
}

export const withFont = (p: DesignProposal, token: string): DesignProposal => ({ ...p, heroTitleFont: token });

// Colores dichos con palabras en el chat («azul marino», «terracota»…).
const COLOR_WORDS: [RegExp, string, string][] = [
  [/azul marino|marino|navy/, '#1E3A5F', 'Azul marino'], [/azul cielo|celeste|cielo/, '#0284C7', 'Cielo'], [/azul/, '#2563EB', 'Azul'],
  [/verde oliva|oliva|olivo/, '#4D6B3C', 'Olivo'], [/menta|turquesa|aqua/, '#0F766E', 'Menta'], [/verde/, '#16A34A', 'Verde'],
  [/morado|violeta|lila|p[úu]rpura|lavanda/, '#6D28D9', 'Lavanda'], [/rosa|fucsia|pink/, '#DB2777', 'Rosa'],
  [/vino|borgo|guinda|tinto/, '#5B2333', 'Vino'], [/rojo|red/, '#DC2626', 'Rojo'], [/coral|naranja|mandarina/, '#EA580C', 'Coral'],
  [/amarillo|mostaza|dorado|oro/, '#CA8A04', 'Mostaza'], [/caf[ée]|marr[óo]n|terracota|chocolate|barro/, '#8B5E3C', 'Barro'],
  [/arena|beige|crema|hueso/, '#A16207', 'Arena'], [/negro|black/, '#111111', 'Negro'], [/gris|plata|plateado/, '#3F3F46', 'Piedra'],
];
export function colorFromText(text: string): { palette: Palette; name: string } | null {
  const t = text.toLowerCase();
  const hex = t.match(/#?([0-9a-f]{6})\b/);
  if (hex) return { palette: paletteFromColor(`#${hex[1]}`), name: 'Tu color' };
  const hit = COLOR_WORDS.find(([re]) => re.test(t));
  return hit ? { palette: paletteFromColor(hit[1]), name: hit[2] } : null;
}

// Qué paleta de la lista está puesta (por color principal); null si es un color propio.
export function paletteIdFor(p: DesignProposal): string | null {
  const hit = PALETTES.find((o) => o.palette.primary.toUpperCase() === p.colors.primary.toUpperCase());
  return hit?.id ?? null;
}

export { mix as mixColors };
