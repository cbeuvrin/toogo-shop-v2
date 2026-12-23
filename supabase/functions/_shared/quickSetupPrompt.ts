// Prompt y llamada de texto de ai-quick-setup (Gemini Flash → JSON de la tienda).
// Vive aparte para poder probar los cambios de prompt con una función de prueba
// sin crear ni tocar tiendas.
import { CREATIVE_JSON_FIELDS, creativePromptSection, type BrandColors } from './creativeDirection.ts';
import { HERO_COPY_RULES, HERO_MESSAGE_MAX, HERO_TITLE_MAX } from './heroCopy.ts';

// Templates disponibles con sus tags para que Gemini elija una
export const AVAILABLE_TEMPLATES = [
  { id: 'default', name: 'Atlántico', tags: ['versátil', 'clásico', 'cualquier tipo de tienda'] },
  { id: 'simple_live', name: 'Pacífico', tags: ['deporte', 'dinámico', 'moderno', 'streetwear'] },
  { id: 'minimal', name: 'Mediterráneo', tags: ['lujo', 'moda alta gama', 'sofisticado', 'minimalista'] },
  { id: 'fashion', name: 'Adriático', tags: ['moda', 'editorial', 'identidad visual fuerte'] },
  { id: 'fashion_hero', name: 'Índico', tags: ['moda', 'split layout', 'minimalista', 'foto grande'] },
  { id: 'trendy_fashion', name: 'Caribe', tags: ['moda premium', 'elegante', 'orgánico'] },
  { id: 'nature', name: 'Nature & Earth', tags: ['ecológico', 'outdoor', 'sustentable', 'orgánico', 'natural'] },
  { id: 'premium_brand', name: 'Premium Brand', tags: ['premium', 'café', 'oscuro', 'alta conversión'] },
  { id: 'bauhaus', name: 'Bauhaus', tags: ['arte', 'diseño', 'creativo', 'geométrico', 'editorial'] },
  { id: 'cyber', name: 'Cyber', tags: ['tech', 'gaming', 'streetwear', 'futurista', 'neón', 'digital'] },
  { id: 'aurora', name: 'Aurora', tags: ['belleza', 'bienestar', 'cuidado personal', 'suave', 'lavanda'] },
  { id: 'terracota', name: 'Terracota', tags: ['artesanal', 'hogar', 'decoración', 'cerámica', 'cálido'] },
  { id: 'orbita', name: 'Órbita', tags: ['creativo', 'colorido', 'papelería', 'accesorios', 'moderno'] },
  { id: 'bazar', name: 'Bazar Segunda Vida', tags: ['moda', 'vintage', 'segunda mano', 'streetwear', 'rojo', 'editorial'] },
  { id: 'glow', name: 'Glow', tags: ['papelería', 'cuadernos', 'plumas', 'agendas', 'colorido', 'creativo'] },
];

export interface AISetupResponse {
  template_id: string;
  store_name: string;
  primary_color: string;
  secondary_color: string;
  background_color: string;
  hero_title: string;
  hero_message: string;
  categories: string[];
  products: Array<{ title: string; price_mxn: number; description: string; category?: string }>;
  announcement: string;
  ticker?: string;
  brand?: unknown;
  logo?: unknown;
  photo?: unknown;
}

export interface PromptOwnProduct { title: string; price: number | null; description: string }

