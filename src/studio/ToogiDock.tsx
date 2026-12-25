import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronRight, ImagePlus, Loader2, MessageCircle, MoreVertical, Share2, ShoppingBag, Star, Truck, Wallet, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { compressImage } from '@/utils/compressImage';
import { useTenantSettings } from '@/hooks/useTenantSettings';
import {
  designStateKey,
  discardDesignSnapshot,
  getPendingSnapshot,
  readDesignState,
  restoreDesignSnapshot,
  saveDesignSnapshot,
  setPendingSnapshot,
} from '@/lib/designSnapshots';
import {
  type ActivationState,
  type ActivationStep,
  PHOTO_SEND,
  markShown,
  proactiveStep,
  refreshActivation,
  shownThisVisit,
  useActivation,
} from '@/lib/activation';
import { type StepChoice, type StepIcon, type StepView, runChoice, stepView } from '@/lib/activationSteps';
import { toogiLowStock, toogiStockMessage } from '@/lib/lowStock';
import { toogiCarts, toogiCartsMessage } from '@/lib/abandonedCarts';
import { focusReviews, toogiReviews, toogiReviewsMessage } from '@/lib/reviews';
import { Bokeh, CHAT_FONT, Composer, TOOGI_IMG, ToogiAvatar, ToogiBubble, UserBubble, inkFor, wallStyle } from './ChatUI';
import { mixColors } from './designEngine';

// Toogi en el panel: el mismo agente que contesta por WhatsApp
// (whatsapp-ai-agent, con sus herramientas de productos, pedidos, cupones,
// banners y diseño). Fijo, es una columna permanente a la derecha del
// dashboard; flotante (panel clásico), es la bolsa de Toogi abajo a la
// derecha que abre el mismo chat en una tarjeta. En celular, en ambos casos,
// un botón abre el chat a pantalla completa.
// Antes de cada petición se guarda el estado visual; si Toogi cambió el
// diseño, aparece "Deshacer" (lo que antes hacía el Diseñador IA del editor).

interface DockMsg {
  role: 'user' | 'assistant';
  content: string;
  image?: string;
  /** Respuesta con la que Toogi cambió el diseño: su "Deshacer" va pegado a ella. */
  undo?: string;
  /** Bienvenida de una tienda recién creada en el Estudio: saludo grande + tarjeta para subir la foto. */
  start?: StartKind;
  /** Toogi sugiere este paso hacia la primera venta (se ve como la bienvenida, con su tarjeta). */
  nudge?: ActivationStep;
  /** Lo dijo al abrir el panel: lleva el saludo grande. */
  greet?: boolean;
  /** Aviso de inventario bajo: lleva el botón «Ver productos». */
  stock?: boolean;
  /** Aviso de carritos abandonados: lleva el botón «Ver carritos». */
  cart?: boolean;
  /** Aviso de reseñas nuevas por aprobar: lleva el botón «Ver reseñas». */
  review?: boolean;
}

// Tienda recién creada en el Estudio: con productos de ejemplo (new) o con los suyos (own).
type StartKind = 'new' | 'own';

interface Props {
  tenantId: string;
  accent: string;
  /** Fijo: columna cerrada (pestaña al borde). Flotante: tarjeta cerrada (solo la bolsa). */
  collapsed: boolean;
  onCollapsedChange: (v: boolean) => void;
  /** Flotante en vez de columna fija. */
  floating?: boolean;
  /** Cambia entre fijo y flotante (el menú de tres puntos). */
  onToggleFloating: () => void;
  // Abre una sección del panel (pestaña o sub-pestaña de Mi Perfil): la pide
  // Toogi con "PANEL: <id>" cuando guía al vendedor, y el chip de WhatsApp.
  onOpenPanel?: (section: string) => void;
}

export const DOCK_WIDTH = 380;

const UndoButton = ({ onClick, disabled = false }: { onClick: () => void; disabled?: boolean }) => (
  <div className="pl-10 pt-1 lg:pl-[50px]">
    <button
      onClick={onClick}
      disabled={disabled}
      className="rounded-full bg-white/80 px-3 py-1.5 text-xs text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white disabled:opacity-60"
    >
      Deshacer el último cambio de diseño
    </button>
  </div>
);
const MAX_HISTORY = 12;

const WELCOME_NEW =
  '¡Tu tienda ya está lista! Le puse el diseño que elegiste y productos de ejemplo para que veas cómo se ve. El diseño lo cambias cuando quieras: pídemelo aquí o entra a Editor Visual IA. Y con cualquier plan puedes crear tu propio diseño de plantilla.\n\nDesde aquí puedes pedirme lo que sea: mándame la foto de un producto y yo lo publico con descripción y precio, o pregúntame por tus pedidos.\n\nY si prefieres hablarme por WhatsApp, actívalo en Mi Perfil → WhatsApp Bot: registras tu número y me escribes desde ahí.';
// Viene del Estudio con su propia lista de productos (?studio=propios).
const WELCOME_OWN =
  '¡Tu tienda ya está lista! Le puse el diseño que elegiste y subí tus productos. Las fotos que les puse son de muestra, hechas con IA: mándame la foto real de cada producto y la cambio. El diseño lo cambias cuando quieras: pídemelo aquí o entra a Editor Visual IA. Y con cualquier plan puedes crear tu propio diseño de plantilla.\n\nDesde aquí puedes pedirme lo que sea: mándame la foto de un producto nuevo y yo lo publico con descripción y precio, o pregúntame por tus pedidos.\n\nY si prefieres hablarme por WhatsApp, actívalo en Mi Perfil → WhatsApp Bot: registras tu número y me escribes desde ahí.';
const WELCOME =
  'Hola, soy Toogi. Mándame la foto de un producto y lo publico, pregúntame por tus pedidos o pídeme cambios en tu tienda. También puedes hablarme por WhatsApp: se activa en Mi Perfil → WhatsApp Bot.';
const isWelcome = (m: DockMsg) => !!m.start || m.content === WELCOME || m.content === WELCOME_NEW || m.content === WELCOME_OWN;

