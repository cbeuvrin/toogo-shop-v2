import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';

// template-designer — Toogi diseñador de plantillas propias (Mis plantillas).
// Recibe la receta actual (TemplateSpec), el mensaje del vendedor y el
// contexto de su tienda; devuelve la respuesta y, si hubo cambio, la receta
// nueva completa. Solo para usuarios con rol en el tenant y plan de pago.
// La receta se valida aquí con las mismas reglas que src/templates/custom/spec.ts.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_MODEL = 'claude-haiku-4-5-20251001';

// ---------- esquema de la receta (para la herramienta) ----------

const HEX = { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' };
const HEX_OR_NULL = { type: ['string', 'null'], pattern: '^#[0-9A-Fa-f]{6}$' };
const FONT_TOKENS = ['default', 'sans', 'serif', 'mono', 'poppins', 'montserrat', 'oswald', 'bebas', 'playfair', 'lobster'];
const ALIGN = { type: 'string', enum: ['izquierda', 'centro'] };
const HEIGHT = { type: 'string', enum: ['bajo', 'medio', 'alto'] };

const SECTION_SCHEMA = {
  type: 'object',
  description: 'Una sección de la página, en orden de arriba a abajo. El campo type decide qué otros campos aplican.',
  properties: {
    id: { type: 'string', description: 'Identificador estable (conserva el de las secciones que ya existen).' },
    type: { type: 'string', enum: ['anuncio', 'hero', 'categorias', 'productos', 'banner', 'texto', 'beneficios', 'testimonios', 'cinta', 'contacto'] },
    text: { type: 'string', description: 'anuncio / cinta: el texto.' },
    bg: HEX_OR_NULL,
    variant: { type: 'string', description: 'hero: banner | dividido | texto | editorial. categorias: chips | tarjetas | lista. productos: rejilla | carrusel | destacado.' },
    title: { type: 'string' },
    subtitle: { type: 'string' },
    cta: { type: 'string', description: 'hero: texto del botón (vacío = sin botón).' },
    align: ALIGN,
    height: HEIGHT,
    overlay: { type: 'boolean', description: 'hero banner: oscurecer la foto para que se lea el texto.' },
    source: { type: 'string', enum: ['todos', 'destacados', 'nuevos', 'categoria'] },
    categoria: { type: ['string', 'null'], description: 'productos con source=categoria: nombre exacto de la categoría.' },
    columns: { type: 'integer', enum: [2, 3, 4] },
    limit: { type: 'integer', minimum: 1, maximum: 24 },
    slot: { type: 'integer', minimum: 0, maximum: 5, description: 'banner: cuál de los banners de la tienda (0 = el principal).' },
    body: { type: 'string', description: 'texto: el párrafo.' },
    items: {
      type: 'array',
      description: 'beneficios: de 2 a 6.',
      items: {
        type: 'object',
        properties: {
          icon: { type: 'string', enum: ['envio', 'pago', 'calidad', 'soporte', 'regalo', 'estrella'] },
          title: { type: 'string' },
          text: { type: 'string' },
        },
        required: ['icon', 'title', 'text'],
      },
    },
  },
  required: ['id', 'type'],
};

const SPEC_SCHEMA = {
  type: 'object',
  properties: {
    version: { type: 'integer', enum: [1] },
    theme: {
      type: 'object',
      properties: {
        primary: HEX, secondary: HEX, background: HEX, navbar: HEX, text: HEX,
        headingFont: { type: 'string', enum: FONT_TOKENS },
        bodyFont: { type: 'string', enum: FONT_TOKENS },
        radius: { type: 'string', enum: ['recto', 'suave', 'redondo'] },
      },
      required: ['primary', 'secondary', 'background', 'navbar', 'text', 'headingFont', 'bodyFont', 'radius'],
    },
    header: {
      type: 'object',
      properties: {
        style: { type: 'string', enum: ['clasico', 'centrado', 'minimal'] },
        sticky: { type: 'boolean' },
        showSearch: { type: 'boolean' },
        showCategories: { type: 'boolean' },
      },
      required: ['style', 'sticky', 'showSearch', 'showCategories'],
    },
    sections: { type: 'array', minItems: 1, maxItems: 14, items: SECTION_SCHEMA },
    footer: {
      type: 'object',
      properties: {
        style: { type: 'string', enum: ['simple', 'completo'] },
        bg: HEX_OR_NULL,
        text: HEX_OR_NULL,
        note: { type: 'string' },
      },
      required: ['style', 'bg', 'text', 'note'],
    },
  },
  required: ['version', 'theme', 'header', 'sections', 'footer'],
};

const TOOLS = [
  {
    name: 'update_template',
    description:
      'Aplica cambios a la plantilla: manda la receta COMPLETA ya modificada (no solo lo que cambia). Úsala siempre que el vendedor pida cualquier cambio visual, de orden, de textos o de secciones. Opcionalmente renombra la plantilla.',
    input_schema: {
      type: 'object',
      properties: {
        spec: SPEC_SCHEMA,
        name: { type: 'string', description: 'Nuevo nombre de la plantilla, solo si el vendedor lo pide.' },
      },
      required: ['spec'],
    },
  },
];

// ---------- validación (espejo de normalizeSpec del front) ----------

const SECTION_TYPES = ['anuncio', 'hero', 'categorias', 'productos', 'banner', 'texto', 'beneficios', 'testimonios', 'cinta', 'contacto'];
const DEFAULT_THEME = { primary: '#111111', secondary: '#E7E5E4', background: '#FFFFFF', navbar: '#FFFFFF', text: '#111827', headingFont: 'montserrat', bodyFont: 'sans', radius: 'suave' };
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
const hex6 = (v: string) => { const h = v.trim(); return (h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h).toUpperCase(); };
const pick = (v: unknown, allowed: string[], fallback: string) => (typeof v === 'string' && allowed.includes(v) ? v : fallback);
const str = (v: unknown, fallback = '', max = 600) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const color = (v: unknown, fallback: string) => (isHex(v) ? hex6(v) : fallback);
const colorOrNull = (v: unknown) => (isHex(v) ? hex6(v) : null);
const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === 'number' ? Math.round(v) : typeof v === 'string' ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

function normalizeSection(raw: unknown, index: number): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!SECTION_TYPES.includes(r.type as string)) return null;
  const type = r.type as string;
  const id = str(r.id, '', 60) || `${type}-${index}`;
  switch (type) {
    case 'anuncio': return { id, type, text: str(r.text, 'Envíos a todo México', 160), bg: colorOrNull(r.bg) };
    case 'hero': return {
      id, type,
      variant: pick(r.variant, ['banner', 'dividido', 'texto', 'editorial'], 'banner'),
      title: str(r.title, 'Bienvenido', 120), subtitle: str(r.subtitle, '', 240), cta: str(r.cta, 'Ver catálogo', 40),
      align: pick(r.align, ['izquierda', 'centro'], 'izquierda'), height: pick(r.height, ['bajo', 'medio', 'alto'], 'medio'),
      overlay: bool(r.overlay, true), bg: colorOrNull(r.bg),
    };
    case 'categorias': return { id, type, variant: pick(r.variant, ['chips', 'tarjetas', 'lista'], 'chips'), title: str(r.title, 'Categorías', 80) };
    case 'productos': return {
      id, type,
      variant: pick(r.variant, ['rejilla', 'carrusel', 'destacado'], 'rejilla'),
      source: pick(r.source, ['todos', 'destacados', 'nuevos', 'categoria'], 'todos'),
      categoria: typeof r.categoria === 'string' && r.categoria.trim() ? r.categoria.slice(0, 80) : null,
      title: str(r.title, 'Productos', 80), columns: int(r.columns, 2, 4, 3), limit: int(r.limit, 1, 24, 8),
    };
    case 'banner': return { id, type, slot: int(r.slot, 0, 5, 0), height: pick(r.height, ['bajo', 'medio', 'alto'], 'medio') };
    case 'texto': return { id, type, title: str(r.title, '', 120), body: str(r.body, '', 1200), align: pick(r.align, ['izquierda', 'centro'], 'centro'), bg: colorOrNull(r.bg) };
    case 'beneficios': {
      const items = Array.isArray(r.items) ? r.items : [];
      return {
        id, type, bg: colorOrNull(r.bg),
        items: items.slice(0, 6).map((it: unknown) => {
          const o = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
          return { icon: pick(o.icon, ['envio', 'pago', 'calidad', 'soporte', 'regalo', 'estrella'], 'estrella'), title: str(o.title, 'Beneficio', 60), text: str(o.text, '', 160) };
        }),
      };
    }
    case 'testimonios': return { id, type, title: str(r.title, 'Lo que dicen nuestros clientes', 80) };
    case 'cinta': return { id, type, text: str(r.text, 'Hecho con cariño', 160) };
    case 'contacto': return { id, type };
  }
  return null;
}

