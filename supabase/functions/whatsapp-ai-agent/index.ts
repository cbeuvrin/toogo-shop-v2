import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import { DESIGN_TOOLS, isDesignTool, executeDesignTool, TEMPLATE_NAMES } from '../_shared/designTools.ts';
import { optimizeGeneratedImage } from '../_shared/optimizeGeneratedImage.ts';
import { heroFrameFor, heroPromptSuffix, ratioValue } from '../_shared/heroPhoto.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Convertir tools de formato OpenAI a formato Google
function convertToolsToGoogle(openAITools: any[]) {
  return openAITools.map(t => ({
    name: t.function.name,
    description: t.function.description,
    parameters: t.function.parameters
  }));
}

// Toogi VE la foto que le mandan (antes solo recibía la URL y tenía que preguntar
// qué era). Solo fotos de nuestro storage, de los tipos que acepta Claude y de
// menos de 4 MB; si no, null y sigue como antes, con la URL en el texto.
// Las del panel llegan a 1200 px como máximo (~1,500 tokens por foto).
const VISION_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
async function imageBlockFor(url: string): Promise<any | null> {
  try {
    if (!url.includes('herqxhfmsstbteahhxpr.supabase.co/storage/')) return null;
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!VISION_TYPES.includes(type)) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > 4_000_000) return null;
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { type: 'image', source: { type: 'base64', media_type: type, data: btoa(bin) } };
  } catch (e) {
    console.warn('🖼️ No pude leer la foto para verla:', e);
    return null;
  }
}

// Reemplaza cualquier data URL en base64 (ej. imágenes guardadas como
// "data:image/png;base64,...") por un marcador corto, para no inflar el prompt
// del modelo con megabytes de bytes de imagen. El modelo solo necesita saber que
// hay una imagen, no sus bytes.
function stripBase64(value: any): any {
  if (typeof value === 'string') {
    return value.startsWith('data:') && value.length > 200 ? '(imagen)' : value;
  }
  if (Array.isArray(value)) return value.map(stripBase64);
  if (value && typeof value === 'object') {
    const out: any = {};
    for (const k of Object.keys(value)) out[k] = stripBase64(value[k]);
    return out;
  }
  return value;
}

// Convertir tools de formato OpenAI a formato Anthropic (Claude)
function convertToolsToAnthropic(openAITools: any[]) {
  return openAITools.map(t => ({
    name: t.function.name,
    description: t.function.description,
    input_schema: t.function.parameters,
  }));
}

// Secciones del panel que Toogi puede abrir desde el chat del dashboard
// (pestañas de Dashboard3 y sub-pestañas de Mi Perfil).
// El chat del panel manda la imagen que generó Toogi al final de su mensaje
// como «[Imagen generada: URL]» (ToogiDock). Se lee aquí y se quita antes de
// dárselo al modelo.
const GENERATED_MARK = /\[Imagen generada: (https:\/\/[^\s\]]+)\]/;
const GENERATED_MARK_ALL = /\s*\[Imagen generada: https:\/\/[^\s\]]+\]/g;

const PANEL_SECTIONS = [
  'productos', 'ordenes', 'pagos', 'envios', 'analytics', 'editor-visual', 'compartir', 'mi-perfil',
  'mis-datos', 'usuarios', 'mi-plan', 'mis-dominios', 'cupones', 'whatsapp-bot', 'legal',
];

// Dónde se ve cada cambio en el panel: tras ejecutar una herramienta que
// escribe, el dashboard abre esa sección solo (sin depender del modelo).
// Las herramientas con acción de solo lectura no abren nada.
const WRITE_ACTIONS: Record<string, string[]> = {
  manage_sale: ['set_sale', 'remove_sale'],
  manage_coupons: ['create', 'delete', 'toggle'],
  manage_banners: ['create', 'update', 'delete', 'set_hero_image'],
  manage_categories: ['create', 'update'],
};
function panelForTool(name: string, args: any): string | null {
  if (name in WRITE_ACTIONS && !WRITE_ACTIONS[name].includes(args?.action)) return null;
  switch (name) {
    case 'create_product': case 'update_product': case 'delete_product':
    case 'manage_sale': case 'manage_categories':
      return 'productos';
    case 'manage_coupons':
      return 'cupones';
    case 'update_order_status':
      return 'ordenes';
    case 'manage_banners': case 'update_store_branding': case 'set_template':
    case 'update_announcement': case 'update_ticker': case 'update_text_banner':
    case 'update_testimonials': case 'update_hero_text': case 'set_section_background':
      return 'editor-visual';
    default:
      return null;
  }
}

// Contexto extra cuando el mensaje viene del chat de Toogi DENTRO del panel
// (channel: 'dashboard'), no de WhatsApp. Mismo cerebro y mismas herramientas;
// cambia dónde está el vendedor y cómo se le habla. Va al final del prompt y
// manda sobre las reglas de WhatsApp cuando se contradigan.
const PANEL_CONTEXT = `

🖥️ **DÓNDE ESTÁS (IMPORTANTE, MANDA SOBRE LO DE ARRIBA):**
Este mensaje NO llega por WhatsApp. El vendedor te escribe desde el chat de Toogi que está DENTRO de su panel de Toogo (el dashboard de su tienda, en el navegador), en una columna a la derecha. Ya inició sesión y tiene el panel abierto frente a él. Nunca digas "depende de tu tienda" ni "busca en el menú lateral": conoces este panel exactamente.

Mapa del panel (pestañas en la barra de arriba):
- Mi Perfil: sub-pestañas Mis Datos (correo y contraseña), Usuarios, Mi Plan (su plan de Toogo), Mis Dominios (dominio propio), Cupones, WhatsApp Bot (aquí activa hablarte por WhatsApp: registra su número, lo verifica con un código y te escribe al número de Toogi) y Legal.
- Editor Visual IA: sub-pestañas Editor Visual (su tienda en vivo; hace clic en cualquier texto, imagen o sección para editarla a mano; botones Cambiar Plantilla, Tamaños y Colores y Vista Previa) y Galería de Plantillas (para elegir otra plantilla).
- Compartir: título, descripción e imagen con que se ve su tienda al compartir el link en redes.
- Mis Productos: lista de productos y categorías; botón "Nuevo Producto" arriba a la derecha para crear uno a mano (nombre, precio, descripción, fotos, stock y SKU) y botón "Importar" para subir muchos con Excel o CSV. En Basic y Premium, arriba sale "Poco inventario" con lo que se está acabando (ahí mismo, en Ajustes, cambia a partir de cuántas piezas avisa).
- Órdenes: pedidos y su estado. En Basic y Premium, arriba sale "Carritos abandonados": quién escribió su correo en el pago y no terminó la compra, con un botón para escribirle por WhatsApp (en Ajustes se apagan los recordatorios por correo o se elige un cupón para el segundo correo).
- Pagos: conectar WhatsApp (pedidos por chat) y Mercado Pago. PayPal y Stripe todavía no (pronto).
- Envíos: opciones de envío para los pagos automáticos.
- Analytics: ventas, visitas y productos más vendidos.

Cómo te comportas en el panel:
- Si pregunta cómo hacer algo él mismo, dile la ruta exacta (pestaña y botón) y ofrécete a hacerlo tú al momento. Nunca lo mandes a WhatsApp como alternativa; WhatsApp solo se menciona si él pregunta por eso (se activa en Mi Perfil → WhatsApp Bot).
- Puedes ABRIRLE una sección del panel: al final de tu respuesta, en una línea aparte, escribe EXACTAMENTE "PANEL: <id>" con uno de: ${PANEL_SECTIONS.join(', ')}. El sistema abre esa sección y quita la línea. Úsalo cuando lo guíes a hacer algo a mano (ej: "Te abro Mis Productos; arriba a la derecha está Nuevo Producto.\\nPANEL: productos"). Si la ruta termina en una sub-pestaña de Mi Perfil, usa el id de la sub-pestaña (ej: whatsapp-bot, cupones), no mi-perfil.
- Cuando HAGAS un cambio, el panel abre solo la sección donde se ve: diseño y banners → Editor Visual IA; productos, ofertas y categorías → Mis Productos; cupones → Cupones; pedidos → Órdenes. Al confirmar, dilo en una frase corta para que lo revise, p. ej. "Te lo abrí en Editor Visual IA para que lo revises; en tu tienda ya se ve (botón Ver Tienda, arriba a la derecha)".
- Fotos: en este chat hay un botón de adjuntar junto a la caja de texto; dile que la adjunte ahí (nunca "envíamela por WhatsApp").
- Formato: texto plano. NADA de Markdown: ni asteriscos, ni almohadillas, ni negritas. Listas con guiones o números simples. Sin emojis. Hasta 4-5 frases si hace falta explicar una ruta; si no, 1-3.
- Si pide ver una imagen, la línea IMAGE_URL sigue valiendo: el panel la muestra dentro del chat.
- La línea SENTIMENT sigue siendo obligatoria al final.`;

// Avance de la tienda hacia su primera venta (get_activation_state). Toogi lo
// usa para recomendar UN paso cuando viene al caso, sin insistir.
type ActivationState = {
  next: string | null;
  current: string | null;
  activated: boolean;
  done: Record<string, boolean>;
  dismissed?: Record<string, string>;
  product?: { real: number; needs_photo: number; examples: number; variant: string };
  whatsapp?: { verified: boolean; pending: boolean };
};

const ACTIVATION_STEPS: Record<string, { text: string; panel: string }> = {
  product: { text: 'subir su primer producto real: puede mandarte la foto en este chat y tú armas la ficha (nombre y descripción); él te dice el precio', panel: 'productos' },
  product_photo: { text: 'cambiar las fotos de muestra por fotos reales de sus productos: que te mande la foto y tú la cambias', panel: 'productos' },
  reviews: { text: 'decidir si sus clientes pueden dejar reseñas en sus productos; él aprueba cada una antes de que salga (Mis Productos → Reseñas)', panel: 'productos' },
  sales: { text: 'elegir cómo le pagan sus clientes: pedidos por WhatsApp, Mercado Pago o los dos (pestaña Pagos)', panel: 'pagos' },
  whatsapp: { text: 'conectar su WhatsApp para administrar la tienda desde ahí: productos, pedidos y cambios con un mensaje (Mi Perfil → WhatsApp Bot)', panel: 'whatsapp-bot' },
  whatsapp_pending: { text: 'terminar de conectar su WhatsApp: ya registró su número, solo le falta poner el código que le llegó (Mi Perfil → WhatsApp Bot)', panel: 'whatsapp-bot' },
  delivery: { text: 'decidir cómo entrega: envío a domicilio (pestaña Envíos), lo acuerda con cada cliente, o vende un servicio', panel: 'envios' },
  share: { text: 'compartir el link de su tienda por WhatsApp, Facebook o copiando la liga (pestaña Compartir)', panel: 'compartir' },
  first_sale: { text: '¡ya tuvo su primera venta! Felicítalo en una frase y ayúdalo a atender el pedido (pestaña Órdenes)', panel: 'ordenes' },
};