// Bienvenida al llegar del Estudio: corta y con una sola invitación, subir la
// foto de su primer producto (o la real de los suyos). Lo demás va en sugerencias.
// Toogi ve la foto y arma la ficha (nombre y descripción); el precio siempre lo pregunta.
const START: Record<StartKind, { text: string; card: string; hint: string; send: string }> = {
  new: {
    text: '¡Tu tienda ya está en línea! Empecemos con tu primer producto: mándame una foto y yo armo la ficha.',
    card: 'Sube la foto de tu primer producto',
    hint: 'Yo escribo el nombre y la descripción. Tú me dices el precio y lo publico.',
    send: 'Quiero publicar este producto. Arma tú la ficha con la foto.',
  },
  own: {
    text: '¡Tu tienda ya está en línea! Subí tus productos con fotos de muestra hechas con IA. Mándame la foto real de cada uno y la cambio.',
    card: 'Sube la foto real de un producto',
    hint: 'Te digo de cuál creo que es y cambio la foto de muestra por la tuya.',
    send: 'Esta es la foto real de uno de mis productos. Dime de cuál es y cámbiala por la de muestra.',
  },
};
const WHATSAPP_OPENED =
  'Te abrí la configuración. Registra tu número de WhatsApp, verifícalo con el código que te llega y escríbeme al número de Toogi que aparece ahí.';

// Lo que contesta Toogi al tocar un botón de un paso (la acción ya se hizo).
const ASK_MISSING = '¿Qué me falta para vender?';
const choiceReply = (id: string, s: ActivationState, step: ActivationStep): string | null => {
  const pref = s.prefs?.sales;
  const pagos = (p: string | null) =>
    p === 'mercadopago' ? 'Te abrí Pagos: toca «Conectar con MercadoPago» y entra con tu cuenta.'
      : p === 'ambos' ? 'Te abrí Pagos: escribe tu número de WhatsApp y conecta tu cuenta de Mercado Pago.'
        : 'Te abrí Pagos: escribe el número de WhatsApp donde quieres recibir los pedidos y guarda.';
  switch (id) {
    case 'products': return 'Te abrí Mis Productos: arriba a la derecha está Nuevo Producto.';
    case 'pagos': return pagos(pref);
    case 'sales:whatsapp': return pagos('whatsapp');
    case 'sales:mercadopago': return pagos('mercadopago');
    case 'sales:ambos': return pagos('ambos');
    case 'whatsapp-bot': return s.whatsapp?.pending ? 'Te abrí WhatsApp Bot: escribe ahí el código que te llegó.' : WHATSAPP_OPENED;
    case 'reviews:si': return 'Listo, activé las reseñas. Cuando alguien deje una te aviso aquí para que la apruebes; también las ves en Mis Productos.';
    case 'envios':
    case 'delivery:domicilio': return 'Te abrí Envíos: elige cómo cobras el envío y guarda.';
    case 'delivery:acordar': return 'Listo. Cuando te llegue un pedido, acuerdas la entrega con tu cliente.';
    case 'delivery:servicio': return 'Listo, entonces no hace falta configurar envíos.';
    case 'share:whatsapp':
    case 'share:facebook': return 'Te abrí la ventana para compartirla.';
    case 'compartir': return 'Te abrí Compartir.';
    case 'order': return 'Te abrí tus pedidos.';
    case 'seen': return 'Que sea la primera de muchas.';
    case 'skip': return step === 'reviews'
      ? 'Va, quedan apagadas. Si luego las quieres, las enciendes en Mis Productos, en Reseñas.'
      : step === 'product' || step === 'sales'
      ? 'Va. Cuando quieras retomarlo, pregúntame qué te falta para vender.'
      : 'Va. Si luego quieres hacerlo, pregúntame qué te falta para vender.';
  }
  return null;
};
const OPENS_PANEL = new Set(['products', 'pagos', 'sales:whatsapp', 'sales:mercadopago', 'sales:ambos', 'whatsapp-bot', 'envios', 'delivery:domicilio', 'compartir', 'order']);

// Fotos de ejemplo que la IA puso en la plantilla al crear la tienda (Nature:
// las de «Nuestra Historia»). Llevan «Foto de ejemplo» encima; Toogi pregunta
// si se quedan. Siguen siendo de ejemplo mientras la imagen sea la misma.
type BannerRow = { id: string; data: { [k: string]: Json | undefined; imageUrl?: string; demoUrl?: string } };
const isDemoPhoto = (r: BannerRow) => !!r.data?.demoUrl && r.data.demoUrl === r.data.imageUrl;
const DEMO_Q_START = 'Una cosa más: en tu página';
const demoQuestion = (n: number) =>
  n === 1
    ? `${DEMO_Q_START}, en «Nuestra Historia», te puse una foto de ejemplo hecha con IA. Por ahora dice «Foto de ejemplo» encima. ¿La dejamos así o prefieres subir la tuya?`
    : `${DEMO_Q_START}, en «Nuestra Historia», te puse ${n} fotos de ejemplo hechas con IA. Por ahora dicen «Foto de ejemplo» encima. ¿Las dejamos así o prefieres subir las tuyas?`;
const DEMO_KEEP = /^\s*(s[ií]\b|d[eé]ja(las|la|rlas|rla)|que se queden|se quedan|as[ií] (est[aá]n |est[aá] )?bien|est[aá]n bien|me gustan|qu[eé]date con)/i;
const DEMO_MINE = /(sub(o|ir|irlas|irla)|cambi(o|ar|arlas|arla)|las m[ií]as|la m[ií]a|mis fotos|mi foto)/i;