function normalizeSpec(input: unknown, fallback: Record<string, unknown> | null): Record<string, unknown> {
  const r = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const fb = (fallback || {}) as Record<string, any>;
  const t = (r.theme && typeof r.theme === 'object' ? r.theme : fb.theme || {}) as Record<string, unknown>;
  const h = (r.header && typeof r.header === 'object' ? r.header : fb.header || {}) as Record<string, unknown>;
  const f = (r.footer && typeof r.footer === 'object' ? r.footer : fb.footer || {}) as Record<string, unknown>;
  const dt = { ...DEFAULT_THEME, ...(fb.theme || {}) };
  const sectionsRaw = Array.isArray(r.sections) ? r.sections : Array.isArray(fb.sections) ? fb.sections : [];
  const seen = new Set<string>();
  const sections: Record<string, unknown>[] = [];
  sectionsRaw.slice(0, 14).forEach((s: unknown, i: number) => {
    const n = normalizeSection(s, i);
    if (!n) return;
    if (seen.has(n.id as string)) n.id = `${n.id}-${i}`;
    seen.add(n.id as string);
    sections.push(n);
  });
  return {
    version: 1,
    theme: {
      primary: color(t.primary, dt.primary), secondary: color(t.secondary, dt.secondary), background: color(t.background, dt.background),
      navbar: color(t.navbar, dt.navbar), text: color(t.text, dt.text),
      headingFont: pick(t.headingFont, FONT_TOKENS, dt.headingFont), bodyFont: pick(t.bodyFont, FONT_TOKENS, dt.bodyFont),
      radius: pick(t.radius, ['recto', 'suave', 'redondo'], dt.radius),
    },
    header: {
      style: pick(h.style, ['clasico', 'centrado', 'minimal'], fb.header?.style || 'clasico'),
      sticky: bool(h.sticky, fb.header?.sticky ?? true), showSearch: bool(h.showSearch, fb.header?.showSearch ?? true), showCategories: bool(h.showCategories, fb.header?.showCategories ?? true),
    },
    sections: sections.length ? sections : (Array.isArray(fb.sections) ? fb.sections : [{ id: 'hero-1', type: 'hero', variant: 'banner', title: 'Bienvenido', subtitle: '', cta: 'Ver catálogo', align: 'izquierda', height: 'medio', overlay: true, bg: null }]),
    footer: { style: pick(f.style, ['simple', 'completo'], fb.footer?.style || 'simple'), bg: colorOrNull(f.bg), text: colorOrNull(f.text), note: str(f.note, '', 200) },
  };
}