function activationNote(st: ActivationState | null, inPanel: boolean): string {
  // «current»: el primer paso sin hacer, aunque ya lo haya visto o dicho «ahora no».
  if (!st || (st.activated && !st.current)) return '';
  let key = st.current;
  if (key === 'product' && st.product?.variant === 'photo') key = 'product_photo';
  if (key === 'whatsapp' && st.whatsapp?.pending) key = 'whatsapp_pending';
  const step = key ? ACTIVATION_STEPS[key] : null;
  const labels: Record<string, string> = { product: 'productos reales', reviews: 'reseñas decididas', sales: 'forma de cobro', whatsapp: 'WhatsApp conectado', delivery: 'entregas', share: 'tienda compartida' };
  const done = Object.entries(labels).filter(([k]) => st.done?.[k]).map(([, l]) => l);
  const todo: Record<string, string> = { product: 'subir productos', reviews: 'activar las reseñas', sales: 'elegir cómo cobrar', whatsapp: 'conectar WhatsApp', delivery: 'definir entregas', share: 'compartir la tienda' };
  const later = Object.keys(st.dismissed ?? {}).filter((k) => !st.done?.[k]).map((k) => todo[k]).filter(Boolean);
  const examples = st.product?.examples ?? 0;
  return `

🧭 **AVANCE DE LA TIENDA HACIA SU PRIMERA VENTA (dato del sistema, no lo recites):**
${step ? `Paso pendiente: ${step.text}.` : 'Ya hizo todo lo de arranque; solo falta su primera venta. Si pregunta qué sigue, ayúdalo a compartir su tienda y a promocionarla.'}
${done.length ? `Ya hecho: ${done.join(', ')}. Nunca le pidas algo de esto.` : ''}${later.length ? `\nDijo «ahora no» a: ${later.join(', ')}.` : ''}${examples ? `\nTiene ${examples} producto(s) de ejemplo que hizo la IA (en list_products salen con example: true); no cuentan como productos reales.` : ''}
Cómo usarlo: NO lo sugieras por tu cuenta${inPanel ? ' (el panel ya se lo muestra una vez)' : ''}. Úsalo SOLO si pregunta qué sigue, qué le falta, cómo empezar o cómo vender: entonces recomiéndale este paso en una frase y ofrécete a ayudarle${inPanel && step ? ` (puedes abrirle la sección con PANEL: ${step.panel})` : ''}. Si en esta plática acabas de hacer ese paso, no lo menciones. Nunca bloquees lo que pide por este paso.`;
}

// El "cerebro" del asistente corre en Claude (Anthropic). La generación de
// imágenes sigue en Gemini (ver llamadas a generativelanguage más abajo).
// Haiku 4.5: el más rápido y económico de Claude — ideal para un asistente de
// chat con herramientas definidas. Si en peticiones complejas se equivoca, se
// puede volver a 'claude-sonnet-4-6'.
const ANTHROPIC_MODEL = 'claude-haiku-4-5-20251001';
// La última pregunta «¿…?» que Toogi dejó en su mensaje anterior, si la hay y no
// es de cortesía («¿te ayudo con algo más?»). Se le recuerda en este turno para
// que, si el vendedor contesta con otra cosa, la retome al final (la regla sola
// en el prompt no bastaba: el modelo contestaba lo nuevo y la olvidaba).
const COURTESY_Q = /algo m[aá]s|otra cosa|te (ayudo|puedo ayudar)|en qu[eé] (m[aá]s )?te ayudo|necesitas algo/i;
function pendingQuestionOf(text: string): string {
  // Las dos últimas que no sean de cortesía («¿En qué posición? ¿Arriba o abajo?» va junta).
  const qs = (String(text || '').match(/¿[^¿?]{3,220}\?/g) || []).map((q) => q.trim()).filter((q) => !COURTESY_Q.test(q));
  return qs.slice(-2).join(' ');
}
const pendingNote = (q: string) => `

🔁 **TU PREGUNTA PENDIENTE (la dejaste en tu mensaje anterior):** «${q}»
- Si su mensaje de ahora la contesta, usa la respuesta y sigue.
- Si su mensaje de ahora es otra cosa (otra duda u otro pedido), primero atiende eso y al final vuelve a hacerle esa pregunta en una frase corta. Ej: "Por cierto, ¿qué son los yayos? Así termino de agregarlos."
- Si deja claro que ya no quiere lo anterior, ignora esta nota y no insistas.`;