type Suggestion = { label: string; text?: string; photo?: boolean; whatsapp?: boolean };
const SUGGESTIONS: Suggestion[] = [
  { label: 'Subir un producto con foto', photo: true, text: 'Publica este producto. Arma tú la ficha con la foto.' },
  { label: '¿Cómo van mis pedidos?', text: '¿Cómo van mis pedidos?' },
  { label: 'Hablarte por WhatsApp', whatsapp: true },
  { label: 'Cupón de bienvenida 10%', text: 'Crea un cupón BIENVENIDA de 10% de descuento' },
  { label: 'Quitar productos de ejemplo', text: 'Muéstrame mis productos para decidir cuáles borrar' },
  { label: 'Cambiar colores de la tienda', text: '¿Qué colores tiene mi tienda? Quiero cambiarlos' },
];
// Con sus propios productos no hay ejemplos que quitar: lo que sigue es cambiar las fotos de muestra.
const SUGGESTIONS_OWN: Suggestion[] = SUGGESTIONS.map((s) =>
  s.label === 'Quitar productos de ejemplo' ? { label: 'Cambiar la foto de un producto', text: 'Quiero cambiar la foto de uno de mis productos' } : s,
);
// Debajo de la tarjeta de bienvenida: pocas y sin repetir la de subir foto.
const pickLabels = (list: Suggestion[], labels: string[]) => labels.map((l) => list.find((s) => s.label === l)!).filter(Boolean);
const START_SUGGESTIONS: Record<StartKind, Suggestion[]> = {
  new: pickLabels(SUGGESTIONS, ['Quitar productos de ejemplo', 'Cambiar colores de la tienda', 'Hablarte por WhatsApp']),
  own: pickLabels(SUGGESTIONS_OWN, ['Cambiar colores de la tienda', 'Cupón de bienvenida 10%', 'Hablarte por WhatsApp']),
};

// Nombre de pila para el saludo (solo lo trae quien entró con Google).
const firstNameOf = (meta: Record<string, unknown> | undefined) => {
  const full = [meta?.full_name, meta?.name, meta?.given_name].find((v): v is string => typeof v === 'string' && !!v.trim());
  const first = full?.trim().split(/\s+/)[0] ?? '';
  return first && !first.includes('@') ? first.charAt(0).toUpperCase() + first.slice(1) : '';
};

// Red de seguridad: el agente tiene prohibido el Markdown en el panel, pero si
// se le escapa, que no se vean asteriscos ni almohadillas.
// Texto plano y sin emojis (el chat de Toogi es minimalista aunque el modelo se los ponga).
const plain = (s: string) => s
  .replace(/\*\*(.+?)\*\*/g, '$1')
  .replace(/^#{1,3}\s+/gm, '')
  .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]\uFE0F?\u200D?/gu, '')
  .replace(/\p{Emoji_Modifier}/gu, '')
  .replace(/[ \t]{2,}/g, ' ')
  .replace(/ +([.,;:!?])/g, '$1')
  .trim();

// Saludo grande, el mensaje y una tarjeta que abre la cámara o la galería.
// Bienvenida y pasos: la carita de Toogi a un lado, como sus mensajes del chat.
// El saludo va grande; lo que dice, en su burbuja; debajo, la tarjeta y los botones.
const ToogiSide = ({ children }: { children: ReactNode }) => (
  <div className="flex items-start gap-2 pt-1 duration-300 animate-in fade-in slide-in-from-bottom-2 lg:gap-2.5">
    <div className="w-8 shrink-0 lg:w-10"><ToogiAvatar className="h-8 w-8 lg:h-10 lg:w-10" /></div>
    <div className="min-w-0 flex-1 space-y-3">{children}</div>
  </div>
);

const ToogiSays = ({ greet, name, ink, text }: { greet: boolean; name: string; ink: string; text: string }) => (
  <>
    {greet && <p className="pt-0.5 text-[28px] font-light leading-tight tracking-tight" style={{ color: ink }}>{name ? `Hola, ${name}` : 'Hola'}</p>}
    <div className={`relative w-fit rounded-[22px] bg-white px-3.5 py-2.5 text-[13px] leading-[1.6] text-gray-800 shadow-[0_2px_12px_rgba(0,0,0,0.06)] ${greet ? '' : 'rounded-tl-lg'}`}>
      {!greet && <span aria-hidden className="absolute -left-1.5 top-2.5 h-4 w-4 rounded-full bg-white" />}
      <span className="relative">{text}</span>
    </div>
  </>
);

const StartBlock = ({ kind, name, accent, disabled, onPhoto }: { kind: StartKind; name: string; accent: string; disabled: boolean; onPhoto: () => void }) => {
  const ink = inkFor(accent);
  const copy = START[kind];
  return (
    <ToogiSide>
      <ToogiSays greet name={name} ink={ink} text={copy.text} />
      <button
        onClick={onPhoto}
        disabled={disabled}
        className="flex w-full items-center gap-3.5 rounded-[22px] border-2 border-dashed bg-white/80 p-4 text-left transition hover:bg-white disabled:opacity-60"
        style={{ borderColor: mixColors(ink, '#FFFFFF', 0.55) }}
      >
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: ink, boxShadow: `0 8px 20px ${mixColors(ink, '#FFFFFF', 0.55)}` }}
        >
          <Camera className="h-5 w-5" strokeWidth={2} />
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-snug text-gray-900">{copy.card}</span>
          <span className="mt-1 block text-[13px] leading-[1.5] text-gray-600">{copy.hint}</span>
        </span>
      </button>
    </ToogiSide>
  );
};

// Un paso hacia la primera venta, con el estilo de la bienvenida: texto de
// Toogi, tarjeta punteada con su ícono (si hay una acción principal, la tarjeta
// es el botón; si hay opciones, van dentro) y botones secundarios debajo.
const STEP_ICON: Record<StepIcon, typeof Camera> = { camera: Camera, star: Star, wallet: Wallet, chat: MessageCircle, truck: Truck, share: Share2, bag: ShoppingBag };