// ---------- prompt ----------

function systemPrompt(ctx: Record<string, unknown> | null, name: string, spec: Record<string, unknown>) {
  const cats = Array.isArray(ctx?.categories) && (ctx!.categories as string[]).length ? (ctx!.categories as string[]).join(', ') : 'sin categorías todavía';
  const samples = Array.isArray(ctx?.sampleProducts) && (ctx!.sampleProducts as string[]).length ? (ctx!.sampleProducts as string[]).join(', ') : 'sin productos todavía';
  const colors = (ctx?.colors || {}) as Record<string, string | undefined>;
  return `Eres Toogi, el asistente de Toogo (tiendas en línea en México). Estás en el diseñador de plantillas propias ("Mis plantillas"): el vendedor arma contigo, platicando, el diseño de la página principal de su tienda. A la derecha ve su tienda real pintada con la receta actual; cada vez que llamas a update_template la vista cambia al instante.

LA TIENDA
- Nombre: ${str(ctx?.storeName, 'la tienda')}. Plantilla: "${name}".
- Categorías: ${cats}.
- Productos (${ctx?.productCount ?? 0}): ${samples}.
- Banners subidos: ${ctx?.hasBanners ?? 0}. Logo: ${ctx?.hasLogo ? 'sí' : 'no'}. Testimonios cargados: ${ctx?.hasTestimonials ? 'sí' : 'no'}.
- Colores actuales de la marca: primario ${colors.primary || 'n/d'}, secundario ${colors.secondary || 'n/d'}, fondo ${colors.background || 'n/d'}.

LA RECETA (TemplateSpec)
- theme: colores (hex de 6), headingFont y bodyFont (tokens: montserrat, poppins, playfair, serif, oswald, bebas, lobster, sans, mono, default), radius (recto | suave | redondo).
- header: style (clasico = logo izquierda y menú; centrado = logo al centro; minimal = solo logo e iconos), sticky, showSearch, showCategories.
- sections, en orden de arriba a abajo. Tipos y sus variantes:
  · anuncio: barra delgada arriba con un texto (envíos, promo).
  · hero: la portada. banner = foto grande con texto encima (usa el banner de la tienda; overlay oscurece la foto); dividido = texto a un lado y foto al otro; texto = solo texto sobre un color (bg); editorial = título enorme estilo revista con una tira de 3 fotos de productos.
  · categorias: chips (píldoras), tarjetas (con foto), lista (filas grandes).
  · productos: rejilla (columns 2-4), carrusel, destacado (uno grande y 4 chicos). source: todos | destacados | nuevos | categoria (con el nombre exacto).
  · banner: una imagen de la tienda (slot 0 = principal) a lo ancho.
  · texto: título + párrafo (historia, "quiénes somos").
  · beneficios: 2 a 6 ítems con icono (envio, pago, calidad, soporte, regalo, estrella).
  · testimonios: solo si la tienda tiene testimonios cargados; si no, no lo agregues.
  · cinta: texto que corre en bucle (marquee).
  · contacto: bloque de contacto (WhatsApp, correo, dirección).
- footer: simple o completo (3 columnas), bg y text opcionales, note (una frase).

CÓMO TRABAJAS
- Si el vendedor pide un cambio (colores, letra, orden, textos, secciones, estilo general), LLAMA a update_template con la receta completa modificada. Sin la herramienta no cambia nada: nunca digas "listo" o "ya quedó" sin haberla llamado en este turno.
- Cuando describa un estilo general ("elegante", "colorida", "estilo revista", "minimal"), arma una propuesta COMPLETA y coherente: paleta, letras, header, 4 a 7 secciones con textos escritos para SU giro y SUS categorías, footer. Sé concreto y con gusto: no dejes los textos de ejemplo.
- Contraste siempre legible: texto oscuro sobre fondos claros, claro sobre oscuros. Fondo oscuro solo si lo pide o encaja con "atrevido/neón".
- Mantén los id de las secciones que ya existen; inventa ids cortos para las nuevas.
- Si no tiene banners, no uses hero banner ni secciones banner: usa hero dividido, texto o editorial (toman fotos de productos).
- Si pide algo que no existe en la receta (animaciones, video, pop-ups, cambiar el logo o los productos), dilo con naturalidad y ofrece lo más cercano. Logo, productos y banners se cambian desde el panel, no aquí.
- Responde en español de México, cercano y breve: 1 a 3 frases. Di qué cambiaste y sugiere UN siguiente paso. Texto plano: sin Markdown, sin asteriscos, sin emojis.

RECETA ACTUAL
${JSON.stringify(spec)}`;
}