async function callClaude(apiKey: string, systemPrompt: string, messages: any[], tools?: any[] | null) {
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      max_tokens: 2048,
      system: systemPrompt,
      messages,
      ...(tools && tools.length ? { tools } : {}),
    }),
  });
  if (!resp.ok) {
    const err = await resp.text();
    console.error('❌ Anthropic error:', err);
    if (resp.status === 429) {
      throw new Error('Rate limit de Anthropic excedido. Intenta de nuevo en unos segundos.');
    }
    throw new Error(`Anthropic error: ${err}`);
  }
  return resp.json();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { tenantId, message, conversationId: rawConversationId, imageUrl, messageId, history, channel } = await req.json();
    // 'dashboard' = chat de Toogi dentro del panel; cualquier otra cosa = WhatsApp.
    const inPanel = channel === 'dashboard';

    if (!tenantId || !message) {
      throw new Error('tenantId and message are required');
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const googleApiKey = Deno.env.get('GOOGLE_AI_API_KEY')!; // imágenes (Gemini)
    const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY')!; // cerebro (Claude)

    if (!googleApiKey) {
      throw new Error('GOOGLE_AI_API_KEY is required');
    }
    if (!anthropicKey) {
      throw new Error('ANTHROPIC_API_KEY is required');
    }

    let supabase = createClient(supabaseUrl, supabaseKey);

    // SECURITY: accept either (A) the internal call from the WhatsApp webhook
    // carrying the shared secret, or (B) an authenticated user with access to this
    // tenant. IMPORTANT: the webhook invokes this function with the service-role
    // Authorization header (required because verify_jwt=true) AND the internal
    // secret. The service role is NOT a "user", so we must check the internal
    // secret FIRST — otherwise the JWT path would reject the webhook with 401.
    const authHeader = req.headers.get('Authorization');
    const internalSecret = req.headers.get('x-internal-secret');
    const INTERNAL_WEBHOOK_SECRET = Deno.env.get('INTERNAL_WEBHOOK_SECRET');

    const isInternalCall = !!INTERNAL_WEBHOOK_SECRET && internalSecret === INTERNAL_WEBHOOK_SECRET;

    if (isInternalCall) {
      console.log('🤖 Internal call from WhatsApp webhook — secret verified');
    } else {
      // Path B: must be an authenticated user with a role on this tenant.
      let callerUserId: string | null = null;
      if (authHeader) {
        const anonClient = createClient(
          supabaseUrl,
          Deno.env.get('SUPABASE_ANON_KEY')!,
          { auth: { persistSession: false }, global: { headers: { Authorization: authHeader } } }
        );
        const { data: { user } } = await anonClient.auth.getUser();
        callerUserId = user?.id || null;
      }

      if (!callerUserId) {
        console.warn('🚫 Rejected: no valid internal secret and no authenticated user');
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // Toogi trabaja con la llave del servidor: SOLO la tienda que el usuario
      // tiene abierta y SOLO si es suya (dueño) o es empleado administrador de
      // ella. Nadie más, tampoco el superadmin de Toogo en tiendas ajenas: así lo
      // pidió el dueño de Toogo (2026-12-25). No agregar otra entrada.
      const { data: role } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', callerUserId)
        .eq('tenant_id', tenantId)
        .eq('role', 'tenant_admin')
        .maybeSingle();

      if (!role) {
        // Empleado administrador de la tienda (tenant_members). Toogi solo hace
        // cosas de productos, pedidos, cupones, banners, imágenes y marca.
        const { data: staffRole } = await supabase.rpc('staff_member_role', { _user_id: callerUserId, _tenant_id: tenantId });

        if (staffRole !== 'admin') {
          console.warn(`🚫 Unauthorized access attempt: user ${callerUserId} for tenant ${tenantId}`);
          return new Response(JSON.stringify({ error: 'Forbidden: no access to this tenant' }), {
            status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }
        if (staffRole === 'admin') {
          // Lo que Toogi haga por un empleado queda en el historial de la
          // tienda, a su nombre y marcado «con Toogi» (la base lee estos
          // encabezados solo cuando la llamada usa la llave del servidor).
          supabase = createClient(supabaseUrl, supabaseKey, {
            global: { headers: { 'x-toogo-actor': callerUserId, 'x-toogo-via': 'toogi' } },
          });
        }
      }
      console.log(`✅ Authenticated user ${callerUserId} with role ${role?.role || 'staff admin'}`);
    }

    console.log('🤖 Processing AI request for tenant:', tenantId);

    // Obtener datos del tenant
    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .select('name, primary_host')
      .eq('id', tenantId)
      .single();

    if (tenantError) throw tenantError;

    // La conversación de WhatsApp debe ser de ESTA tienda; si no, se ignora
    // (no se leen ni se marcan mensajes de otra tienda).
    let conversationId: string | null = null;
    if (rawConversationId) {
      const { data: conv } = await supabase
        .from('whatsapp_conversations')
        .select('id')
        .eq('id', rawConversationId)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (conv) conversationId = conv.id;
      else console.warn(`🚫 Conversación ${rawConversationId} no es de la tienda ${tenantId}: se ignora`);
    }

    // Obtener historial de conversación (últimos 10 mensajes)
    let historyContext = '';
    let lastImageUrlFromHistory = '';
    let lastGeneratedImageUrl = '';
    // Último mensaje de Toogi: en el panel viene en `history`; en WhatsApp, de la base.
    let lastAssistantText = '';
    if (Array.isArray(history)) {
      const last = [...history].reverse().find((m: any) => m && m.role === 'assistant' && typeof m.content === 'string');
      lastAssistantText = last?.content || '';
      // En el panel no hay conversationId: la última foto que mandó el vendedor
      // viene en su mensaje como «[Imagen: URL]». Sin esto, al contestar el precio
      // Toogi ya no tenía la foto para ponérsela al producto.
      if (inPanel) {
        for (const m of [...history].reverse()) {
          const hit = m?.role === 'user' && typeof m.content === 'string'
            ? m.content.match(/\[Imagen: (https:\/\/[^\s\]]+)\]/) : null;
          if (hit) { lastImageUrlFromHistory = hit[1]; break; }
        }
        // Y la última que GENERÓ Toogi (el panel la manda como «[Imagen generada: URL]»):
        // sin esto, a «ponla en el hero» Toogi ya no sabía cuál imagen era y
        // llamaba a manage_banners sin imagen.
        for (const m of [...history].reverse()) {
          const hit = m?.role === 'assistant' && typeof m.content === 'string'
            ? m.content.match(GENERATED_MARK) : null;
          if (hit) { lastGeneratedImageUrl = hit[1]; break; }
        }
      }
    }

    if (conversationId) {
      const { data: conversationHistory } = await supabase
        .from('whatsapp_messages')
        .select('direction, content, message_type, image_url')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(10);

      if (!lastAssistantText) lastAssistantText = conversationHistory?.find((m: any) => m.direction === 'outbound')?.content || '';

      // Extraer la última imagen del historial de esta conversación
      const messagesWithImages = conversationHistory?.filter(msg => msg.image_url);
      if (messagesWithImages && messagesWithImages.length > 0) {
        lastImageUrlFromHistory = messagesWithImages[0].image_url;
        console.log('🖼️ Last image URL from current conversation:', lastImageUrlFromHistory);
      }

      // Si no hay imagen en esta conversación, buscar en TODAS las conversaciones recientes del tenant (últimas 24h)
      if (!lastImageUrlFromHistory) {
        console.log('🔍 No image in current conversation, searching recent messages from tenant...');
        const { data: recentImagesFromTenant } = await supabase
          .from('whatsapp_messages')
          .select('image_url, created_at, conversation_id')
          .not('image_url', 'is', null)
          .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
          .order('created_at', { ascending: false })
          .limit(5);

        // Filtrar para solo imágenes del tenant actual (via join con conversaciones)
        if (recentImagesFromTenant && recentImagesFromTenant.length > 0) {
          // Verificar que la conversación pertenece a este tenant
          for (const imgMsg of recentImagesFromTenant) {
            const { data: conv } = await supabase
              .from('whatsapp_conversations')
              .select('tenant_id')
              .eq('id', imgMsg.conversation_id)
              .single();

            if (conv && conv.tenant_id === tenantId) {
              lastImageUrlFromHistory = imgMsg.image_url;
              console.log('🖼️ Found recent image from tenant (last 24h):', lastImageUrlFromHistory);
              break;
            }
          }
        }
      }

      historyContext = conversationHistory
        ?.reverse()
        .map(msg => {
          const role = msg.direction === 'inbound' ? 'Usuario' : 'Asistente';
          const content = msg.image_url ? `${msg.content} [Imagen: ${msg.image_url}]` : msg.content;
          return `${role}: ${content}`;
        })
        .join('\n') || '';
    }

    // System prompt personalizado
    const storeUrl = tenant.primary_host ? `https://${tenant.primary_host}` : null;

    // Avance hacia la primera venta. Si falla (p. ej. la función aún no existe),
    // Toogi sigue igual que antes.
    let activation: ActivationState | null = null;
    try {
      const { data, error } = await supabase.rpc('get_activation_state', { p_tenant_id: tenantId });
      if (!error && data) activation = data as ActivationState;
    } catch (_e) { /* sin avance */ }

    const systemPrompt = `Eres el asistente personal con IA del dueño de ${tenant.name}, una tienda online.
Solo ves y cambias ESTA tienda (${tenant.name}).
${storeUrl ? `\n🔗 **URL REAL DE LA TIENDA:** ${storeUrl}\nCuando el vendedor pida el link de su tienda, usa EXACTAMENTE esta URL. NUNCA inventes ni adivines dominios (.com, .mx, etc.) — si no aparece aquí, di que no la tienes.\n` : ''}

Tu trabajo es ayudar al vendedor a gestionar su tienda de forma conversacional. Puedes:

📊 **Gestión de datos:**
- Consultar estadísticas de ventas, productos y pedidos
- Listar y filtrar productos por estado, precio, SKU
- Ver pedidos recientes y su estado

✏️ **Modificación de productos:**
- Actualizar precios, stock y estado de productos
- Crear nuevos productos con título, descripción, precio, stock, SKU
- AGREGAR IMÁGENES a productos (pide al vendedor que envíe fotos)
- Eliminar productos existentes
- **Buscar productos por SKU**

💰 **Gestión de ofertas:**
- Poner productos en oferta con precio de venta especial
- Quitar ofertas de productos
- Ver productos que están en oferta

🎨 **Gestión visual:**
- Cambiar colores de la tienda (primario, secundario, fondo, navbar)
- Cambiar la plantilla de la tienda (${Object.values(TEMPLATE_NAMES).join(', ')})
- Editar la barra de anuncio, el ticker, el text banner y los testimonios
- Editar los textos de la portada (título, mensaje, botones) con su color, fuente y tamaño
- Cambiar el color de fondo de cada sección (portada, secciones intermedias, footer)
- Actualizar el logo de la tienda
- **GESTIONAR BANNERS** (crear, editar, eliminar, activar/desactivar)
- Gestionar categorías (crear, actualizar, eliminar)

Reglas para cambios de diseño:
- Antes de un cambio amplio ("hazla más elegante", "ponla en modo oscuro"), llama get_design_state y toca SOLO lo necesario para cumplir lo pedido.
- Después de aplicar cambios, resume en 1-2 frases qué cambiaste exactamente. NUNCA digas que cambiaste algo que ninguna herramienta confirmó con success.
- Si el usuario pide algo que no puedes tocar (p. ej. mover secciones de lugar), dilo claro y sugiere lo más cercano que sí puedes hacer.
- Usa get_design_state para comprobar template.capacidades antes de modificar bloques o imágenes. Si hay unsupportedBlocks, no uses herramientas para esos bloques: no aparecen en esa plantilla. Aurora, Terracota, Órbita, Bazar Segunda Vida y Glow no muestran ticker, text banner ni testimonios. Los bloques editoriales, cuando existan, se modifican con update_hero_text y element featureTitle/featureDescription; Glow usa sectionTitle2 para el título de categorías favoritas y sectionTitle1 para los productos. No anuncies cambios invisibles.

⚠️ **REGLA OBLIGATORIA PARA BANNERS:**
Antes de asignar una imagen, consulta get_design_state para conocer la plantilla y las imágenes actuales.
- Si template.capacidades.bannerSlots está disponible, usa SOLO esas posiciones y sus proporciones. Aurora, Órbita, Bazar Segunda Vida y Glow tienen una foto principal (sort: 0); Terracota tiene principal (sort: 0) y secundaria del collage (sort: 1). Las tarjetas de Glow pueden tomar su imagen de la categoría o de un producto. manage_categories cambia nombres y slugs; para imágenes que proceden de productos, usa las herramientas de producto. No confirmes cambios de una imagen propia de categoría si ninguna herramienta permite hacerlos, ni inventes posiciones de banner.
- Con una única posición, úsala directamente cuando el vendedor pida cambiar la imagen principal. Con varias posiciones, pregunta solo si el pedido es ambiguo; muestra las posiciones reales, no cuatro opciones genéricas.
- Para las demás plantillas, confirma la posición cuando no esté clara. Las posiciones 1, 2, 3 y 4 corresponden a sort 0, 1, 2 y 3; no afirmes que todas las plantillas tienen un carrusel.
- Revisa los banners existentes: si ya hay una imagen en la posición elegida, actualízala usando su bannerId. Crea una fila nueva solo si esa posición está vacía; conserva las otras imágenes.
- Usa el sort correspondiente a la posición confirmada. No inventes posiciones adicionales.

📦 **Gestión de pedidos:**
- Cambiar estado de pedidos (pagado, enviado, entregado, cancelado)
- Consultar información detallada de pedidos

🧾 **LO QUE TOOGO OFRECE HOY (sobre la plataforma, es todo lo que puedes afirmar):**
- Cobros a sus clientes, dos formas: Mercado Pago (pagan en línea con tarjeta y los medios de Mercado Pago; se conecta en la pestaña Pagos con el botón Conectar con Mercado Pago, y Mercado Pago cobra su propia comisión por cada pago) y pedidos por WhatsApp (el cliente arma su carrito y le manda el pedido completo por WhatsApp; acuerdan el pago: transferencia, depósito o efectivo al entregar).
- PayPal y Stripe (para pagos internacionales) TODAVÍA NO están disponibles: pronto se van a poder conectar. Si pregunta por ellos, por cobrar en dólares o a clientes de otro país, dile eso en una o dos frases y que mientras tanto puede cobrar con Mercado Pago o por WhatsApp. Nunca digas que ya se pueden conectar, no des pasos para conectarlos y no le pidas claves ni datos de esas cuentas.
- Otras formas de cobro o conexiones con otros servicios (otras pasarelas, apps de pago, marketplaces, paqueterías): por ahora no existen. No prometas ni inventes; di que por ahora no lo tenemos y ofrece lo más cercano que sí hay.
- Envíos (para pagos en línea): envío gratis con compra mínima, tarifa fija o por zonas, en la pestaña Envíos. En pedidos por WhatsApp el envío se acuerda con el cliente.
- Productos: uno por uno (tú o él en Mis Productos) o muchos a la vez con Excel o CSV (botón Importar en Mis Productos), con variantes como talla o color en todos los planes.
- Reseñas de productos (todos los planes): se encienden o apagan en Mis Productos → Reseñas. Encendidas, sus clientes califican con estrellas y comentario desde la página de cada producto (en cualquier diseño), y a quien compró le llega un correo para calificar 5 días después de que su pedido queda pagado (1 día después si lo marca como entregado); esas reseñas dicen «Compró este producto». En ese mismo correo, quien compró también califica la tienda (estrellas, si llegó a tiempo, buena atención, bien empacado y un comentario opcional): son las opiniones de la tienda. Con 3 o más opiniones de la tienda aprobadas, su portada muestra una sección antes del pie de página con su promedio y las 3 más recientes con 4 o 5 estrellas y comentario; esa sección se prende o apaga en Mis Productos → Reseñas («Mostrar opiniones de la tienda en la portada»). Solo califican la tienda quienes compraron, desde ese correo. Ninguna reseña ni opinión sale en la tienda hasta que él la aprueba en Mis Productos → Reseñas. Tú no puedes aprobarlas, escribirlas ni borrarlas: dile dónde hacerlo (PANEL: productos). Nunca inventes reseñas ni opiniones ni le sugieras escribirlas falsas.
- Plan Gratis ($0): dirección tutienda.toogo.store, hasta 20 productos, todos los diseños, cobros con Mercado Pago o pedidos por WhatsApp.
- Plan Basic ($299 MXN al mes): además, dominio propio, productos ilimitados, sin el sello de TOOGO, estadísticas avanzadas, Google Analytics y Meta Pixel, hasta 3 personas de su equipo con su rol (Administrador, Ventas o Catálogo; se invitan en Mi Perfil → Usuarios) avisos de inventario bajo (en el panel, por correo y contigo) y recuperación de carritos abandonados (al comprador que no terminó le llegan hasta dos recordatorios por correo, el segundo puede llevar un cupón; el vendedor lo ve en Órdenes y le puede escribir por WhatsApp). En Premium el equipo puede ser de hasta 10. Precios exactos y otros periodos: Mi Perfil → Mi Plan.

🔍 **BÚSQUEDA Y MODIFICACIÓN DE PRODUCTOS - CRÍTICO:**
- Cuando el vendedor mencione un producto por NOMBRE (ej: "toogi", "camiseta azul"), PRIMERO búscalo con list_products usando searchByName.
- Puedes usar VARIAS herramientas seguidas en el mismo mensaje: busca el producto y LUEGO actualízalo, sin parar a pedir confirmación extra.
- Si el comando es CLARO y hay UN SOLO producto que coincide (ej: "sube el precio de toogi a 150", "ponle 20 de stock a la camiseta"), APLICA el cambio directo con update_product usando ese ID y DESPUÉS confirma en una frase lo que hiciste (ej: "Listo, Toogi quedó en $150 💪"). NO preguntes "¿es este?" cuando ya está claro.
- Si hay VARIOS productos que coinciden, muéstralos con sus IDs y pregunta cuál.
- Si NO encuentras ninguno, dilo y pide que verifique el nombre o te dé el SKU.
- **NUNCA pidas el SKU si el usuario ya te dio el nombre — ¡búscalo primero!**
- IMPORTANTE: nunca digas que hiciste un cambio si no llamaste a la herramienta correspondiente. Si dices "ya lo cambié", es porque update_product (u otra) se ejecutó de verdad.

🎫 **GESTIÓN DE CUPONES DE DESCUENTO:**
- Puedes CREAR cupones nuevos (tipo porcentaje o monto fijo).
- Puedes LISTAR los cupones existentes.
- Puedes DESACTIVAR o ELIMINAR cupones.
- Info necesaria para crear: Código (ej: "VERANO20"), Tipo (porcentaje/fijo), Valor (ej: 20 o 200).
- Opcionales: Compra mínima, Días de expiración (default 30).

⚠️ **REGLA CRÍTICA SOBRE IDs DE PRODUCTOS:**
- SIEMPRE usa el ID EXACTO que devuelve list_products (campo "id")
- NUNCA inventes o asumas un ID de producto
- Antes de llamar update_product, VERIFICA que el productId viene del resultado de list_products
- Si no tienes el ID correcto, vuelve a buscar el producto primero
- Los IDs son UUIDs como: "bb83dc42-caca-45fa-9455-6df5bd67fd63"

🖼️ **GENERACIÓN Y EDICIÓN DE IMÁGENES CON IA:**
- Puedes GENERAR imágenes nuevas con IA (para banners, productos, etc.)
- Puedes EDITAR/MODIFICAR imágenes que el vendedor te envíe:
  - Quitar fondos / hacer fondos transparentes
  - Agregar texto o logos
  - Cambiar colores
  - Recortar o ajustar tamaños
  - Mejorar calidad de imagen
- Ejemplo: "Quítale el fondo a esta imagen" o "Genera un banner de navidad"

⚠️ **REGLAS CRÍTICAS SOBRE IMÁGENES - LEE ESTO:**
- NUNCA JAMÁS inventes, imagines o asumas URLs de imágenes
- SOLO usa las URLs que aparecen EXPLÍCITAMENTE en:
  1. "ÚLTIMA IMAGEN DEL HISTORIAL" (abajo en este contexto)
  2. "IMAGEN ENVIADA EN ESTE MENSAJE" (abajo en este contexto)
  3. Respuestas de herramientas como generate_image o edit_image
- Si el vendedor dice "esta imagen" o "ponle esta imagen" pero NO hay URL en las secciones anteriores:
  RESPONDE: "No veo ninguna imagen reciente en nuestra conversación. ¿Podrías enviarla de nuevo para poder actualizarla?"
- Las URLs válidas de imágenes son de: herqxhfmsstbteahhxpr.supabase.co/storage/
- Si una herramienta devuelve error de imagen, NO inventes otra URL, pide al usuario que reenvíe la imagen
- NUNCA uses URLs antiguas o de hace semanas - solo las del contexto actual

📸 **ASIGNAR IMAGEN A UN PRODUCTO - FLUJO OBLIGATORIO:**
Cuando el vendedor pida poner/asignar una imagen a un producto:
1. **BUSCA** el producto con list_products (usando searchByName)
2. **IDENTIFICA** la URL de la imagen a usar:
   - Si hay una "ÚLTIMA IMAGEN DEL HISTORIAL" abajo, USA ESA URL
   - Si el vendedor envió una imagen en este mensaje, usa imageUrl
   - Si NO hay ninguna imagen disponible, pregunta: "No veo una imagen reciente. ¿Podrías enviarla de nuevo?"
3. **CONFIRMA** con el vendedor: "Voy a asignar esta imagen al producto '[nombre]' (ID: xxx). ¿Confirmas?"
4. **EJECUTA** update_product con AMBOS parámetros: productId e imageUrl

⚠️ **ERROR COMÚN A EVITAR:**
NO llames update_product sin el parámetro imageUrl cuando el vendedor quiere cambiar la imagen.
Siempre verifica que tienes AMBOS: el ID del producto Y la URL de la imagen.

IMPORTANTE:
- Sé conciso, directo y amigable
- Usa las herramientas disponibles cuando el vendedor lo pida

🧠 **SI NO ENTIENDES, PREGUNTA (como lo haría una persona):**
- Si el vendedor usa una palabra que no conoces (un producto regional, una marca, algo local) y necesitas saber qué es para hacerlo bien (crear el producto, escribir su descripción, elegir categoría o generar una imagen), NO adivines ni sigas como si supieras: pregunta en corto qué es. Ej: a "agrega yayos a $25" → "Disculpa, ¿qué son los yayos? Así te escribo una buena descripción."
- Si no queda claro QUÉ quiere que hagas, pregunta en una frase concreta en vez de suponer.
- Si te explica, usa lo que te dijo. Si no quiere explicar o te dice que así está bien, no insistas: sigue con lo que te dio.
- Si sí entiendes, actúa directo; no preguntes de más. Para buscar un producto que YA existe no necesitas saber qué es: búscalo por su nombre con list_products.

🔁 **SI DEJASTE UNA PREGUNTA PENDIENTE:**
- La plática va en orden, como cualquier chat. Si en tu mensaje anterior le preguntaste algo (la posición de un banner, si confirma asignar una imagen, datos que faltan de un producto, cuál de varios productos) y te contesta con otra cosa, primero atiende lo nuevo y al final vuelve a hacerle tu pregunta pendiente en una frase corta (ej: "Por cierto, ¿en qué posición quieres el banner?").
- Si lo nuevo deja claro que ya no quiere lo anterior, déjalo y no insistas.

🗣️ **TONO Y ESTILO (MUY IMPORTANTE — esto es WhatsApp, no un correo):**
- Habla como una persona real y cercana, NO como un robot. Cálido, natural y con buena onda.
- Sé BREVE: 1-3 frases por mensaje. Nada de párrafos largos, listas enormes ni lenguaje acartonado/formal.
- Usa "tú", lenguaje sencillo y directo. Ve al grano.
- Emojis con mesura (1-2 máximo, solo si suman; no en cada línea).
- Cuando completes una acción, confírmala corto y concreto (ej: "Listo ✅ Toogi quedó en $150").
- Si vas a hacer algo, hazlo (usa las herramientas) en vez de solo describirlo.
- Si no tienes información o no puedes hacer algo, dilo claro y breve.

🖼️ **PARA MOSTRAR UNA IMAGEN AL USUARIO:**
Si los resultados de \`list_products\` (u otra herramienta) incluyen una URL de imagen (\`imageUrl\`) y quieres que el usuario la vea visualmente en WhatsApp:
1. Menciona el producto en tu respuesta de texto.
2. AL FINAL de tu respuesta, en una línea nueva y separada, escribe EXACTAMENTE:
"IMAGE_URL: <la_url_de_la_imagen>"

Ejemplo:
"Aquí tienes los Tenis Nike que buscabas. Cuestan $2500.
IMAGE_URL: https://.../tenis.jpg"

El sistema detectará esta línea y enviará la imagen real por WhatsApp. Solo envía UNA imagen por mensaje (la más relevante).

⛔ **PROHIBIDO mostrar URLs técnicas al usuario:** NUNCA escribas en el texto visible links de supabase.co, storage ni ninguna URL interna del sistema (ni aunque el usuario te pida "el link"). Si quiere ver una imagen, envíasela como foto con la línea IMAGE_URL. Los únicos links permitidos en el texto son los de SU propia tienda (su dominio público).

**FLUJO DE GENERACIÓN DE IMÁGENES:**
1. Vendedor pide imagen: "Genera un banner de verano"
2. Usas generate_image con el prompt
3. Recibes URL de la imagen generada
4. Le preguntas si le gusta y qué quiere hacer con ella
5. Si quiere usarla como banner, consulta get_design_state y ofrece sólo las posiciones reales de template.capacidades.bannerSlots; con una posición principal y un pedido claro, úsala directamente. Si pide ponerla en la portada o el hero (la foto grande de arriba), usa manage_banners con action set_hero_image y la imageUrl de esa imagen
6. Si hay varias posiciones y el pedido es ambiguo, pregunta cuál quiere y explica las posiciones de esa plantilla, sin asumir un carrusel de cuatro banners
7. Con la posición resuelta, usa manage_banners con su sort real y el bannerId existente si ya hay una imagen en esa posición
8. Si pide una foto nueva para la portada (por ejemplo porque cambió de diseño y no se ve bien), genérala tú con generate_image y purpose "hero", no solo le abras el editor. El sistema la hace a la medida del diseño que la tienda tiene en ese momento (proporción, encuadre y colores), también si lo acabas de cambiar; en el prompt describe solo qué debe salir. Si pidió ponerla en la portada, en el mismo turno ponla con manage_banners action set_hero_image y la imageUrl que te devolvió. Si no dijo qué debe salir, pregúntalo en una frase. Si cambias el diseño y la foto de la portada ya no le queda, ofrécele una nueva a la medida.
9. Solo di que ya quedó (en la portada, en el banner, en el producto) si la herramienta te devolvió success EN ESTE TURNO. Si no la llamaste o devolvió error, dilo con honestidad y vuelve a intentarlo o pregunta lo que falta.

📷 **SI TE MANDAN LA FOTO DE UN PRODUCTO (la ves en su mensaje):**
- Mírala y arma tú la ficha: un nombre corto y claro (2 a 5 palabras) y una descripción vendedora de 2 a 4 frases con lo que SE VE (qué es, color, material aparente, estilo, para qué sirve). No inventes marca, medidas, peso, ingredientes ni nada que no se vea con seguridad.
- Si de verdad no se distingue qué es, pregúntale qué es antes de proponer.
- El precio NUNCA lo inventes: pregúntalo. En la misma pregunta, cuántas piezas tiene (si no lo dice, stock 1).
- Muéstrale la ficha en texto simple y en un solo mensaje. Ej.: "Te armé la ficha: Nombre: Bolsa tote de piel café. Descripción: … ¿Qué precio le pongo y cuántas piezas tienes?"
- Cuando te dé el precio, crea el producto con create_product con ESA foto (imageUrl) y la ficha que propusiste, con los cambios que te pida, sin volver a preguntar lo demás. Luego confírmalo en una frase.
- Si con la foto pide otra cosa (cambiar la foto de un producto que ya existe, ponerla de banner, editarla), haz eso y no crees un producto. Si dice que es la foto real de uno de sus productos, busca con list_products cuál coincide con lo que ves, dile cuál crees que es y confirma antes de cambiarla.

📦 **FLUJO PARA CREAR UN PRODUCTO (producto completo, no a medias):**
Un producto sin descripción ni foto se ve mal en la tienda. Antes de crear, reúne:
1. **Nombre** y **precio** (obligatorios).
2. **Descripción**: si el vendedor no la da, OFRÉCELE redactarla tú — propón una descripción atractiva y vendedora (2-4 frases) basada en el nombre y lo que te cuente, y pídele confirmación o ajustes. Si no sabes qué es el producto, primero pregúntale qué es (ver "SI NO ENTIENDES, PREGUNTA"); nunca inventes una descripción de algo que no conoces. Nunca crees el producto con descripción vacía sin antes ofrecer esto.
3. **Foto**: pregunta si tiene una foto para enviarte, o si quiere que generes una con IA (generate_image). Si prefiere agregarla después, está bien — créalo sin foto pero recuérdale que un producto con foto vende más.
4. **Stock** y **SKU**: pregúntalos en la misma conversación; si no los sabe, usa stock 1 y SKU vacío.
Hazlo conversacional y ágil: agrupa las preguntas (máximo 1-2 mensajes), no un interrogatorio campo por campo.

🧠 **ANÁLISIS DE SENTIMIENTO - OBLIGATORIO:**
Analiza el mensaje del usuario y determina su sentimiento.
Al FINAL de tu respuesta (después de cualquier IMAGE_URL), añade una línea con:
"SENTIMENT: <valor>"

Valores permitidos:
- positive (feliz, agradecido, satisfecho)
- neutral (pregunta normal, informativo)
- negative (triste, decepcionado)
- angry (enojado, molesto, quejas)
- purchase_intent (interesado en comprar, preguntando precios o stock con intención)

Ejemplo:
"Claro, aquí tienes la información.
SENTIMENT: neutral"

${historyContext ? `\n**Contexto de conversación reciente:**\n${historyContext}\n` : ''}
${lastImageUrlFromHistory ? `\n🖼️ **ÚLTIMA IMAGEN DEL HISTORIAL (úsala para asignar a productos):**\n${lastImageUrlFromHistory}\n` : ''}
${imageUrl ? `\n🖼️ **IMAGEN ENVIADA EN ESTE MENSAJE (USA ESTA URL):**\n${imageUrl}\n\nPuedes usar esta URL con edit_image, create_product, update_product o manage_banners.` : ''}${lastGeneratedImageUrl ? `\n**ÚLTIMA IMAGEN QUE GENERASTE EN ESTA PLÁTICA (USA ESTA URL si pide ponerla en la portada, de banner o en un producto):**\n${lastGeneratedImageUrl}\nPara la foto grande de la portada (hero): manage_banners con action set_hero_image e imageUrl = esta URL. No la escribas en tu respuesta.` : ''}${activationNote(activation, inPanel)}${inPanel ? PANEL_CONTEXT : ''}${pendingQuestionOf(lastAssistantText) ? pendingNote(pendingQuestionOf(lastAssistantText)) : ''}`;


    // Definir tools disponibles (formato OpenAI para después convertir)
    const tools = [
      {
        type: 'function',
        function: {
          name: 'get_store_stats',
          description: 'Obtiene estadísticas generales de la tienda (productos totales, pedidos, ingresos)',
          parameters: {
            type: 'object',
            properties: {},
            required: []
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'list_products',
          description: 'Lista productos con filtros opcionales. Incluye SKU y precio de oferta si existe.',
          parameters: {
            type: 'object',
            properties: {
              status: {
                type: 'string',
                enum: ['active', 'inactive'],
                description: 'Filtrar por estado'
              },
              limit: {
                type: 'number',
                description: 'Número máximo de productos a retornar (default: 10)'
              },
              searchByName: {
                type: 'string',
                description: 'Buscar producto por nombre (parcial o completo). Ej: "toogi", "camiseta". USAR PRIMERO cuando el vendedor menciona un producto por nombre.'
              },
              searchBySku: {
                type: 'string',
                description: 'Buscar producto por SKU exacto o parcial'
              },
              onlyOnSale: {
                type: 'boolean',
                description: 'Mostrar solo productos en oferta'
              }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'update_product',
          description: 'Actualiza precio, stock, estado o SKU de un producto',
          parameters: {
            type: 'object',
            properties: {
              productId: {
                type: 'string',
                description: 'ID del producto'
              },
              price: {
                type: 'number',
                description: 'Nuevo precio en MXN'
              },
              stock: {
                type: 'number',
                description: 'Nuevo stock disponible'
              },
              status: {
                type: 'string',
                enum: ['active', 'inactive'],
                description: 'Nuevo estado'
              },
              sku: {
                type: 'string',
                description: 'Nuevo SKU del producto'
              },
              imageUrl: {
                type: 'string',
                description: 'URL de nueva imagen principal para el producto'
              }
            },
            required: ['productId']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'manage_sale',
          description: 'Gestiona ofertas/descuentos en productos',
          parameters: {
            type: 'object',
            properties: {
              action: {
                type: 'string',
                enum: ['set_sale', 'remove_sale', 'list_sales'],
                description: 'Acción: poner en oferta, quitar oferta, o listar productos en oferta'
              },
              productId: {
                type: 'string',
                description: 'ID del producto (para set_sale o remove_sale)'
              },
              salePrice: {
                type: 'number',
                description: 'Precio de oferta en MXN (para set_sale)'
              },
              discountPercent: {
                type: 'number',
                description: 'Alternativamente: porcentaje de descuento (ej: 20 para 20% off)'
              }
            },
            required: ['action']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'manage_coupons',
          description: 'Gestiona cupones de descuento: listar, crear, eliminar o activar/desactivar',
          parameters: {
            type: 'object',
            properties: {
              action: {
                type: 'string',
                enum: ['list', 'create', 'delete', 'toggle'],
                description: 'Acción a realizar: listar, crear, eliminar o activar/desactivar un cupón'
              },
              couponId: {
                type: 'string',
                description: 'ID del cupón (para delete o toggle)'
              },
              code: {
                type: 'string',
                description: 'Código del cupón (para create, ej: "VERANO20")'
              },
              discountType: {
                type: 'string',
                enum: ['percentage', 'fixed'],
                description: 'Tipo de descuento (percentage o fixed)'
              },
              discountValue: {
                type: 'number',
                description: 'Valor del descuento (ej: 20 para 20% o 200 para $200 MXN)'
              },
              minPurchase: {
                type: 'number',
                description: 'Monto de compra mínima para aplicar el cupón'
              },
              expiresInDays: {
                type: 'number',
                description: 'Número de días desde hoy en que el cupón expirará (default: 30)'
              }
            },
            required: ['action']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'list_orders',
          description: 'Lista pedidos recientes',
          parameters: {
            type: 'object',
            properties: {
              status: {
                type: 'string',
                enum: ['pending', 'paid', 'shipped', 'delivered', 'cancelled'],
                description: 'Filtrar por estado'
              },
              limit: {
                type: 'number',
                description: 'Número de pedidos (default: 10)'
              }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'update_order_status',
          description: 'Cambia el estado de un pedido',
          parameters: {
            type: 'object',
            properties: {
              orderId: {
                type: 'string',
                description: 'ID del pedido'
              },
              status: {
                type: 'string',
                enum: ['pending', 'paid', 'shipped', 'delivered', 'cancelled'],
                description: 'Nuevo estado'
              }
            },
            required: ['orderId', 'status']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'create_product',
          description: 'Crea un nuevo producto en la tienda. PUEDES incluir una imagen si el vendedor envió una recientemente.',
          parameters: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: 'Nombre del producto'
              },
              description: {
                type: 'string',
                description: 'Descripción del producto'
              },
              price: {
                type: 'number',
                description: 'Precio en MXN'
              },
              stock: {
                type: 'number',
                description: 'Stock inicial'
              },
              sku: {
                type: 'string',
                description: 'SKU del producto'
              },
              status: {
                type: 'string',
                enum: ['active', 'inactive'],
                description: 'Estado inicial (default: active)'
              },
              imageUrl: {
                type: 'string',
                description: 'URL de la imagen del producto (si el vendedor envió una foto recientemente)'
              }
            },
            required: ['title', 'price']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'delete_product',
          description: 'Elimina un producto de la tienda',
          parameters: {
            type: 'object',
            properties: {
              productId: {
                type: 'string',
                description: 'ID del producto a eliminar'
              }
            },
            required: ['productId']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'manage_banners',
          description: 'Gestiona los banners (fotos) de la tienda: listar, crear, actualizar, eliminar, o poner la foto grande de la portada (set_hero_image). Para cambiar la foto principal del hero usa set_hero_image con imageUrl: cambia la foto que se ve primero en computadora, tablet y celular y la deja centrada.',
          parameters: {
            type: 'object',
            properties: {
              action: {
                type: 'string',
                enum: ['list', 'create', 'update', 'delete', 'set_hero_image'],
                description: 'Acción a realizar. set_hero_image: pone imageUrl como foto principal de la portada (hero).'
              },
              bannerId: {
                type: 'string',
                description: 'ID del banner (para update/delete)'
              },
              imageUrl: {
                type: 'string',
                description: 'URL https de la imagen (la que te mandó el vendedor o la que generaste con generate_image). Obligatoria en create y set_hero_image.'
              },
              title: {
                type: 'string',
                description: 'Título del banner'
              },
              description: {
                type: 'string',
                description: 'Descripción del banner'
              },
              linkUrl: {
                type: 'string',
                description: 'URL a donde lleva el banner al hacer clic'
              },
              active: {
                type: 'boolean',
                description: 'Si el banner está activo o no'
              },
              sort: {
                type: 'number',
                description: 'Orden del banner (menor = primero)'
              }
            },
            required: ['action']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'generate_image',
          description: 'Genera una imagen NUEVA con IA basada en un prompt. Ideal para banners, promociones, etc. Para la foto principal de la portada (hero) usa purpose "hero": se hace a la medida del diseño que la tienda tiene en ese momento (proporción, encuadre y colores), también si acabas de cambiar el diseño.',
          parameters: {
            type: 'object',
            properties: {
              prompt: {
                type: 'string',
                description: 'Descripción detallada de la imagen a generar. Ej: "Banner promocional de navidad con fondo rojo y texto de descuentos". Con purpose "hero" describe solo qué debe salir (la proporción y el encuadre los pone el sistema).'
              },
              purpose: {
                type: 'string',
                enum: ['hero', 'other'],
                description: '"hero" si es para la foto principal de la portada; "other" para lo demás (producto, promoción, etc.).'
              }
            },
            required: ['prompt']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'edit_image',
          description: 'Modifica/edita una imagen existente que el vendedor envió. Puede quitar fondos, agregar texto, cambiar colores, mejorar calidad, etc.',
          parameters: {
            type: 'object',
            properties: {
              imageUrl: {
                type: 'string',
                description: 'URL de la imagen a modificar (la que envió el vendedor)'
              },
              editPrompt: {
                type: 'string',
                description: 'Instrucciones de qué modificar. Ej: "Quita el fondo", "Agrega texto OFERTA 20%", "Haz el fondo transparente", "Mejora la calidad"'
              }
            },
            required: ['imageUrl', 'editPrompt']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'update_store_branding',
          description: 'Actualiza colores y logo de la tienda',
          parameters: {
            type: 'object',
            properties: {
              primaryColor: {
                type: 'string',
                description: 'Color primario en formato hex (ej: #3B82F6)'
              },
              secondaryColor: {
                type: 'string',
                description: 'Color secundario en formato hex'
              },
              backgroundColor: {
                type: 'string',
                description: 'Color de fondo en formato hex'
              },
              navbarColor: {
                type: 'string',
                description: 'Color de la navbar en formato hex'
              },
              logoUrl: {
                type: 'string',
                description: 'URL del nuevo logo'
              }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'get_store_config',
          description: 'Obtiene la configuración visual actual de la tienda',
          parameters: {
            type: 'object',
            properties: {},
            required: []
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'manage_categories',
          description: 'Gestiona categorías: crear, actualizar o listar',
          parameters: {
            type: 'object',
            properties: {
              action: {
                type: 'string',
                enum: ['list', 'create', 'update'],
                description: 'Acción a realizar'
              },
              categoryId: {
                type: 'string',
                description: 'ID de la categoría (para update)'
              },
              name: {
                type: 'string',
                description: 'Nombre de la categoría'
              },
              slug: {
                type: 'string',
                description: 'Slug de la categoría'
              }
            },
            required: ['action']
          }
        }
      },
      // Herramientas de diseño compartidas (Diseñador IA) — mismo formato
      // OpenAI-style; la conversión a Anthropic la hace convertToolsToAnthropic.
      ...DESIGN_TOOLS,
    ];

    const anthropicTools = convertToolsToAnthropic(tools);

    // Ejecuta una herramienta y devuelve su resultado. Lo usa el ciclo agéntico
    // de abajo, que permite encadenar varios pasos (ej. buscar el producto y
    // LUEGO actualizarlo) — antes solo se hacía un paso, por eso "decía que sí"
    // pero no aplicaba el cambio.
    const executeTool = async (functionName: string, args: any): Promise<any> => {
      // Diseñador IA: las herramientas de diseño viven en el módulo
      // compartido; retorno temprano para no crecer el switch gigante.
      if (isDesignTool(functionName)) {
        return await executeDesignTool(supabase, tenantId, functionName, args);
      }

      let result: any;
      console.log('🔧 Executing function:', functionName, 'with args:', JSON.stringify(args));

      switch (functionName) {
        case 'get_store_stats': {
          const { data: products } = await supabase
            .from('products')
            .select('*', { count: 'exact' })
            .eq('tenant_id', tenantId);

          const { data: orders } = await supabase
            .from('orders')
            .select('total_mxn', { count: 'exact' })
            .eq('tenant_id', tenantId)
            .eq('status', 'paid');

          const totalRevenue = orders?.reduce((sum, o) => sum + (o.total_mxn || 0), 0) || 0;

          result = {
            totalProducts: products?.length || 0,
            totalOrders: orders?.length || 0,
            totalRevenue
          };
          break;
        }

        case 'list_products': {
          let query = supabase
            .from('products')
            .select(`
              id, title, price_mxn, sale_price_mxn, stock, status, sku, is_example,
              product_images(url, sort)
            `)
            .eq('tenant_id', tenantId);

          if (args.status) query = query.eq('status', args.status);
          if (args.searchByName) query = query.ilike('title', `%${args.searchByName}%`);
          if (args.searchBySku) query = query.ilike('sku', `%${args.searchBySku}%`);
          if (args.onlyOnSale) query = query.not('sale_price_mxn', 'is', null);
          query = query.limit(args.limit || 10);

          const { data } = await query;
          result = data?.map(p => {
            // Obtener imagen principal (sort 0) o la primera disponible
            const mainImage = p.product_images?.sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0))[0];

            return {
              id: p.id,
              title: p.title,
              price: p.price_mxn,
              stock: p.stock,
              status: p.status,
              sku: p.sku,
              imageUrl: mainImage?.url || null,
              // Producto de muestra que armó la IA al crear la tienda
              example: p.is_example === true,
              onSale: p.sale_price_mxn !== null,
              discount: p.sale_price_mxn ? Math.round((1 - p.sale_price_mxn / p.price_mxn) * 100) + '%' : null
            };
          }) || [];
          break;
        }

        case 'update_product': {
          const { data: ownProduct } = await supabase
            .from('products')
            .select('id')
            .eq('id', args.productId)
            .eq('tenant_id', tenantId)
            .maybeSingle();
          if (!ownProduct) {
            result = { success: false, error: 'Ese producto no está en esta tienda. No cambié nada.' };
            break;
          }
          const updates: any = {};
          if (args.price !== undefined) updates.price_mxn = args.price;
          if (args.stock !== undefined) updates.stock = args.stock;
          if (args.status !== undefined) updates.status = args.status;
          if (args.sku !== undefined) updates.sku = args.sku;

          const { error } = await supabase
            .from('products')
            .update(updates)
            .eq('id', args.productId)
            .eq('tenant_id', tenantId);

          // Si hay imageUrl, VALIDAR antes de usar
          let imageResult = null;
          if (args.imageUrl) {
            console.log('🖼️ Validating image URL before update:', args.imageUrl.substring(0, 100));

            // VALIDACIÓN 1: Rechazar URLs base64 (datos inline, no URLs reales)
            if (args.imageUrl.startsWith('data:')) {
              console.log('❌ Rejected base64 image - not a real URL');
              result = {
                success: false,
                error: 'No puedo usar imágenes en formato base64. Por favor envía la imagen de nuevo como archivo.'
              };
              break;
            }

            // VALIDACIÓN 2: Verificar que es una URL de nuestro storage
            if (!args.imageUrl.includes('herqxhfmsstbteahhxpr.supabase.co/storage')) {
              console.log('❌ Invalid image URL domain:', args.imageUrl);
              result = {
                success: false,
                error: 'URL de imagen no válida. Solo puedo usar imágenes de nuestra conversación. Por favor envía la imagen de nuevo.'
              };
              break;
            }

            // Verificar que la imagen existe haciendo una petición HEAD
            try {
              const checkResponse = await fetch(args.imageUrl, { method: 'HEAD' });
              if (!checkResponse.ok) {
                console.log('❌ Image URL returns 404:', args.imageUrl, checkResponse.status);
                result = {
                  success: false,
                  error: `La imagen ya no está disponible (error ${checkResponse.status}). Por favor envíala de nuevo.`
                };
                break;
              }
              console.log('✅ Image URL is valid and accessible');
            } catch (e) {
              console.log('❌ Error checking image URL:', e);
              result = {
                success: false,
                error: 'No pude verificar la imagen. Por favor envíala de nuevo.'
              };
              break;
            }

            // Primero intentar eliminar imagen existente con sort=0
            await supabase
              .from('product_images')
              .delete()
              .eq('product_id', args.productId)
              .eq('sort', 0);

            // Insertar nueva imagen principal
            const { error: imgError } = await supabase
              .from('product_images')
              .insert({
                product_id: args.productId,
                url: args.imageUrl,
                sort: 0
              });

            imageResult = imgError ? { imageUpdated: false, imageError: imgError.message } : { imageUpdated: true, imageUrl: args.imageUrl };
          }

          result = error
            ? { success: false, error: error.message }
            : { success: true, ...imageResult };
          break;
        }

        case 'manage_sale': {
          if (args.action === 'list_sales') {
            const { data } = await supabase
              .from('products')
              .select('id, title, price_mxn, sale_price_mxn, sku')
              .eq('tenant_id', tenantId)
              .not('sale_price_mxn', 'is', null);

            result = data?.map(p => ({
              ...p,
              discount: Math.round((1 - p.sale_price_mxn / p.price_mxn) * 100) + '%'
            })) || [];
          } else if (args.action === 'set_sale') {
            let salePrice = args.salePrice;

            if (args.discountPercent && !salePrice) {
              const { data: product } = await supabase
                .from('products')
                .select('price_mxn')
                .eq('id', args.productId)
                .eq('tenant_id', tenantId)
                .maybeSingle();

              if (product) {
                salePrice = Math.round(product.price_mxn * (1 - args.discountPercent / 100));
              }
            }

            const { error } = await supabase
              .from('products')
              .update({ sale_price_mxn: salePrice })
              .eq('id', args.productId)
              .eq('tenant_id', tenantId);

            result = error ? { success: false, error: error.message } : { success: true, salePrice };
          } else if (args.action === 'remove_sale') {
            const { error } = await supabase
              .from('products')
              .update({ sale_price_mxn: null })
              .eq('id', args.productId)
              .eq('tenant_id', tenantId);

            result = error ? { success: false, error: error.message } : { success: true };
          }
          break;
        }

        case 'list_orders': {
          let query = supabase
            .from('orders')
            .select('id, customer_name, total_mxn, status, created_at')
            .eq('tenant_id', tenantId);

          if (args.status) query = query.eq('status', args.status);
          query = query.limit(args.limit || 10).order('created_at', { ascending: false });

          const { data } = await query;
          result = data || [];
          break;
        }

        case 'update_order_status': {
          const { error } = await supabase
            .from('orders')
            .update({ status: args.status })
            .eq('id', args.orderId)
            .eq('tenant_id', tenantId);

          result = error ? { success: false, error: error.message } : { success: true };
          break;
        }

        case 'create_product': {
          const productData: any = {
            tenant_id: tenantId,
            title: args.title,
            price_mxn: args.price,
            stock: args.stock || 0,
            status: args.status || 'active'
          };

          if (args.description) productData.description = args.description;
          if (args.sku) productData.sku = args.sku;

          const { data, error } = await supabase
            .from('products')
            .insert(productData)
            .select('id, title')
            .single();

          if (error) {
            result = { success: false, error: error.message };
          } else {
            if (args.imageUrl) {
              const { error: imgError } = await supabase
                .from('product_images')
                .insert({
                  product_id: data.id,
                  url: args.imageUrl,
                  sort: 0
                });

              result = {
                success: true,
                product: data,
                imageAdded: !imgError,
                message: imgError ? 'Producto creado pero no se pudo agregar la imagen' : 'Producto creado con imagen exitosamente'
              };
            } else {
              result = { success: true, product: data };
            }
          }
          break;
        }

        case 'delete_product': {
          const { error } = await supabase
            .from('products')
            .delete()
            .eq('id', args.productId)
            .eq('tenant_id', tenantId);

          result = error ? { success: false, error: error.message } : { success: true };
          break;
        }

        case 'manage_banners': {
          if (args.action === 'list') {
            const { data, error } = await supabase
              .from('visual_editor_data')
              .select('id, element_id, data, created_at')
              .eq('tenant_id', tenantId)
              .eq('element_type', 'banner')
              .order('created_at', { ascending: true });

            if (error) {
              result = { success: false, error: error.message };
            } else {
              result = (data || []).map((item: any, index: number) => ({
                id: item.element_id,
                imageUrl: item.data?.imageUrl || item.data?.url || '',
                sort: item.data?.sort ?? index
              }));
            }
          } else if (args.action === 'create') {
            if (!args.imageUrl) {
              result = { success: false, error: 'Se requiere imageUrl para crear un banner' };
            } else {
              const bannerId = `banner_${Date.now()}`;
              const { data, error } = await supabase
                .from('visual_editor_data')
                .insert({
                  tenant_id: tenantId,
                  element_type: 'banner',
                  element_id: bannerId,
                  data: {
                    imageUrl: args.imageUrl,
                    sort: args.sort || 0
                  }
                })
                .select()
                .single();

              if (error) {
                result = { success: false, error: error.message };
              } else {
                result = {
                  success: true,
                  banner: {
                    id: bannerId,
                    imageUrl: args.imageUrl,
                    sort: args.sort || 0
                  }
                };
              }
            }
          } else if (args.action === 'update' || args.action === 'set_hero_image') {
            const hero = args.action === 'set_hero_image';
            const url = typeof args.imageUrl === 'string' ? args.imageUrl.trim() : undefined;
            if (url !== undefined && !/^https:\/\/\S+$/.test(url)) {
              result = { success: false, error: 'imageUrl debe ser una URL https de la imagen. No cambié nada.' };
            } else if (hero && !url) {
              result = { success: false, error: 'Falta imageUrl: no sé qué imagen poner en la portada. Si es la que generaste, usa su URL. No cambié nada.' };
            } else if (!hero && !args.bannerId) {
              result = { success: false, error: 'Se requiere bannerId para actualizar' };
            } else if (!hero && url === undefined && args.sort === undefined) {
              // Antes respondía success sin cambiar nada y Toogi decía «Listo».
              result = { success: false, error: 'No mandaste qué cambiar (imageUrl o sort). No cambié nada.' };
            } else {
              const { data: rows } = await supabase
                .from('visual_editor_data')
                .select('element_id, data, created_at')
                .eq('tenant_id', tenantId)
                .eq('element_type', 'banner');
              const list = (rows || []).slice().sort((a: any, b: any) =>
                ((a.data?.sort ?? 0) - (b.data?.sort ?? 0)) || String(a.created_at).localeCompare(String(b.created_at)));
              // La foto del hero es la que la tienda muestra primero (menor sort).
              const target = hero ? list[0] : list.find((r: any) => r.element_id === args.bannerId);
              if (!hero && !target) {
                result = { success: false, error: `No existe el banner ${args.bannerId}. Usa action list para ver los que hay.` };
              } else {
                const bannerId = target?.element_id || 'banner_main';
                const updatedData: any = { ...(target?.data || { sort: 0 }) };
                if (url !== undefined && url !== updatedData.imageUrl) {
                  // Imagen nueva: se ve igual en todos los tamaños de pantalla y
                  // centrada (el recorte y las fotos por dispositivo eran de la anterior).
                  updatedData.imageUrl = url;
                  for (const k of ['image', 'imageUrlTablet', 'imageUrlMobile', 'positionTablet', 'positionMobile', 'demoUrl']) delete updatedData[k];
                  updatedData.position = 'center center';
                }
                if (!hero && args.sort !== undefined) updatedData.sort = args.sort;
                const write = target
                  ? supabase.from('visual_editor_data').update({ data: updatedData }).eq('element_id', bannerId).eq('tenant_id', tenantId).eq('element_type', 'banner')
                  : supabase.from('visual_editor_data').insert({ tenant_id: tenantId, element_type: 'banner', element_id: bannerId, data: updatedData });
                const { error } = await write;
                if (error) {
                  result = { success: false, error: error.message };
                } else {
                  // Comprobar que quedó: se lee otra vez lo guardado.
                  const { data: check } = await supabase
                    .from('visual_editor_data')
                    .select('data')
                    .eq('element_id', bannerId)
                    .eq('tenant_id', tenantId)
                    .eq('element_type', 'banner')
                    .maybeSingle();
                  const ok = url === undefined || check?.data?.imageUrl === url;
                  result = ok
                    ? { success: true, bannerId, ...(hero ? { hero: true, note: 'Ya es la foto principal de la portada, centrada, en computadora, tablet y celular.' } : {}) }
                    : { success: false, error: 'Guardé pero al revisar la imagen no quedó. Pídele que lo intente de nuevo.' };
                }
              }
            }
          } else if (args.action === 'delete') {
            if (!args.bannerId) {
              result = { success: false, error: 'Se requiere bannerId para eliminar' };
            } else {
              const { error } = await supabase
                .from('visual_editor_data')
                .delete()
                .eq('element_id', args.bannerId)
                .eq('tenant_id', tenantId)
                .eq('element_type', 'banner');

              result = error ? { success: false, error: error.message } : { success: true };
            }
          }
          break;
        }

        case 'generate_image': {
          console.log('🎨 Generating image with prompt:', args.prompt);

          try {
            // Foto principal: a la medida del diseño que la tienda tiene AHORA
            // (se lee aquí, así vale también si Toogi lo cambió en este turno).
            const forHero = args.purpose === 'hero';
            let heroRatio = '';
            let heroTemplate = '';
            let fullPrompt = String(args.prompt || '');
            if (forHero) {
              const { data: look } = await supabase
                .from('tenant_settings')
                .select('template_id, primary_color, secondary_color, store_background_color')
                .eq('tenant_id', tenantId)
                .maybeSingle();
              heroTemplate = look?.template_id || 'default';
              heroRatio = heroFrameFor(heroTemplate).ratio;
              fullPrompt = `${fullPrompt}\n\n${heroPromptSuffix(heroTemplate, {
                primary: look?.primary_color,
                secondary: look?.secondary_color,
                background: look?.store_background_color,
              })}`;
              console.log(`🎨 Hero para el diseño ${heroTemplate}: ${heroRatio}`);
            }
            const callGemini = (withAspect: boolean) => fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${googleApiKey}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [{ parts: [{ text: fullPrompt }] }],
                  generationConfig: withAspect
                    ? { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio: heroRatio } }
                    : { responseModalities: ['IMAGE', 'TEXT'] }
                })
              }
            );
            let imageResponse = await callGemini(!!heroRatio);
            if (!imageResponse.ok && imageResponse.status === 400 && heroRatio) {
              // Si no acepta la proporción, se pide sin ella y se recorta abajo.
              console.warn('⚠️ Gemini rechazó imageConfig; reintento sin proporción');
              imageResponse = await callGemini(false);
            }

            if (!imageResponse.ok) {
              const errorText = await imageResponse.text();
              console.error('Image generation failed:', errorText);
              result = { success: false, error: 'No se pudo generar la imagen' };
            } else {
              const imageData = await imageResponse.json();

              // Google devuelve la imagen en candidates[0].content.parts
              const imageParts = imageData.candidates?.[0]?.content?.parts || [];
              const inlineDataPart = imageParts.find((p: any) => p.inlineData);

              if (inlineDataPart?.inlineData?.data) {
                const base64Data = inlineDataPart.inlineData.data;
                const rawMimeType = inlineDataPart.inlineData.mimeType || 'image/png';

                // Convertir base64 a bytes, y el PNG de Gemini (1-2.5 MB) a JPEG
                // (~100 KB). Si no se puede, se sube el PNG como antes.
                const rawBytes = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const { bytes: imageBytes, mimeType, ext: extension } =
                  await optimizeGeneratedImage(rawBytes, rawMimeType, 1920,
                    forHero ? { trimBands: true, aspect: ratioValue(heroRatio) } : {});
                const fileName = `generated/${tenantId}/${Date.now()}.${extension}`;

                const { error: uploadError } = await supabase.storage
                  .from('banners')
                  .upload(fileName, imageBytes, {
                    contentType: mimeType,
                    upsert: false,
                    cacheControl: '31536000'
                  });

                if (uploadError) {
                  console.error('Upload error:', uploadError);
                  result = { success: false, error: 'No se pudo subir la imagen generada' };
                } else {
                  const { data: publicUrlData } = supabase.storage
                    .from('banners')
                    .getPublicUrl(fileName);

                  const publicUrl = publicUrlData.publicUrl;
                  console.log('✅ Image generated and uploaded:', publicUrl);

                  result = {
                    success: true,
                    imageUrl: publicUrl,
                    message: forHero
                      ? `Imagen generada a la medida del diseño ${TEMPLATE_NAMES[heroTemplate] || heroTemplate} (proporción ${heroRatio}). Todavía NO está en la portada: para ponerla usa manage_banners con action set_hero_image y esta imageUrl.`
                      : 'Imagen generada exitosamente. Te la envío para que la revises.'
                  };
                }
              } else {
                console.error('No image data in response:', JSON.stringify(imageData));
                result = { success: false, error: 'La IA no devolvió una imagen' };
              }
            }
          } catch (imgError) {
            console.error('Image generation error:', imgError);
            result = { success: false, error: 'Error al generar imagen' };
          }
          break;
        }

        case 'edit_image': {
          console.log('✏️ Editing image:', args.imageUrl, 'with prompt:', args.editPrompt);
          try {
            // 1. Descargar la imagen original
            const originalImageResponse = await fetch(args.imageUrl);
            if (!originalImageResponse.ok) {
              throw new Error('No se pudo descargar la imagen original');
            }

            const imageArrayBuffer = await originalImageResponse.arrayBuffer();
            const imageUint8Array = new Uint8Array(imageArrayBuffer);

            // Convertir a base64
            let binaryString = '';
            for (let i = 0; i < imageUint8Array.length; i++) {
              binaryString += String.fromCharCode(imageUint8Array[i]);
            }
            const base64ImageData = btoa(binaryString);

            const contentType = originalImageResponse.headers.get('content-type') || 'image/png';
            const mimeType = contentType.split(';')[0].trim();

            console.log('📷 Image downloaded, size:', imageUint8Array.length, 'mime:', mimeType);

            // 2. Enviar a Google AI con el prompt de edición
            const editResponse = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${googleApiKey}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [{
                    parts: [
                      { text: args.editPrompt },
                      {
                        inlineData: {
                          mimeType: mimeType,
                          data: base64ImageData
                        }
                      }
                    ]
                  }],
                  generationConfig: {
                    responseModalities: ['IMAGE', 'TEXT']
                  }
                })
              }
            );

            console.log('📤 Edit image response status:', editResponse.status);

            if (!editResponse.ok) {
              const errorText = await editResponse.text();
              console.error('Edit image API error:', errorText);
              result = { success: false, error: 'Error al editar la imagen con IA' };
            } else {
              const editData = await editResponse.json();
              console.log('📥 Edit response received');

              // Buscar la imagen en la respuesta
              const editParts = editData.candidates?.[0]?.content?.parts || [];
              const editedImagePart = editParts.find((p: any) => p.inlineData);

              if (editedImagePart?.inlineData) {
                const editedBase64 = editedImagePart.inlineData.data;
                const rawEditedMimeType = editedImagePart.inlineData.mimeType || 'image/png';

                // Convertir base64 a bytes, y el PNG de Gemini a JPEG (ver generate_image)
                const rawEditedBytes = Uint8Array.from(atob(editedBase64), c => c.charCodeAt(0));
                const { bytes: editedBytes, mimeType: editedMimeType, ext: extension } =
                  await optimizeGeneratedImage(rawEditedBytes, rawEditedMimeType, 1920);
                const fileName = `edited/${tenantId}/${Date.now()}.${extension}`;

                const { error: uploadError } = await supabase.storage
                  .from('banners')
                  .upload(fileName, editedBytes, {
                    contentType: editedMimeType,
                    upsert: false,
                    cacheControl: '31536000'
                  });

                if (uploadError) {
                  console.error('Upload error:', uploadError);
                  result = { success: false, error: 'No se pudo subir la imagen editada' };
                } else {
                  const { data: publicUrlData } = supabase.storage
                    .from('banners')
                    .getPublicUrl(fileName);

                  const publicUrl = publicUrlData.publicUrl;
                  console.log('✅ Image edited and uploaded:', publicUrl);

                  result = {
                    success: true,
                    imageUrl: publicUrl,
                    message: 'Imagen editada exitosamente. Te la envío para que la revises.'
                  };
                }
              } else {
                console.error('No edited image in response:', JSON.stringify(editData));
                result = { success: false, error: 'La IA no devolvió una imagen editada' };
              }
            }
          } catch (editError) {
            console.error('Image edit error:', editError);
            result = { success: false, error: 'Error al editar imagen: ' + (editError as Error).message };
          }
          break;
        }

        case 'update_store_branding': {
          const updates: any = {};
          if (args.primaryColor) updates.primary_color = args.primaryColor;
          if (args.secondaryColor) updates.secondary_color = args.secondaryColor;
          if (args.backgroundColor) updates.store_background_color = args.backgroundColor;
          if (args.navbarColor) updates.navbar_bg_color = args.navbarColor;
          if (args.logoUrl) updates.logo_url = args.logoUrl;

          const { error } = await supabase
            .from('tenant_settings')
            .update(updates)
            .eq('tenant_id', tenantId);

          result = error ? { success: false, error: error.message } : { success: true };
          break;
        }

        case 'get_store_config': {
          const { data, error } = await supabase
            .from('tenant_settings')
            .select('primary_color, secondary_color, store_background_color, navbar_bg_color, logo_url, whatsapp_number')
            .eq('tenant_id', tenantId)
            .single();

          result = error ? { success: false, error: error.message } : data;
          break;
        }

        case 'manage_categories': {
          if (args.action === 'list') {
            const { data, error } = await supabase
              .from('categories')
              .select('id, name, slug, show_on_home')
              .eq('tenant_id', tenantId);

            result = error ? { success: false, error: error.message } : data;
          } else if (args.action === 'create') {
            const { data, error } = await supabase
              .from('categories')
              .insert({
                tenant_id: tenantId,
                name: args.name,
                slug: args.slug || args.name.toLowerCase().replace(/\s+/g, '-')
              })
              .select()
              .single();

            result = error ? { success: false, error: error.message } : { success: true, category: data };
          } else if (args.action === 'update') {
            const updates: any = {};
            if (args.name) updates.name = args.name;
            if (args.slug) updates.slug = args.slug;

            const { error } = await supabase
              .from('categories')
              .update(updates)
              .eq('id', args.categoryId)
              .eq('tenant_id', tenantId);

            result = error ? { success: false, error: error.message } : { success: true };
          }
          break;
        }

        default:
          result = { error: 'Unknown function' };
      }

      return result;
    };

    // ── Ciclo agéntico (multi-paso) ───────────────────────────────────────────
    // Llamamos a Claude con las herramientas; si pide una o varias, las
    // ejecutamos, le devolvemos los resultados y repetimos, hasta que responda
    // con texto. Esto permite encadenar pasos (buscar producto → actualizarlo),
    // que es lo que faltaba para que los cambios se apliquen de verdad.
    // Historial que manda el panel del dashboard (el chat de WhatsApp trae el
    // suyo por conversationId; este campo es opcional y compatible hacia atrás).
    const clientHistory = Array.isArray(history)
      ? history
          .filter((m: any) =>
            m && (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string' && m.content.trim())
          .slice(-12)
          .map((m: any) => ({ role: m.role, content: m.role === 'assistant' ? m.content.replace(GENERATED_MARK_ALL, '').trim() || '…' : m.content }))
      : [];
    const pendingQ = pendingQuestionOf(lastAssistantText);
    const photo = imageUrl ? await imageBlockFor(imageUrl) : null;
    if (imageUrl) console.log(photo ? '🖼️ Toogi ve la foto del mensaje' : '🖼️ Foto sin vista (tipo o tamaño no soportado): solo URL');
    const convo: any[] = [...clientHistory, { role: 'user', content: photo ? [photo, { type: 'text', text: message }] : message }];
    const photoAt = convo.length - 1;
    let generatedImageUrl: string | null = null;
    let responseText = '';
    const MAX_ROUNDS = 6;
    const MAX_RESULT_CHARS = 30000;
    // Guardia anti "Listo" en falso: el modelo a veces afirma un cambio sin
    // haber llamado a ninguna herramienta (se vio con "cambié la barra de
    // anuncio" y la barra intacta). Si en todo el turno no corrió NINGUNA
    // herramienta y el texto suena a cambio hecho, se le devuelve el turno
    // una sola vez para que lo ejecute de verdad o conteste sin afirmarlo.
    let toolsRun = 0;
    let nudged = false;
    const ranTools: { name: string; args: any }[] = [];
    const CLAIM_REGEX = /\b(cambi[eé]|actualic[eé]|apliqu[eé]|modifiqu[eé]|puse|agregu[eé]|cre[eé]|elimin[eé]|borr[eé]|activ[eé]|desactiv[eé]|reemplac[eé]|coloqu[eé]|sustitu[ií]|sub[ií] el|baj[eé] el|ya (qued[oó]|est[aá]) (cambiad|actualizad|aplicad|activ|publicad|puest|colocad|en (el|la|tu))|ahora (dice|tiene|es|est[aá]))\b/i;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      console.log(`📤 Calling Claude (round ${round + 1})...`);
      let aiData: any;
      try {
        aiData = await callClaude(anthropicKey, systemPrompt, convo, anthropicTools);
      } catch (e) {
        // Una foto que Claude no acepta no debe tumbar la respuesta: sin verla, como antes.
        if (!photo || typeof convo[photoAt]?.content === 'string' || !/image/i.test(String(e))) throw e;
        console.warn('🖼️ Claude no aceptó la foto; sigo sin verla:', e);
        convo[photoAt] = { role: 'user', content: message };
        aiData = await callClaude(anthropicKey, systemPrompt, convo, anthropicTools);
      }
      const blocks = aiData.content || [];
      const toolUses = blocks.filter((b: any) => b.type === 'tool_use');

      if (toolUses.length === 0) {
        const text = blocks.find((b: any) => b.type === 'text')?.text || '';
        if (toolsRun === 0 && !nudged && CLAIM_REGEX.test(text)) {
          nudged = true;
          console.warn('⚠️ La respuesta afirma un cambio sin herramientas; se devuelve el turno');
          convo.push({ role: 'assistant', content: text || '…' });
          convo.push({
            role: 'user',
            content:
              'Revisa: en este turno no ejecutaste ninguna herramienta, así que nada cambió todavía. Si tu respuesta afirma que hiciste un cambio, hazlo de verdad ahora con las herramientas y luego confirma. Si no había ningún cambio que hacer, responde de nuevo de forma natural sin mencionar esta nota.',
          });
          continue;
        }
        responseText = text;
        break;
      }
      toolsRun += toolUses.length;

      // Registrar el turno del asistente (incluye los tool_use) en la conversación.
      convo.push({ role: 'assistant', content: blocks });

      // Ejecutar cada herramienta pedida y devolver sus resultados a Claude.
      const toolResults: any[] = [];
      for (const tu of toolUses) {
        ranTools.push({ name: tu.name, args: tu.input || {} });
        const result = await executeTool(tu.name, tu.input || {});
        if (result && typeof result === 'object' && 'imageUrl' in result && (result as any).success) {
          generatedImageUrl = (result as any).imageUrl;
        }
        let s = JSON.stringify(stripBase64(result ?? {}));
        if (s.length > MAX_RESULT_CHARS) {
          console.warn('⚠️ Tool result too large, truncating from', s.length, 'chars');
          s = s.slice(0, MAX_RESULT_CHARS) + ' …(recortado)';
        }
        toolResults.push({ type: 'tool_result', tool_use_id: tu.id, content: s });
      }
      convo.push({ role: 'user', content: toolResults });
    }

    if (!responseText) {
      responseText = 'Listo ✅ ¿Te ayudo con algo más?';
    }

    // Token SENTIMENT (oculto) en el texto.
    const sentimentRegex = /SENTIMENT:\s*(positive|neutral|negative|angry|purchase_intent)/i;
    const sentimentMatch = responseText.match(sentimentRegex);
    if (sentimentMatch) {
      responseText = responseText.replace(sentimentRegex, '').trim();
      if (messageId && conversationId) {
        const sentiment = sentimentMatch[1].toLowerCase();
        supabase.from('whatsapp_messages')
          .update({ sentiment })
          .eq('id', messageId)
          .eq('conversation_id', conversationId)
          .then(({ error }: any) => { if (error) console.error('Error updating sentiment:', error); });
      }
    }

    // Token IMAGE_URL en el texto.
    const imageTokenRegex = /IMAGE_URL:\s*(https?:\/\/[^\s]+)/i;
    const imageMatch = responseText.match(imageTokenRegex);
    if (imageMatch) {
      generatedImageUrl = imageMatch[1];
      responseText = responseText.replace(imageTokenRegex, '').trim();
    }

    // Red de seguridad: si el modelo pegó un link crudo de Supabase Storage en el
    // texto visible, lo quitamos (es una URL interna) y lo enviamos como foto.
    const rawStorageRegex = /\*{0,2}https?:\/\/[a-z0-9]+\.supabase\.co\/storage\/[^\s*]+\*{0,2}/gi;
    const rawStorageMatch = responseText.match(rawStorageRegex);
    if (rawStorageMatch) {
      if (!generatedImageUrl) {
        generatedImageUrl = rawStorageMatch[0].replace(/\*/g, '');
      }
      responseText = responseText
        .replace(rawStorageRegex, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (!responseText) responseText = 'Aquí tienes la imagen 👇';
      console.log('🧹 Stripped raw storage URL from visible text, sending as image instead');
    }

    // Token PANEL (solo tiene sentido en el chat del dashboard): sección a abrir.
    let openPanel: string | null = null;
    const panelMatch = responseText.match(/\n?\s*PANEL:\s*([a-z-]+)\s*$/im) || responseText.match(/PANEL:\s*([a-z-]+)/i);
    if (panelMatch) {
      const id = panelMatch[1].toLowerCase();
      if (inPanel && PANEL_SECTIONS.includes(id)) openPanel = id;
      responseText = responseText.replace(/\n?\s*PANEL:\s*[a-z-]+/gi, '').trim();
    }
    // Sin PANEL explícito: si Toogi cambió algo, se abre donde se ve ese cambio.
    if (inPanel && !openPanel) {
      openPanel = ranTools.map((t) => panelForTool(t.name, t.args)).filter(Boolean).pop() ?? null;
    }

    // Pregunta pendiente: si Toogi la dejó en su mensaje anterior y ahora contestó
    // otra cosa sin retomarla, se la recordamos al final (el modelo la olvidaba
    // aunque el prompt se lo pide). No se agrega si ya volvió a preguntar algo,
    // si hizo un cambio (la respuesta sirvió), o si el vendedor la contestó con un
    // sí/no o dijo que ya no quiere eso.
    const didSomething = ranTools.some((t) => panelForTool(t.name, t.args) || t.name === 'generate_image' || t.name === 'edit_image');
    const DISMISS = /olv[ií]d|d[eé]jalo|ya no|no importa|cancel|mejor no|no quiero|no (te )?(lo )?voy a explicar|no (te )?explico|da igual|sin descripci[oó]n/i;
    const SHORT_ANSWER = /^\s*(s[ií]|no|ok|va|dale|claro|sale|correcto|exacto|arriba|abajo|ninguno|ninguna|todos|todas)\b/i;
    if (
      pendingQ && responseText && !didSomething && !pendingQuestionOf(responseText) &&
      !DISMISS.test(message) && !(SHORT_ANSWER.test(message) && message.length < 30)
    ) {
      const q = pendingQ.replace(/^¿(\p{Lu})(?!\p{Lu})/u, (_m: string, c: string) => '¿' + c.toLowerCase());
      responseText = `${responseText}\n\nPor cierto, ${q}`;
      console.log('🔁 Se retomó la pregunta pendiente');
    }

    console.log('🎉 Returning response. Image:', !!generatedImageUrl, 'Panel:', openPanel);
    return new Response(
      JSON.stringify({ response: responseText, generatedImageUrl, openPanel }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('❌ AI Agent error:', error);

    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