const StepBlock = ({ view, greet, name, accent, disabled, labelFor, onChoose }: {
  view: StepView;
  greet: boolean;
  name: string;
  accent: string;
  disabled: boolean;
  labelFor: (c: StepChoice) => string;
  onChoose: (c: StepChoice) => void;
}) => {
  const ink = inkFor(accent);
  const Icon = STEP_ICON[view.icon];
  const soft = mixColors(ink, '#FFFFFF', 0.55);
  const head = (
    <>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white" style={{ backgroundColor: ink, boxShadow: `0 8px 20px ${soft}` }}>
        <Icon className="h-5 w-5" strokeWidth={2} />
      </span>
      <span className="min-w-0">
        <span className="block break-words text-[15px] font-semibold leading-snug text-gray-900">{view.title}</span>
        <span className="mt-1 block text-[13px] leading-[1.5] text-gray-600">{view.hint}</span>
      </span>
    </>
  );
  const below = [...view.more, ...(view.canSkip ? [{ id: 'skip', label: 'Ahora no' }] : [])];
  return (
    <ToogiSide>
      <ToogiSays greet={greet} name={name} ink={ink} text={view.toogi} />
      {view.primary ? (
        <button
          onClick={() => onChoose(view.primary!)}
          disabled={disabled}
          className="flex w-full items-center gap-3.5 rounded-[22px] border-2 border-dashed bg-white/80 p-4 text-left transition hover:bg-white disabled:opacity-60"
          style={{ borderColor: soft }}
        >
          {head}
        </button>
      ) : (
        <div className="rounded-[22px] border-2 border-dashed bg-white/80 p-4" style={{ borderColor: soft }}>
          <div className="flex items-center gap-3.5">{head}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {view.options.map((c) => (
              <button
                key={c.id}
                onClick={() => onChoose(c)}
                disabled={disabled}
                className="rounded-full px-4 py-2 text-[13px] font-medium text-white transition hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: ink }}
              >
                {labelFor(c)}
              </button>
            ))}
          </div>
        </div>
      )}
      {below.length > 0 && (
        <div className="flex flex-col items-start gap-2 pt-0.5">
          {below.map((c) => (
            <button
              key={c.id}
              onClick={() => onChoose(c)}
              disabled={disabled}
              className="rounded-full bg-white/80 px-4 py-2 text-[13px] text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white disabled:opacity-60"
            >
              {labelFor(c)}
            </button>
          ))}
        </div>
      )}
    </ToogiSide>
  );
};