export function buildPrompt(description: string, hasUserLogo: boolean, own: PromptOwnProduct[] = [], creative: { stylePreference?: string; brandColors?: BrandColors | null } = {}): string {
  const ownList = own.map((p, i) => `${i + 1}. ${p.title}${p.price != null ? ` — $${p.price}` : ''}${p.description ? ` — ${p.description}` : ''}`).join('\n');
  return `Eres director creativo y especialista en branding para tiendas en línea. Recibes la descripción de un negocio en español y devuelves un JSON válido con la configuración inicial de su tienda y su dirección creativa.

DESCRIPCIÓN DEL NEGOCIO:
"${description}"

${own.length ? `PRODUCTOS DEL VENDEDOR (son los suyos, reales):\n${ownList}\n\n` : ''}${hasUserLogo && !creative.brandColors ? 'IMPORTANTE: También recibes la imagen del logo del usuario. ANALÍZALO y EXTRAE los 2 colores dominantes para usar como primary_color y secondary_color. El background_color debe complementarlos (típicamente claro/neutro).' : ''}

PLANTILLAS DISPONIBLES (elige UNA por id):
${AVAILABLE_TEMPLATES.map(t => `- ${t.id}: ${t.name} (${t.tags.join(', ')})`).join('\n')}

INSTRUCCIONES:
1. Analiza el rubro del negocio
2. Elige la plantilla más apropiada de la lista
3. ${creative.brandColors ? 'Usa los COLORES DE LA MARCA indicados abajo' : hasUserLogo ? 'Extrae paleta del LOGO (colores dominantes de la imagen)' : 'Sugiere paleta de colores acorde al rubro (3 hex codes)'}
4. Genera un nombre de tienda si no es obvio en la descripción
5. Escribe hero_title y hero_message según esta regla:
${HERO_COPY_RULES}
${own.length
    ? `6. Crea 2-5 categorías (en español, sin la palabra "General") que agrupen los productos del vendedor
7. En "products" devuelve EXACTAMENTE los productos del vendedor, en el mismo orden, con su título y precio tal cual (sin precio: 0). NO inventes productos ni cambies nombres o precios. Escribe para cada uno una descripción de 1-2 frases (si ya trae detalles, úsalos y no inventes datos como material o medidas) y pon en "category" una de tus categorías`
    : `6. Crea 3-5 categorías relevantes (en español, sin la palabra "General")
7. Crea 3-5 productos placeholder con título, precio en MXN realista para el mercado mexicano, descripción de 1-2 frases y en "category" una de tus categorías`}
8. Escribe "announcement" (1 frase corta para la barra superior) y "ticker" (3 o 4 frases de 2 a 4 palabras separadas por " • ") con lo importante de los productos: qué son, para qué sirven o qué los distingue. Usa solo lo que dicen la descripción y los productos. PROHIBIDO en estos textos: precios o cantidades de dinero, descuentos, ofertas, envío gratis, envíos o tiempos de entrega, garantías, devoluciones y cualquier promesa que el vendedor no haya escrito. En español.
${creativePromptSection(creative)}

RESPONDE EXCLUSIVAMENTE CON ESTE JSON, SIN markdown, SIN bloques de código, SIN texto adicional:

{
  "template_id": "string (uno de los ids de arriba)",
  "store_name": "string",
  "primary_color": "#hexcode",
  "secondary_color": "#hexcode",
  "background_color": "#hexcode",
  "hero_title": "string (2 a 4 palabras, máx ${HERO_TITLE_MAX} letras, 1 o 2 renglones con \\\\n)",
  "hero_message": "string (1 frase, máx ${HERO_MESSAGE_MAX} letras)",
  "categories": ["categoría 1", "categoría 2", "categoría 3"],
  "products": [
    {"title": "nombre", "price_mxn": 299, "description": "descripción corta", "category": "categoría 1"}
  ],
${CREATIVE_JSON_FIELDS}
  "announcement": "frase corta sobre los productos, sin precios ni promesas",
  "ticker": "frase 1 • frase 2 • frase 3"
}`;
}

async function fetchImageAsInlineData(url: string): Promise<{ mimeType: string; data: string } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const mimeType = res.headers.get('content-type') || 'image/png';
    const arrayBuffer = await res.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return { mimeType: mimeType.split(';')[0].trim(), data: btoa(binary) };
  } catch (err) {
    console.warn('[AI Setup] Failed to fetch image for vision input:', err);
    return null;
  }
}

async function requestJson(googleApiKey: string, parts: any[]): Promise<AISetupResponse> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${googleApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini error: ${res.status} ${err.substring(0, 200)}`);
  }

  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned empty response');

  // Limpiar posibles wrappers markdown
  const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  return parseLooseJson(cleaned) as AISetupResponse;

}

/** JSON.parse tolerante: recorta lo que sobre fuera de las llaves y quita comas antes de } o ]. */
export function parseLooseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    const core = start >= 0 && end > start ? text.slice(start, end + 1) : text;
    return JSON.parse(core.replace(/,\s*([}\]])/g, '$1'));
  }
}

export async function callGemini(googleApiKey: string, prompt: string, userLogoUrl?: string): Promise<AISetupResponse> {
  // Usamos Flash en vez de Pro: para este task (parsear descripción → JSON) la calidad es equivalente
  // y la cuota gratis es 60x mayor (1500/día vs 25/día). El costo en plan pagado también es ~5x menor.
  // Si hay logo del usuario, lo pasamos como inlineData para que Gemini Vision extraiga la paleta.
  const parts: any[] = [{ text: prompt }];
  if (userLogoUrl) {
    const inline = await fetchImageAsInlineData(userLogoUrl);
    if (inline) {
      parts.push({ inlineData: inline });
      console.log('[AI Setup] Logo del usuario incluido como input visual para extracción de paleta');
    }
  }

  // Gemini a veces devuelve el JSON con una coma de más o cortado. Se intenta
  // reparar y, si no se puede, se repite la llamada una vez: si no, la tienda
  // se quedaba sin contenido.
  let parsed: AISetupResponse | null = null;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
    try {
      parsed = await requestJson(googleApiKey, parts);
    } catch (e) {
      lastErr = e;
      console.warn(`[AI Setup] Respuesta de texto inválida (intento ${attempt + 1}):`, String(e).slice(0, 200));
    }
  }
  if (!parsed) throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));

  // Validar template_id contra lista permitida
  if (!AVAILABLE_TEMPLATES.find(t => t.id === parsed.template_id)) {
    console.warn(`[AI Setup] Invalid template_id "${parsed.template_id}", falling back to default`);
    parsed.template_id = 'default';
  }

  return parsed;
}