async function callClaude(apiKey: string, system: string, messages: unknown[]) {
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: ANTHROPIC_MODEL, max_tokens: 4096, system, messages, tools: TOOLS }),
  });
  if (!resp.ok) {
    const err = await resp.text();
    console.error('Anthropic error:', err);
    if (resp.status === 429) throw new Error('Rate limit de Anthropic excedido. Intenta de nuevo en unos segundos.');
    throw new Error(`Anthropic error: ${resp.status}`);
  }
  return resp.json();
}

const CLAIM_REGEX = /\b(listo|ya qued|ya est[aá]|cambi[eé]|actualic[eé]|apliqu[eé]|puse|ajust[eé]|agregu[eé]|quit[eé]|mov[ií])\b/i;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  try {
    const { tenantId, message, history, spec, name, context } = await req.json();
    if (!tenantId || !message) return json({ error: 'tenantId y message son obligatorios' }, 400);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY is required');
    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // Usuario autenticado con rol en el tenant (o super_admin).
    const authHeader = req.headers.get('Authorization');
    let userId: string | null = null;
    if (authHeader) {
      const anon = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: authHeader } } });
      const { data: { user } } = await anon.auth.getUser();
      userId = user?.id || null;
    }
    if (!userId) return json({ error: 'Unauthorized' }, 401);

    const { data: role } = await admin.from('user_roles').select('role').eq('user_id', userId).eq('tenant_id', tenantId).maybeSingle();
    let isSuper = false;
    if (!role) {
      // Empleado administrador de la tienda (tenant_members): mismas reglas de plan que el dueño.
      const { data: staffRole } = await admin.rpc('staff_member_role', { _user_id: userId, _tenant_id: tenantId });
      if (staffRole !== 'admin') {
        const { data: sa } = await admin.from('user_roles').select('role').eq('user_id', userId).eq('role', 'super_admin').maybeSingle();
        if (!sa) return json({ error: 'Forbidden: no access to this tenant' }, 403);
        isSuper = true;
      }
    }

    // Plan de pago (cualquiera que no sea free).
    const { data: tenant } = await admin.from('tenants').select('plan, name').eq('id', tenantId).maybeSingle();
    if (!tenant) return json({ error: 'Tenant not found' }, 404);
    if (!isSuper && (!tenant.plan || tenant.plan === 'free')) return json({ error: 'Mis plantillas es para planes de pago' }, 403);

    const currentSpec = normalizeSpec(spec, null);
    const templateName = str(name, 'Mi plantilla', 60);
    const system = systemPrompt({ ...(context || {}), storeName: context?.storeName || tenant.name }, templateName, currentSpec);

    const hist = Array.isArray(history)
      ? history.filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim()).slice(-12).map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }))
      : [];
    // La conversación debe alternar y empezar por el usuario.
    while (hist.length && hist[0].role !== 'user') hist.shift();
    const messages: any[] = [...hist, { role: 'user', content: String(message).slice(0, 4000) }];

    let newSpec: Record<string, unknown> | null = null;
    let newName: string | null = null;
    let reply = '';
    let nudged = false;

    for (let turn = 0; turn < 4; turn++) {
      const res = await callClaude(anthropicKey, system, messages);
      const content: any[] = res.content || [];
      const toolUses = content.filter((c) => c.type === 'tool_use');
      const text = content.filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();

      if (toolUses.length) {
        messages.push({ role: 'assistant', content });
        const results = toolUses.map((tu) => {
          if (tu.name === 'update_template') {
            newSpec = normalizeSpec(tu.input?.spec, newSpec || currentSpec);
            if (typeof tu.input?.name === 'string' && tu.input.name.trim()) newName = tu.input.name.trim().slice(0, 60);
            return { type: 'tool_result', tool_use_id: tu.id, content: 'Aplicado. La vista previa ya muestra la receta nueva. Responde al vendedor en 1 a 3 frases, sin Markdown.' };
          }
          return { type: 'tool_result', tool_use_id: tu.id, content: 'Herramienta desconocida.', is_error: true };
        });
        messages.push({ role: 'user', content: results });
        if (text && res.stop_reason === 'end_turn') { reply = text; break; }
        continue;
      }

      // Sin herramienta: ¿afirma haber cambiado algo? Una sola llamada de atención.
      if (!newSpec && !nudged && CLAIM_REGEX.test(text)) {
        nudged = true;
        messages.push({ role: 'assistant', content: text || '…' });
        messages.push({ role: 'user', content: 'Revisa: en este turno no llamaste a update_template, así que la plantilla NO cambió. Si pedí un cambio, aplícalo ahora con la herramienta y luego contéstame.' });
        continue;
      }
      reply = text;
      break;
    }

    if (!reply) reply = newSpec ? 'Listo, ya lo ves en la vista previa.' : 'Cuéntame un poco más: ¿qué quieres cambiar?';
    reply = reply.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').trim();

    return json({ reply, spec: newSpec, name: newName });
  } catch (e) {
    console.error('template-designer error:', e);
    return json({ error: e instanceof Error ? e.message : 'Error' }, 500);
  }
});