export const ToogiDock = ({ tenantId, accent, collapsed, onCollapsedChange: setCollapsed, floating = false, onToggleFloating, onOpenPanel }: Props) => {
  const storageKey = `toogo-dock:${tenantId}`;
  const fromStudio = new URLSearchParams(window.location.search).has('studio');
  const startKind: StartKind = new URLSearchParams(window.location.search).get('studio') === 'propios' ? 'own' : 'new';
  const startMsg: DockMsg = { role: 'assistant', content: START[startKind].text, start: startKind };
  const { loadSettings } = useTenantSettings();
  const [messages, setMessages] = useState<DockMsg[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (Array.isArray(saved) && saved.length) {
        return fromStudio ? [...saved, startMsg] : saved;
      }
    } catch { /* historial dañado: se empieza de cero */ }
    return [fromStudio ? startMsg : { role: 'assistant', content: WELCOME }];
  });
  const [firstName, setFirstName] = useState('');
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setFirstName(firstNameOf(data.session?.user?.user_metadata)));
  }, []);
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState<{ url: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  // En celular el chat vive detrás de un botón: al llegar del Estudio se abre
  // solo, para que vea la bienvenida y la invitación a subir su primer producto.
  const [mobileOpen, setMobileOpen] = useState(() => fromStudio && window.matchMedia('(max-width: 1023px)').matches);
  const [menu, setMenu] = useState(false);
  // Último punto de restauración del diseño (de Toogi o del wizard de temas).
  const [undoId, setUndoId] = useState<string | null>(getPendingSnapshot());
  const fileRef = useRef<HTMLInputElement>(null);
  // Si la foto viene de la tarjeta de bienvenida, se manda sola al terminar de subir.
  const autoSendRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // Fotos de ejemplo que siguen en la tienda (para la pregunta de Toogi).
  const [demoPhotos, setDemoPhotos] = useState(0);

  // Avance hacia la primera venta: Toogi dice cada paso UNA vez, con sus
  // botones. Si el vendedor lo hace por su cuenta, sale el siguiente (también
  // una vez); si no hace nada, ya no vuelve solo (salvo que lo pida).
  const activation = useActivation(tenantId);
  const [arrivedFromStudio] = useState(fromStudio);
  // Punto en el botón de Toogi cuando dijo algo con el chat cerrado.
  const [unread, setUnread] = useState(false);
  const chatVisible = () => (window.matchMedia('(min-width: 1024px)').matches ? !collapsed : mobileOpen);
  // Lo primero que dice al abrir el panel lleva el saludo; lo que sigue después, no.
  const firstLookRef = useRef(true);
  useEffect(() => {
    if (!activation || busy) return;
    const greet = firstLookRef.current;
    firstLookRef.current = false;
    const step = proactiveStep(tenantId, activation);
    if (!step || shownThisVisit(tenantId, step)) return;
    markShown(tenantId, activation, step);
    // Recién llegado del Estudio, la bienvenida ya le pide su primer producto.
    if (step === 'product' && arrivedFromStudio) return;
    const view = stepView(activation, step);
    if (!view) return;
    const msg: DockMsg = { role: 'assistant', content: view.toogi, nudge: step, greet };
    // Chat sin plática (solo el «Hola, soy Toogi»): el paso ocupa su lugar, sin dos saludos.
    setMessages((m) => (m.length === 1 && m[0].content === WELCOME ? [msg] : [...m, msg]));
    if (!chatVisible()) setUnread(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activation, busy]);
  useEffect(() => {
    if (chatVisible()) setUnread(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsed, mobileOpen]);

  // Inventario bajo y carritos abandonados (Basic y Premium) y reseñas por
  // aprobar (todos): Toogi dice una vez lo nuevo desde la última vez (la base
  // lo marca como dicho). Un poco después de abrir, para que no se encime con
  // el saludo o el paso de bienvenida; primero el inventario, luego los
  // carritos y al final las reseñas.
  useEffect(() => {
    let off = false;
    const t = window.setTimeout(() => {
      void (async () => {
        const s = await toogiLowStock(tenantId);
        if (off) return;
        if (s) {
          setMessages((m) => [...m, { role: 'assistant', content: toogiStockMessage(s), stock: true }]);
          if (!chatVisible()) setUnread(true);
        }
        const c = await toogiCarts(tenantId);
        if (off) return;
        if (c) {
          setMessages((m) => [...m, { role: 'assistant', content: toogiCartsMessage(c), cart: true }]);
          if (!chatVisible()) setUnread(true);
        }
        // Reseñas nuevas por aprobar (todos los planes).
        const r = await toogiReviews(tenantId);
        if (off || !r) return;
        setMessages((m) => [...m, { role: 'assistant', content: toogiReviewsMessage(r), review: true }]);
        if (!chatVisible()) setUnread(true);
      })();
    }, 1500);
    return () => { off = true; window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  // «¿Qué me falta para vender?» (menú): el paso pendiente aunque ya lo haya visto o descartado.
  const askMissing = async () => {
    setMessages((m) => [...m, { role: 'user', content: ASK_MISSING }]);
    const s = await refreshActivation(tenantId);
    const view = s ? stepView(s, s.current) : null;
    if (s?.current && view) markShown(tenantId, s, s.current);
    setMessages((m) => [...m, view && s?.current
      ? { role: 'assistant', content: view.toogi, nudge: s.current }
      : { role: 'assistant', content: s?.activated
        ? 'Tu tienda ya está vendiendo. Si quieres más ventas, pídeme un cupón o ideas para compartirla.'
        : 'Ya tienes todo listo para vender. Comparte la liga de tu tienda con tus clientes y aquí te aviso cuando llegue tu primer pedido.' }]);
  };

  const [copied, setCopied] = useState<null | boolean>(null);
  const labelFor = (c: StepChoice) => (c.id === 'share:copy' && copied !== null ? (copied ? 'Liga copiada' : 'No se pudo copiar') : c.label);

  const pickChoice = (c: StepChoice, step: ActivationStep) => {
    if (!activation) return;
    if (c.id === 'photo') {
      autoSendRef.current = PHOTO_SEND[activation.product?.variant === 'photo' ? 'photo' : 'new'];
      fileRef.current?.click();
      return;
    }
    const reply = choiceReply(c.id, activation, step);
    setMessages((m) => [...m, { role: 'user', content: c.label }, ...(reply ? [{ role: 'assistant' as const, content: reply }] : [])]);
    if (OPENS_PANEL.has(c.id)) setMobileOpen(false);
    const r = runChoice(tenantId, activation, c.id, step);
    if (r instanceof Promise) {
      void r.then((v) => {
        setCopied(v === 'copied');
        window.setTimeout(() => setCopied(null), 2200);
        setMessages((m) => [...m, {
          role: 'assistant',
          content: v === 'copied' ? 'Te copié la liga de tu tienda: pégala donde quieras.' : 'No pude copiar la liga. La tienes en la pestaña Compartir.',
        }]);
      });
    }
  };

  const loadDemoPhotos = async (): Promise<BannerRow[]> => {
    const { data } = await supabase.from('visual_editor_data').select('id, data').eq('tenant_id', tenantId).eq('element_type', 'banner');
    return ((data ?? []) as BannerRow[]).filter(isDemoPhoto);
  };

  // Si la tienda aún tiene fotos de ejemplo, Toogi pregunta una vez si se quedan.
  useEffect(() => {
    let off = false;
    void loadDemoPhotos().then((rows) => {
      if (off) return;
      setDemoPhotos(rows.length);
      if (rows.length) {
        setMessages((m) => (m.some((x) => x.content.startsWith(DEMO_Q_START)) ? m : [...m, { role: 'assistant', content: demoQuestion(rows.length) }]));
      }
    });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const keepDemoPhotos = async (said = 'Dejarlas') => {
    setMessages((m) => [...m, { role: 'user', content: said }]);
    setBusy(true);
    const rows = await loadDemoPhotos();
    const results = await Promise.all(
      rows.map((r) => {
        const { demoUrl: _demo, ...rest } = r.data;
        return supabase.from('visual_editor_data').update({ data: rest }).eq('id', r.id);
      }),
    );
    const failed = results.some((r) => r.error);
    setBusy(false);
    setDemoPhotos(failed ? rows.length : 0);
    setMessages((m) => [...m, {
      role: 'assistant',
      content: failed
        ? 'No pude guardarlo. ¿Lo intentas otra vez en un momento?'
        : rows.length === 1 ? 'Listo, se queda. Ya no dice «Foto de ejemplo».' : 'Listo, se quedan. Ya no dicen «Foto de ejemplo».',
    }]);
    window.dispatchEvent(new CustomEvent('toogo:design-updated'));
  };

  const uploadOwnPhotos = (said = 'Subir las mías') => {
    setMessages((m) => [...m, { role: 'user', content: said }, {
      role: 'assistant',
      content: 'Te abro el Editor Visual: toca cada foto de «Nuestra Historia» y sube la tuya. En cuanto la cambias, el aviso desaparece.',
    }]);
    setMobileOpen(false);
    if (onOpenPanel) onOpenPanel('editor-visual');
    else window.location.assign('/dashboard?tab=editor-visual');
  };

  useEffect(() => {
    const onSnapshot = (e: Event) => {
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (id) {
        setUndoId(id);
        setPendingSnapshot(id);
      }
    };
    window.addEventListener('toogo:design-snapshot', onSnapshot);
    return () => window.removeEventListener('toogo:design-snapshot', onSnapshot);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
    } catch { /* sin espacio */ }
  }, [messages, storageKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  // Quitar ?studio=1 de la URL para que un recargar no repita la bienvenida.
  useEffect(() => {
    if (!fromStudio) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('studio');
    window.history.replaceState({}, '', url.toString());
  }, [fromStudio]);

  const attach = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setUploading(true);
    try {
      const small = await compressImage(file);
      const ext = small.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${tenantId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { data, error } = await supabase.storage
        .from('product-images')
        .upload(path, small, { cacheControl: '31536000', upsert: false });
      if (error) throw error;
      const url = supabase.storage.from('product-images').getPublicUrl(data.path).data.publicUrl;
      const auto = autoSendRef.current;
      autoSendRef.current = null;
      if (auto) void send(auto, url);
      else setPendingImage({ url, preview: URL.createObjectURL(small) });
    } catch (e) {
      console.error('[ToogiDock] upload:', e);
      setMessages((m) => [...m, { role: 'assistant', content: 'No pude subir esa foto. ¿Intentas con otra?' }]);
    } finally {
      setUploading(false);
    }
  };

  const send = async (raw?: string, imageUrl?: string) => {
    const image = imageUrl ?? pendingImage?.url;
    const text = (raw ?? input).trim() || (image ? 'Publica este producto. Arma tú la ficha con la foto.' : '');
    if (!text || busy) return;
    const lastToogi = [...messages].reverse().find((m) => m.role === 'assistant');
    if (!image && demoPhotos > 0 && lastToogi?.content.startsWith(DEMO_Q_START)) {
      if (DEMO_KEEP.test(text)) { setInput(''); return keepDemoPhotos(text); }
      if (DEMO_MINE.test(text)) { setInput(''); return uploadOwnPhotos(text); }
    }
    setInput('');
    setPendingImage(null);
    const history = messages
      .filter((m) => !isWelcome(m) && m.content !== WHATSAPP_OPENED)
      .slice(-MAX_HISTORY)
      // La foto va como «[Imagen: URL]»: así Toogi la tiene cuando le contestan el precio.
      // La que generó Toogi, como «[Imagen generada: URL]»: así sabe cuál poner
      // cuando le dicen «ponla en el hero» en el siguiente mensaje.
      .map((m) => ({
        role: m.role,
        content: !m.image ? m.content
          : m.role === 'user' ? `${m.content} [Imagen: ${m.image}]` : `${m.content} [Imagen generada: ${m.image}]`,
      }));
    setMessages((m) => [...m, { role: 'user', content: text, image }]);
    setBusy(true);
    // Punto de restauración ANTES de que Toogi toque nada. Si al final el
    // diseño quedó igual (p. ej. solo preguntó por pedidos), se descarta.
    const before = await readDesignState(tenantId);
    const snapId = before ? await saveDesignSnapshot(tenantId, text.slice(0, 60), before) : null;
    try {
      const { data, error } = await supabase.functions.invoke('whatsapp-ai-agent', {
        // channel: el agente sabe que está dentro del panel (no en WhatsApp).
        body: { tenantId, message: text, history, channel: 'dashboard', ...(image ? { imageUrl: image } : {}) },
      });
      if (error) throw error;
      setMessages((m) => [...m, { role: 'assistant', content: plain(data?.response || 'Listo.'), image: data?.generatedImageUrl || undefined }]);
      if (data?.openPanel && onOpenPanel) {
        setMobileOpen(false);
        onOpenPanel(data.openPanel);
      }
    } catch (e) {
      console.error('[ToogiDock]:', e);
      setMessages((m) => [...m, { role: 'assistant', content: 'Algo falló de mi lado. Inténtalo otra vez en un momento.' }]);
    } finally {
      if (snapId) {
        // El agente puede haber aplicado herramientas aunque fallara al final.
        const after = await readDesignState(tenantId);
        if (!after || designStateKey(after) !== designStateKey(before)) {
          setUndoId(snapId);
          setPendingSnapshot(snapId);
          // El botón de deshacer se queda junto a esta respuesta, no al final.
          setMessages((m) => {
            const at = m.length - 1;
            return at >= 0 && m[at].role === 'assistant' ? m.map((x, i) => (i === at ? { ...x, undo: snapId } : x)) : m;
          });
        } else {
          void discardDesignSnapshot(snapId);
        }
      }
      setBusy(false);
      // Lo que haya cambiado Toogi se refleja en el resto del panel.
      window.dispatchEvent(new CustomEvent('toogo:data-updated'));
      await loadSettings();
      window.dispatchEvent(new CustomEvent('toogo:design-updated'));
    }
  };

  const undo = async () => {
    if (!undoId || busy) return;
    setBusy(true);
    const ok = await restoreDesignSnapshot(tenantId, undoId);
    setBusy(false);
    if (ok) {
      setUndoId(null);
      setPendingSnapshot(null);
      setMessages((m) => [...m, { role: 'assistant', content: 'Listo, deshice el último cambio. Tu tienda volvió a como estaba.' }]);
      await loadSettings();
      window.dispatchEvent(new CustomEvent('toogo:design-updated'));
    } else {
      setMessages((m) => [...m, { role: 'assistant', content: 'No pude deshacer ese cambio. Dime qué quieres regresar y lo hago a mano.' }]);
    }
  };

  // La plática va siempre en orden, como cualquier chat: las sugerencias van
  // pegadas a la bienvenida y el "Deshacer" a la respuesta que cambió el diseño.
  // Si el vendedor sigue escribiendo, lo nuevo sale debajo y esos botones se
  // quedan donde estaban (no brincan al final).
  const welcomeAt = messages.reduce((at, m, i) => (m.role === 'assistant' && isWelcome(m) ? i : at), -1);
  const welcomeMsg = messages[welcomeAt];
  const suggestions = welcomeMsg?.start
    ? START_SUGGESTIONS[welcomeMsg.start]
    : welcomeMsg?.content === WELCOME_OWN ? SUGGESTIONS_OWN : SUGGESTIONS;
  const undoAnchored = !!undoId && messages.some((m) => m.undo === undoId);
  const demoAt = demoPhotos > 0 ? messages.reduce((at, m, i) => (m.role === 'assistant' && m.content.startsWith(DEMO_Q_START) ? i : at), -1) : -1;
  // Botones del paso: solo en la última sugerencia y mientras ese paso siga sin hacer.
  const nudgeAt = messages.reduce((at, m, i) => (m.nudge ? i : at), -1);
  const stockAt = messages.reduce((at, m, i) => (m.stock ? i : at), -1);
  const cartAt = messages.reduce((at, m, i) => (m.cart ? i : at), -1);
  const reviewAt = messages.reduce((at, m, i) => (m.review ? i : at), -1);
  const nudgeStep = nudgeAt >= 0 ? messages[nudgeAt].nudge! : null;
  const nudgePending = !!nudgeStep && !!activation && (nudgeStep === 'first_sale' ? activation.next === 'first_sale' : !activation.done?.[nudgeStep]);
  const nudgeView = nudgePending ? stepView(activation, nudgeStep) : null;

  const pickSuggestion = (s: Suggestion) => {
    if (s.whatsapp) {
      setMessages((m) => [...m, { role: 'user', content: 'Quiero hablarte por WhatsApp' }, { role: 'assistant', content: WHATSAPP_OPENED }]);
      setMobileOpen(false);
      if (onOpenPanel) onOpenPanel('whatsapp-bot');
      else window.location.assign('/dashboard?tab=whatsapp-bot');
      return;
    }
    if (s.photo) {
      setInput(s.text ?? '');
      autoSendRef.current = null;
      fileRef.current?.click();
      return;
    }
    void send(s.text);
  };

  const panel = (
    <div className="flex h-full flex-col" style={{ ...wallStyle(accent), ...CHAT_FONT }}>
      <div className="relative flex items-center gap-2.5 border-b border-black/5 bg-white px-4 py-3 text-gray-900">
        <ToogiAvatar className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">Toogi</p>
          <p className="flex items-center gap-1.5 text-[11px] text-gray-500">
            <span className="h-1.5 w-1.5 rounded-full bg-green-500" /> Tu asistente, siempre aquí
          </p>
        </div>
        <div className="relative">
          <button onClick={() => setMenu((v) => !v)} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900" aria-label="Opciones">
            <MoreVertical className="h-4 w-4" />
          </button>
          {menu && (
            <div className="absolute right-0 top-9 z-10 w-52 overflow-hidden rounded-xl border bg-white text-sm text-gray-800 shadow-lg">
              <button className="block w-full px-3 py-2 text-left hover:bg-gray-50" onClick={() => { setMenu(false); setMessages([{ role: 'assistant', content: WELCOME }]); }}>
                Nueva conversación
              </button>
              <button className="block w-full px-3 py-2 text-left hover:bg-gray-50 disabled:opacity-50" disabled={busy} onClick={() => { setMenu(false); void askMissing(); }}>
                {ASK_MISSING}
              </button>
              <button className="hidden w-full px-3 py-2 text-left hover:bg-gray-50 lg:block" onClick={() => { setMenu(false); onToggleFloating(); }}>
                {floating ? 'Fijar a Toogi a un lado' : 'Usar a Toogi flotante'}
              </button>
            </div>
          )}
        </div>
        <button onClick={() => { setCollapsed(true); setMobileOpen(false); }} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900" aria-label="Ocultar">
          <span className="hidden lg:inline">{floating ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</span>
          <span className="lg:hidden"><X className="h-4 w-4" /></span>
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <Bokeh />
        <div className="absolute inset-0 space-y-3 overflow-y-auto p-4">
          {messages.map((m, i) => (
            <Fragment key={i}>
              {m.role === 'user' ? (
                <UserBubble dense>
                  {m.image && <img src={m.image} alt="" className="mb-2 max-h-40 rounded-xl" />}
                  {m.content}
                </UserBubble>
              ) : i === nudgeAt && nudgeView ? (
                <StepBlock
                  view={nudgeView}
                  greet={!!m.greet}
                  name={firstName}
                  accent={accent}
                  disabled={busy || uploading}
                  labelFor={labelFor}
                  onChoose={(c) => pickChoice(c, nudgeView.step)}
                />
              ) : m.start ? (
                <StartBlock
                  kind={m.start}
                  name={firstName}
                  accent={accent}
                  disabled={busy || uploading}
                  onPhoto={() => {
                    autoSendRef.current = START[m.start!].send;
                    fileRef.current?.click();
                  }}
                />
              ) : (
                <ToogiBubble dense first={i === 0 || messages[i - 1].role !== 'assistant'} tone={m.stock || m.cart ? 'aviso' : 'normal'}>
                  {m.content}
                  {m.image && <img src={m.image} alt="" className="mt-2 max-h-48 rounded-xl" />}
                </ToogiBubble>
              )}
              {m.undo && m.undo === undoId && <UndoButton onClick={() => void undo()} disabled={busy} />}
              {i === demoAt && (
                <div className="flex flex-wrap gap-1.5 pl-10 pt-1 lg:pl-[50px]">
                  {([['Dejarlas', () => void keepDemoPhotos()], ['Subir las mías', () => uploadOwnPhotos()]] as const).map(([label, run]) => (
                    <button
                      key={label}
                      onClick={run}
                      disabled={busy}
                      className="rounded-full bg-white/80 px-3 py-1.5 text-xs text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white disabled:opacity-60"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {i === stockAt && onOpenPanel && (
                <div className="flex flex-wrap gap-1.5 pl-10 pt-1 lg:pl-[50px]">
                  <button
                    onClick={() => { setMobileOpen(false); onOpenPanel('productos'); }}
                    className="rounded-full bg-white/80 px-3 py-1.5 text-xs text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white"
                  >
                    Ver productos
                  </button>
                </div>
              )}
              {i === cartAt && onOpenPanel && (
                <div className="flex flex-wrap gap-1.5 pl-10 pt-1 lg:pl-[50px]">
                  <button
                    onClick={() => { setMobileOpen(false); onOpenPanel('ordenes'); }}
                    className="rounded-full bg-white/80 px-3 py-1.5 text-xs text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white"
                  >
                    Ver carritos
                  </button>
                </div>
              )}
              {i === reviewAt && onOpenPanel && (
                <div className="flex flex-wrap gap-1.5 pl-10 pt-1 lg:pl-[50px]">
                  <button
                    onClick={() => { setMobileOpen(false); onOpenPanel('productos'); focusReviews(); }}
                    className="rounded-full bg-white/80 px-3 py-1.5 text-xs text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white"
                  >
                    Ver reseñas
                  </button>
                </div>
              )}
              {i === welcomeAt && m.start && (
                <div className="flex flex-col items-start gap-2 pl-10 pt-0.5 lg:pl-[50px]">
                  {suggestions.map((s) => (
                    <button
                      key={s.label}
                      onClick={() => pickSuggestion(s)}
                      disabled={busy}
                      className="rounded-full bg-white/80 px-4 py-2 text-[13px] text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white disabled:opacity-60"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {i === welcomeAt && !m.start && (
                <div className="flex flex-wrap gap-1.5 pl-10 pt-1 lg:pl-[50px]">
                  {suggestions.map((s) => (
                    <button
                      key={s.label}
                      onClick={() => pickSuggestion(s)}
                      disabled={busy}
                      className="rounded-full bg-white/80 px-3 py-1.5 text-xs text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white disabled:opacity-60"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </Fragment>
          ))}
          {/* Un cambio de diseño que no vino de esta plática (p. ej. el asistente de temas) */}
          {undoId && !undoAnchored && !busy && <UndoButton onClick={() => void undo()} />}
          {busy && <ToogiBubble dense typing typingLabel="Toogi está trabajando…" first={messages[messages.length - 1]?.role !== 'assistant'} />}
          <div ref={endRef} />
        </div>
      </div>

      <div className="relative px-3 pb-3 pt-1">
        {(pendingImage || uploading) && (
          <div className="mb-2 flex items-center gap-2 rounded-2xl bg-white/80 px-3 py-2 ring-1 ring-black/5">
            {uploading ? (
              <span className="flex items-center gap-2 text-xs text-gray-600"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Subiendo foto…</span>
            ) : (
              <>
                <img src={pendingImage!.preview} alt="" className="h-12 w-12 rounded-lg object-cover" />
                <span className="flex-1 text-xs text-gray-600">Foto lista para publicar</span>
                <button onClick={() => setPendingImage(null)} className="text-xs text-gray-500 underline">Quitar</button>
              </>
            )}
          </div>
        )}
        <Composer
          value={input}
          onChange={setInput}
          onSend={() => send()}
          brand={accent}
          disabled={busy}
          canSend={!uploading && (!!input.trim() || !!pendingImage)}
          placeholder="Pídele algo a Toogi…"
          left={
            <button
              onClick={() => { autoSendRef.current = null; fileRef.current?.click(); }}
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 disabled:opacity-50"
              aria-label="Adjuntar foto"
              disabled={uploading || busy}
            >
              <ImagePlus className="h-5 w-5" />
            </button>
          }
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) attach(f);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );

  return (
    <>
      {/* Escritorio, flotante: la bolsa de Toogi abre y cierra la tarjeta del chat */}
      {floating && (
        <>
          {!collapsed && (
            <div
              className="fixed bottom-[104px] right-6 z-40 hidden w-[400px] overflow-hidden rounded-[26px] shadow-[0_24px_70px_rgba(17,17,17,0.22)] ring-1 ring-black/5 duration-200 animate-in fade-in slide-in-from-bottom-3 lg:block"
              style={{ height: 'min(640px, calc(100vh - 140px))' }}
            >
              {panel}
            </div>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="fixed bottom-6 right-6 z-40 hidden h-[68px] w-[68px] items-center justify-center rounded-full bg-white shadow-[0_12px_32px_rgba(17,17,17,0.18)] ring-1 ring-black/5 transition hover:scale-105 lg:flex"
            aria-label={collapsed ? 'Hablar con Toogi' : 'Cerrar el chat de Toogi'}
            aria-expanded={!collapsed}
          >
            {collapsed
              ? <img src={TOOGI_IMG} alt="" className="h-12 w-12 object-contain" draggable={false} />
              : <X className="h-6 w-6 text-gray-700" />}
            {unread && <span className="absolute right-0.5 top-0.5 h-3 w-3 rounded-full ring-2 ring-white" style={{ backgroundColor: accent }} aria-label="Toogi tiene algo para ti" />}
          </button>
        </>
      )}

      {/* Escritorio, fijo: columna a la derecha (el dashboard le deja espacio con padding) */}
      {floating ? null : !collapsed ? (
        <aside className="fixed right-0 top-0 z-30 hidden h-screen border-l shadow-xl lg:block" style={{ width: DOCK_WIDTH }}>
          {panel}
        </aside>
      ) : (
        <button
          onClick={() => setCollapsed(false)}
          className="fixed right-0 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center gap-1.5 rounded-l-2xl px-2 py-3 text-white shadow-lg lg:flex"
          style={{ backgroundColor: accent }}
        >
          <ToogiAvatar className="h-8 w-8" />
          <span className="text-[11px] font-semibold [writing-mode:vertical-rl]">Toogi</span>
          {unread && <span className="absolute -left-1 top-1 h-3 w-3 rounded-full bg-white" aria-label="Toogi tiene algo para ti" />}
        </button>
      )}

      {/* Celular / tablet: botón flotante y pantalla completa */}
      {!mobileOpen && (
        <button
          onClick={() => { setMobileOpen(true); if (!floating) setCollapsed(false); }}
          className="fixed bottom-4 right-4 z-30 flex items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-4 text-sm font-semibold text-gray-900 shadow-[0_12px_32px_rgba(17,17,17,0.18)] ring-1 ring-black/5 lg:hidden"
        >
          <img src={TOOGI_IMG} alt="" className="h-9 w-9 object-contain" draggable={false} /> Toogi
          {unread && <span className="absolute right-0.5 top-0.5 h-3 w-3 rounded-full ring-2 ring-white" style={{ backgroundColor: accent }} aria-label="Toogi tiene algo para ti" />}
        </button>
      )}
      {mobileOpen && <div className="fixed inset-0 z-40 lg:hidden">{panel}</div>}
    </>
  );
};
