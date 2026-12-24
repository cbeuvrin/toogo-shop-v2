import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { Helmet } from 'react-helmet-async';
import { supabase } from '@/integrations/supabase/client';
import { logFunnel, type FunnelEvent } from '@/lib/studioFunnel';
import { PlanPromoModal } from '@/components/PlanPromoModal';
import { usePlatformFacebookPixel } from '@/hooks/usePlatformFacebookPixel';
import { applyTweak, buildProposals, colorFromText, detectBusiness, isDark, paletteFromColor, paletteIdFor, styleById, suggestStyle, templateLabel, withFont, withPalette, withTemplate, STYLES, type Palette, type Tweak } from './designEngine';
import { extractLogoColors } from './logoColors';
import { cleanLogoBlob } from '@/utils/cleanLogo';
import { TOOGO_BLUE } from './dashboardDesign';
import { bump, type StudioDesignMeta } from './designMeta';
import { directionsKey, directionToProposal, fetchDirections } from './aiDirections';
import { logoKey, logoSizes, logoSpecFor, makeLogo, type MadeLogo } from './logoMaker';
import { createStoreFromStudio, dashboardHandshakeUrl, type CreateProgress, type CreateStepId } from './studioCreate';
import { PreviewCanvas, type CanvasView, type Device } from './PreviewCanvas';
import { MobilePreviewButton, MobilePreviewSheet, useIsDesktop } from './MobilePreview';
import { MobileDesignCard, MobileDesignPicker, PhoneFrame } from './MobileDesignPicker';
import { DesignsWidget, LogoWidget, NameWidget, PaymentsWidget, ProductsWidget, StyleWidget } from './StudioWidgets';
import { AccountWidget, CreatingWidget } from './AccountStep';
import { canUseGoogleHere, isGoogleAuthEnabled } from '@/lib/googleAuth';
import { Bokeh, CHAT_FONT, Composer, ToogiBubble, UserBubble, WidgetCard, wallStyle } from './ChatUI';
import { StudioStart } from './StudioStart';
import { askStudioToogi, isQuestion, MAX_QUESTIONS_PER_SESSION, type ToogiAnswer } from './studioToogi';
import { looksLikeList, MAX_PRODUCTS_FREE, previewProducts, readProductList } from './productList';
import type { DashboardDesign, DesignProposal, PaymentsChoice, StudioBrief, StudioProduct, StyleId } from './types';
import { ToogoFont } from '@/components/ToogoFont';
import { TEMPLATES } from '@/lib/templatesCatalog';

// /crear — el Estudio: crear la tienda platicando con Toogi (estilo Lovable).
// Izquierda: la conversación con preguntas y respuestas rápidas.
// Derecha: la tienda REAL (las plantillas de producción) armándose en vivo.

type Step = 'idea' | 'nombre' | 'estilo' | 'logo' | 'productos' | 'cobros' | 'diseno' | 'panel' | 'cuenta' | 'creando' | 'listo';
interface Msg {
  id: number;
  /** 'options': la tarjeta de un paso que quedó atrás en la plática (resumen sin botones). */
  from: 'toogi' | 'user' | 'options';
  /** En 'options', el título de la tarjeta. */
  text: string;
  /** En 'options', las opciones que mostraba. */
  options?: string[];
  /** Toogi "escribiendo": se ven puntitos hasta que llega el texto. */
  typing?: boolean;
  /** Mientras se escribe este mensaje no se muestra la tarjeta del paso. */
  gate?: boolean;
}

// Color de la pared y la caja mientras la tienda aún no tiene diseño: el azul de Toogi
const TOOGI_BLUE = '#2671DE';

const STEPPER: { id: Step; label: string }[] = [
  { id: 'nombre', label: 'Nombre' },
  { id: 'estilo', label: 'Estilo' },
  { id: 'logo', label: 'Logo' },
  { id: 'productos', label: 'Productos' },
  { id: 'cobros', label: 'Cobros' },
  { id: 'diseno', label: 'Diseño' },
  { id: 'cuenta', label: 'Crear' },
];
// Sin paso «Panel»: el panel es de Toogo, siempre azul y con Toogi a un lado.
const ORDER: Step[] = ['idea', 'nombre', 'estilo', 'logo', 'productos', 'cobros', 'diseno', 'cuenta', 'creando', 'listo'];
const DASHBOARD: DashboardDesign = { layout: 'toogi-lado', accent: 'toogo' };
const MOBILE_PREVIEW_TIP = 'Si cierras el celular, el botón azul de arriba lo vuelve a abrir.';
// En el celular los colores y la letra quedan arriba del teléfono, no abajo.
const DESKTOP_PICKER_HINT = 'con las flechas los recorres, y abajo eliges el color y la letra';
const MOBILE_PICKER_HINT = 'en el celular los recorres con las flechas, y arriba eliges el color y la letra';

const EMPTY_BRIEF: StudioBrief = {
  idea: '', storeName: '', subdomain: '', style: null,
  logoChoice: null, logoDataUrl: null, logoColors: [], palette: null, paletteName: null, payments: null,
  productsChoice: null, productsText: '', products: [],
};

const STORAGE_KEY = 'toogo-studio:v1';
// El logo subido, aparte: en localStorage puede no caber junto con la plática y
// se perdería en la ida y vuelta a Google. sessionStorage sobrevive a esa
// navegación en la misma pestaña.
const LOGO_STASH_KEY = 'toogo-studio:logo';

// Estilo de la entrevista → dirección creativa equivalente (mismo mapa que studio-directions).
const STYLE_DIRECTION: Record<string, string> = {
  minimalista: 'minimalista', elegante: 'lujo', divertido: 'colorida', natural: 'artesanal', atrevido: 'urbana', editorial: 'editorial',
};

// «Otro diseño» con la IA: cuántas direcciones nuevas por sesión (después, el motor local).
const MAX_REGENERATIONS = 5;

interface Saved {
  step: Step;
  brief: StudioBrief;
  messages: Msg[];
  proposals: DesignProposal[];
  selected: number;
  dashboard: DashboardDesign;
  /** Lo que Toogi leyó de su lista y aún no confirma. */
  productsDraft?: StudioProduct[] | null;
  /** Direcciones creativas de la IA ya recibidas (para no pedirlas otra vez al recargar). */
  ai?: { key: string; proposals: DesignProposal[] } | null;
}

function loadSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Saved;
    if (s.brief?.logoChoice === 'subido' && !s.brief.logoDataUrl) {
      const stashed = sessionStorage.getItem(LOGO_STASH_KEY);
      if (stashed) s.brief = { ...s.brief, logoDataUrl: stashed };
    }
    // Si se quedó a medio crear, se regresa al paso de cuenta (la creación no se reanuda sola).
    if (s.step === 'creando' || s.step === 'listo') s.step = 'cuenta';
    // El color ya no se pregunta en la entrevista (se elige en el paso de diseño):
    // quien se quedó en ese paso sigue con el logo.
    const legacyColor = (s.step as string) === 'color';
    if (legacyColor) s.step = 'logo';
    // Lo que estaba "escribiéndose" al cerrar ya se muestra completo.
    // (Una respuesta de Toogi que no alcanzó a llegar se descarta.)
    s.messages = (s.messages ?? []).filter((m) => m.text || m.from === 'options').map((m) => ({ ...m, typing: false, gate: false }));
    if (legacyColor) s.messages.push({ id: Date.now(), from: 'toogi', text: '¿Ya tienes logo?' });
    return s;
  } catch {
    return null;
  }
}

const QUESTIONS: Record<Step, (b: StudioBrief) => string> = {
  idea: () => '¿Qué tienda quieres crear?',
  nombre: (b) => {
    const k = detectBusiness(b.idea);
    return k.id === 'general'
      ? '¡Me gusta! Te hago unas preguntas rápidas y con eso te preparo tus diseños.\n\nPrimero: ¿cómo se llama tu tienda?'
      : `¡Qué buena idea! Una tienda de ${k.label}. Te hago unas preguntas rápidas y con eso te preparo tus diseños.\n\nPrimero: ¿cómo se llama tu tienda?`;
  },
  estilo: (b) => `«${b.storeName}» suena muy bien. Tu dirección será ${b.subdomain}.toogo.store.\n\n¿Qué estilo va con tu marca?`,
  logo: (b) => `${styleById(b.style).label}, buena elección.\n\n¿Ya tienes logo?`,
  productos: (b) =>
    (b.logoChoice === 'subido'
      ? '¡Qué bonito logo! Tomé sus colores para una de las propuestas.'
      : b.logoChoice === 'ia'
        ? 'Perfecto: al crear tu tienda te diseño uno con IA.'
        : 'Va, por ahora tu nombre será tu logo.') +
    '\n\n¿Ya tienes tus productos? Pégame la lista con nombre y precio, como la tengas: de tus notas, de WhatsApp o de un Excel. Si no, te pongo unos de ejemplo y los cambias después.',
  cobros: (b) => {
    const n = b.products?.length ?? 0;
    const lead = b.productsChoice === 'lista' && n
      ? `Listo: al crear tu tienda subo ${n === 1 ? 'tu producto' : `tus ${n} productos`}.`
      : b.productsChoice === 'ejemplos'
        ? 'Va, te pongo unos de ejemplo y en tu panel los cambias por los tuyos.'
        : '';
    return `${lead ? `${lead}\n\n` : ''}¿Cómo quieres cobrar?`;
  },
  diseno: (b) =>
    `Listo. Te dejo ${TEMPLATES.length} diseños a elegir para ${b.storeName}: con las flechas los recorres, y abajo eliges el color y la letra. También puedes pedírmelo aquí: «azul marino», «más oscuro»…\n\nEsos mismos diseños los tienes en tu panel: lo cambias cuando quieras, desde ahí o pidiéndomelo. Y si te suscribes a cualquier plan, puedes crear tu propio diseño a la medida de tu marca.`,
  panel: () =>
    '¡Excelente elección! Ahora tu panel: ahí vas a subir productos, ver tus pedidos y platicar conmigo.\n\nY no solo desde el panel: también vas a poder hablarme por WhatsApp. Me mandas la foto de un producto o una nota de voz y yo lo publico, o me preguntas cómo van tus pedidos. Eso lo activas después del registro, desde tu panel.\n\n¿Cómo quieres tu panel?',
  cuenta: (b) => `Todo listo para crear ${b.storeName}. Solo falta tu cuenta para guardarla.`,
  creando: (b) => `Creando ${b.storeName}… no cierres esta ventana.`,
  listo: (b) => `¡${b.storeName} ya existe! Te llevo a tu panel; ahí sigo contigo y ahí mismo activas que me escribas por WhatsApp.`,
};

// Lo que dice el lienzo de la derecha mientras aún no toca ver diseños.
const EMPTY_HINT = 'Te hago unas preguntas rápidas y aquí te muestro tus diseños.';

// La pregunta del nombre cuando Toogi ya reaccionó a la idea (sin otro «¡Me gusta!»).
const NOMBRE_AFTER_TOOGI = 'Te hago unas preguntas rápidas y con eso te preparo tus diseños.\n\nPrimero: ¿cómo se llama tu tienda?';

// Palabra completa (con acentos): «mp» no debe encontrarse dentro de «trampa»
// ni «dos» dentro de «todos». Lo que no se entienda lo contesta Toogi.
const word = (alts: string) => new RegExp(`(?<![\\p{L}\\d])(?:${alts})(?![\\p{L}\\d])`, 'iu');
const RX = {
  logoIa: word('no tengo|ninguno|ia|cr[eé]a(lo|me)( uno)?|dis[eé][ñn]a(lo|me)( uno)?|hazme uno'),
  logoNo: /^\s*(no|nop|nel|a[uú]n no)(?![\p{L}\d])/iu, // «no» al inicio; «lo tengo pero no aquí» no cuenta
  productosNo: /^\s*(no|nop|nel|a[uú]n no|todav[ií]a no)(?![\p{L}\d])|ejemplo|despu[eé]s|luego|m[aá]s tarde/iu,
  productosSi: /^\s*(s[ií]|claro|ya|tengo|ya tengo|s[ií] tengo)(?![\p{L}\d])/iu,
  cobrosAmbos: word('los dos|las dos|ambos|ambas'),
  cobrosWhats: word('whats(app)?|wasap|guasap'),
  cobrosMp: word('tarjeta|mercado ?pago|mp'),
  disenoUno: word('1|primer[oa]?|uno|la primera'),
  disenoDos: word('2|segund[oa]|dos|la segunda'),
  disenoTres: word('3|tercer[oa]?|tres|la tercera'),
  disenoOk: word('me gusta|me quedo( con (este|ese))?|este|listo|perfecto'),
  panelLado: word('a un lado|al lado|fijo|derecha|a mi lado'),
  panelClasico: word('cl[aá]sico|flotante'),
  panelOk: word('listo|as[ií]|va|vale|ok'),
};

const PAYMENT_LABEL: Record<PaymentsChoice, string> = {
  mercadopago: 'Con tarjeta (Mercado Pago)',
  whatsapp: 'Pedidos por WhatsApp',
  ambos: 'Los dos',
};

const StudioPage = () => {
  const saved = useMemo(loadSaved, []);
  // Quien se quedó en el paso «Panel» (ya no existe) sigue en Crear.
  const [step, setStep] = useState<Step>(saved?.step === 'panel' ? 'cuenta' : saved?.step ?? 'idea');
  const [brief, setBrief] = useState<StudioBrief>(saved?.brief ?? EMPTY_BRIEF);
  const [messages, setMessages] = useState<Msg[]>(saved?.messages ?? []);
  const [proposals, setProposals] = useState<DesignProposal[]>(saved?.proposals ?? []);
  const [selected, setSelected] = useState(saved?.selected ?? 0);
  const dashboard: DashboardDesign = DASHBOARD;
  const [view, setView] = useState<CanvasView>('tienda');
  const [device, setDevice] = useState<Device>('escritorio');
  const [input, setInput] = useState('');
  const [progress, setProgress] = useState<Partial<Record<CreateStepId, CreateProgress>>>({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ tenantId: string; url: string } | null>(null);
  const [mobilePreview, setMobilePreview] = useState(false);
  // Paso Productos: lo que Toogi leyó de la lista (para revisarlo) y si ya se ve la cajita para pegarla.
  const [productsDraft, setProductsDraft] = useState<StudioProduct[] | null>(saved?.productsDraft ?? null);
  const [listOpen, setListOpen] = useState(false);
  const isDesktop = useIsDesktop();
  const previewTipShown = useRef(false);
  // Toogi está contestando una duda (función studio-toogi)
  const [asking, setAsking] = useState(false);
  const questionsAsked = useRef(0);
  const tweakSeed = useRef(0);
  // Conteo de ajustes del paso Diseño (analítica, sin datos personales).
  const designLog = useRef<{ tweaks: Record<string, number>; manual: Record<string, number> }>({ tweaks: {}, manual: {} });
  // Direcciones creativas de la IA (studio-directions). Se piden en segundo plano desde
  // el paso Cobros; si no llegan, el Estudio sigue con las propuestas del motor local.
  const [ai, setAi] = useState<{ key: string; status: 'loading' | 'ready' | 'error'; proposals: DesignProposal[] } | null>(
    saved?.ai ? { ...saved.ai, status: 'ready' } : null,
  );
  const aiApplied = useRef<string | null>(saved?.ai?.key ?? null);
  const aiInFlight = useRef<string | null>(null);
  // Logo de la vista previa hecho con letra real (logoMaker), por propuesta.
  const [previewLogo, setPreviewLogo] = useState<{ key: string; logo: MadeLogo } | null>(null);
  const regenerated = useRef<string[]>([]);
  const [regenerating, setRegenerating] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const typingTimers = useRef<number[]>([]);
  const typingUntil = useRef(0);
  const { trackCompleteRegistration } = usePlatformFacebookPixel();

  useEffect(() => () => typingTimers.current.forEach((t) => window.clearTimeout(t)), []);

  // Embudo del Estudio (admin): a qué paso llegó, una vez por navegador y sin datos personales.
  useEffect(() => {
    const funnel: Partial<Record<Step, FunnelEvent>> = {
      idea: 'estudio', nombre: 'nombre', estilo: 'estilo', logo: 'logo', productos: 'productos',
      cobros: 'cobros', diseno: 'diseno', cuenta: 'cuenta', creando: 'creando',
    };
    const event = funnel[step];
    if (event) logFunnel(event);
  }, [step]);

  // Saber desde ya si se muestra «Continuar con Google» en el paso de cuenta.
  useEffect(() => {
    if (canUseGoogleHere()) isGoogleAuthEnabled();
  }, []);

  // Direcciones creativas: se piden al llegar a Cobros (para que estén listas en Diseño)
  // y otra vez si cambian la idea, el nombre, el estilo, el logo o los productos.
  useEffect(() => {
    if (!['cobros', 'diseno', 'panel', 'cuenta'].includes(step)) return;
    if (!brief.idea.trim() || !brief.storeName) return;
    const key = directionsKey(brief);
    if (ai?.key === key || aiInFlight.current === key) return;
    aiInFlight.current = key;
    setAi({ key, status: 'loading', proposals: [] });
    fetchDirections(brief, { count: 3 }).then((res) => {
      if (!res) {
        setAi((prev) => (prev?.key === key ? { ...prev, status: 'error' } : prev));
        return;
      }
      const local = buildProposals(brief);
      const list = res.directions.map((d, i) => directionToProposal(d, res.brief, local[i] ?? local[0]));
      // El ambiente que eligió en la entrevista siempre está entre las 3: si la IA no lo
      // incluyó, la tercera pasa a ser la propuesta local de ese estilo.
      const wanted = brief.style ? STYLE_DIRECTION[brief.style] : null;
      if (wanted && !list.some((p) => p.direction === wanted) && local[0]) {
        list.splice(Math.min(2, list.length), 1, { ...local[0], direction: wanted });
      }
      // Si la IA mandó menos de 3, se completan con las del motor local.
      for (const p of local) if (list.length < 3 && !list.some((q) => q.templateId === p.templateId)) list.push(p);
      setAi((prev) => (prev?.key === key ? { key, status: 'ready', proposals: list } : prev));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, brief]);

  // Cuando llegan, reemplazan a las propuestas locales, salvo que el vendedor ya haya
  // ajustado la que está viendo (no se le cambia lo que eligió).
  useEffect(() => {
    if (ai?.status !== 'ready' || aiApplied.current === ai.key || ai.key !== directionsKey(brief)) return;
    const touched = Object.keys(designLog.current.tweaks).length > 0 || Object.keys(designLog.current.manual).length > 0;
    aiApplied.current = ai.key;
    if (touched) return;
    setProposals(proposalsFor(brief));
    setSelected(0);
    if (step === 'diseno') {
      say('toogi', `Ya tengo 3 direcciones pensadas para ${brief.storeName}: ${ai.proposals.map((p) => p.name).join(', ')}. Arriba las eliges; si ninguna te convence, pídeme «otro diseño».`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ai, step]);

  // Guardar el avance para que un recargar no borre la plática.
  useEffect(() => {
    const data: Saved = { step, brief, messages, proposals, selected, dashboard, productsDraft, ai: ai?.status === 'ready' ? { key: ai.key, proposals: ai.proposals } : null };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // El logo en base64 puede no caber: se guarda sin él.
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, brief: { ...brief, logoDataUrl: null } }));
      } catch { /* sin espacio: no pasa nada */ }
    }
  }, [step, brief, messages, proposals, selected, dashboard, productsDraft, ai]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, step, progress]);

  // Lo del vendedor aparece al instante; lo de Toogi primero "se escribe" (puntitos)
  // un momento proporcional al largo del texto, y en orden si hay varios seguidos.
  const say = (from: Msg['from'], text: string, gate = false) => {
    const id = Date.now() + Math.random();
    if (from === 'user') {
      setMessages((prev) => [...prev, { id, from, text }]);
      return;
    }
    const now = Date.now();
    const start = Math.max(now, typingUntil.current);
    typingUntil.current = start + Math.min(1300, 450 + text.length * 5);
    setMessages((prev) => [...prev, { id, from, text, typing: true, gate }]);
    typingTimers.current.push(
      window.setTimeout(() => {
        setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, typing: false, gate: false } : m)));
      }, typingUntil.current - now),
    );
  };

  // `text`: en vez de la pregunta de siempre (p. ej. cuando Toogi ya reaccionó a la idea).
  const goTo = (next: Step, b: StudioBrief = brief, text?: string) => {
    setStep(next);
    // De regreso al paso Productos, su lista ya revisada sale para corregirla.
    if (next === 'productos') {
      setProductsDraft(b.productsChoice === 'lista' && b.products?.length ? b.products : null);
      setListOpen(false);
    }
    const question = text ?? QUESTIONS[next](b);
    // Celular: el diseño se elige en el celular que sube solo, con colores y letra arriba.
    say('toogi', next === 'diseno' && !isDesktop ? question.replace(DESKTOP_PICKER_HINT, MOBILE_PICKER_HINT) : question, true);
    // La primera vez se avisa cómo volver a abrir el celular si lo cierra.
    if (next === 'diseno' && !isDesktop && !previewTipShown.current) {
      previewTipShown.current = true;
      say('toogi', MOBILE_PREVIEW_TIP, true);
    }
  };

  // La plática va siempre en orden, como cualquier chat. Si el vendedor escribe
  // algo que no responde el paso (una duda, «más oscuro», «la 2»…), la tarjeta
  // de opciones se queda donde estaba, como resumen sin botones, y lo nuevo sale
  // debajo; la tarjeta completa vuelve a salir al final, después de la respuesta
  // de Toogi (que cierra regresando al paso). Si lo que escribe sí responde el
  // paso, no hace falta: su respuesta toma el lugar de la tarjeta, como siempre.
  const freeze = () => {
    if (messages.some((m) => m.typing && m.gate)) return; // la tarjeta aún no se veía
    const summary = optionsSummary();
    if (!summary) return;
    setMessages((prev) =>
      prev[prev.length - 1]?.from === 'options'
        ? prev
        : [...prev, { id: Date.now() + Math.random(), from: 'options', text: summary.title, options: summary.items }],
    );
  };

  // La propuesta elegida. A la derecha solo se ve desde el paso de diseño (o si ya llegó a él y
  // regresó a cambiar algo): antes la plática sigue sin plantilla. El color que toque sí pinta la pared del chat.
  const current: DesignProposal | null = proposals[selected] ?? null;
  const revealed = ORDER.indexOf(step) >= ORDER.indexOf('diseno') || brief.payments != null;
  // Si pegó su lista, la vista previa ya muestra sus productos (los que tienen precio).
  const ownProducts = current && brief.productsChoice === 'lista' && brief.products?.length ? previewProducts(brief.products, current.categories) : [];
  const shown = current && ownProducts.length ? { ...current, products: ownProducts } : current;
  // Sin logo subido, la vista previa ya muestra el logo que tendrá la tienda (letra real).
  const logoSpec = revealed && current ? logoSpecFor(current, brief.storeName, brief.logoChoice) : null;
  const specKey = logoKey(logoSpec);
  const madeLogo = previewLogo && previewLogo.key === specKey ? previewLogo.logo : null;
  const payload = revealed && shown
    ? {
        proposal: shown,
        storeName: brief.storeName || 'Tu tienda',
        logoDataUrl: brief.logoDataUrl ?? madeLogo?.dataUrl ?? null,
        logoSize: !brief.logoDataUrl && madeLogo ? logoSizes(madeLogo.width, madeLogo.height) : null,
      }
    : null;
  useEffect(() => {
    if (!logoSpec || brief.logoDataUrl) return;
    let alive = true;
    makeLogo(logoSpec)
      .then((logo) => { if (alive) setPreviewLogo({ key: specKey, logo }); })
      .catch((e) => console.warn('[Estudio] logo de la vista previa:', e));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specKey, brief.logoDataUrl]);
  const brandColor = revealed ? current?.colors.primary ?? TOOGI_BLUE : brief.palette?.primary ?? TOOGI_BLUE;
  const host = brief.subdomain ? `${brief.subdomain}.toogo.store` : 'tutienda.toogo.store';

  // Las 3 propuestas para este brief: las de la IA si ya llegaron para estos mismos
  // datos (la barra de anuncio se toma del motor local, que sabe la forma de cobro).
  const proposalsFor = (b: StudioBrief): DesignProposal[] => {
    const local = buildProposals(b);
    if (ai?.status === 'ready' && ai.key === directionsKey(b) && ai.proposals.length) {
      return ai.proposals.map((p) => ({ ...p, announcementText: local[0]?.announcementText ?? p.announcementText }));
    }
    return local;
  };

  const refreshProposals = (b: StudioBrief, keepSelected = false) => {
    setProposals(proposalsFor(b));
    if (!keepSelected) setSelected(0);
  };

  // ── Respuestas ────────────────────────────────────────────────────────────
  const answerIdea = (idea: string, echo = true) => {
    const b = { ...brief, idea };
    setBrief(b);
    if (echo) say('user', idea);
    goTo('nombre', b);
  };

  const answerName = (storeName: string, subdomain: string) => {
    const b = { ...brief, storeName, subdomain };
    setBrief(b);
    say('user', storeName);
    if (b.style) refreshProposals(b, true);
    goTo('estilo', b);
  };

  const answerStyle = (style: StyleId, echo = true) => {
    const b = { ...brief, style };
    setBrief(b);
    refreshProposals(b);
    if (echo) say('user', styleById(style).label);
    setView('tienda');
    goTo('logo', b);
  };

  const answerLogoFile = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      say('toogi', 'Ese archivo pesa más de 2 MB. ¿Tienes una versión más ligera?');
      return;
    }
    const toDataUrl = (blob: Blob): Promise<string> => new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.readAsDataURL(blob);
    });
    const dataUrl = await toDataUrl(file);
    // Los colores salen del logo tal como lo subió (con su fondo); en la vista
    // previa y en la tienda va ya en PNG sin fondo, sin cambiarle el diseño.
    const colors = await extractLogoColors(dataUrl).catch(() => []);
    const clean = await cleanLogoBlob(file);
    const logoDataUrl = clean === file ? dataUrl : await toDataUrl(clean);
    const b: StudioBrief = { ...brief, logoChoice: 'subido', logoDataUrl, logoColors: colors };
    setBrief(b);
    refreshProposals(b);
    say('user', 'Subí mi logo');
    goTo('productos', b);
  };

  const answerLogo = (choice: 'ia' | 'solo-nombre', echo = true) => {
    const b: StudioBrief = { ...brief, logoChoice: choice, logoDataUrl: null, logoColors: [] };
    setBrief(b);
    refreshProposals(b);
    if (echo) say('user', choice === 'ia' ? 'Créalo con IA' : 'Por ahora, solo el nombre');
    goTo('productos', b);
  };

  // ── Productos ─────────────────────────────────────────────────────────────
  // Pegó su lista: Toogi la lee (con IA; si no contesta, con reglas) y la deja
  // abajo para revisarla. En Gratis caben 20 productos.
  const submitList = async (text: string) => {
    if (asking) return;
    setBrief((b) => ({ ...b, productsText: text }));
    const lines = text.split(/\n/).filter((l) => l.trim());
    say('user', lines.length > 6 ? `${lines.slice(0, 5).join('\n')}\n… y ${lines.length - 5} renglones más` : text);
    const id = Date.now() + Math.random();
    setMessages((prev) => [...prev, { id, from: 'toogi', text: '', typing: true, gate: true }]);
    setAsking(true);
    const all = await readProductList(text, brief.idea);
    setAsking(false);
    const list = all.slice(0, MAX_PRODUCTS_FREE);
    const missing = list.filter((p) => p.price == null).length;
    let reply = !list.length
      ? 'No encontré productos en lo que me pasaste. Pégame la lista con nombre y precio, uno por renglón, o elige que te ponga unos de ejemplo.'
      : `${list.length === 1 ? 'Anoté 1 producto' : `Anoté ${list.length} productos`}. Revísalos aquí abajo: puedes corregir nombres y precios, o quitar alguno.`;
    if (missing) reply += ` ${missing === 1 ? 'A uno no le vi precio: pónselo ahí.' : `A ${missing} no les vi precio: pónselos ahí.`}`;
    if (all.length > MAX_PRODUCTS_FREE) {
      reply += `\n\nEn el plan Gratis caben ${MAX_PRODUCTS_FREE} productos, así que anoté los primeros ${MAX_PRODUCTS_FREE}. Con cualquier plan subes todos.`;
    }
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, text: reply, typing: false } : m)));
    typingUntil.current = Math.max(typingUntil.current, Date.now());
    setProductsDraft(list.length ? list : null);
    setListOpen(!list.length);
  };

  const confirmProducts = (products: StudioProduct[]) => {
    const b: StudioBrief = { ...brief, productsChoice: 'lista', products };
    setBrief(b);
    setProductsDraft(null);
    say('user', 'Así están bien');
    goTo('cobros', b);
  };

  // `lead`: Toogi aún no ha dicho que pone ejemplos (si ya lo dijo en su respuesta, no se repite).
  const answerExamples = (echo = true, lead = true) => {
    // Lo que había pegado se queda guardado por si regresa a este paso.
    const b: StudioBrief = { ...brief, productsChoice: 'ejemplos', products: [] };
    setBrief(b);
    setProductsDraft(null);
    setListOpen(false);
    if (echo) say('user', 'Pon unos de ejemplo');
    goTo('cobros', b, lead ? undefined : '¿Cómo quieres cobrar?');
  };

  const answerPayments = (payments: PaymentsChoice, echo = true) => {
    const b = { ...brief, payments };
    setBrief(b);
    refreshProposals(b);
    if (echo) say('user', PAYMENT_LABEL[payments]);
    goTo('diseno', b);
  };

  const TWEAK_LABEL: Record<Tweak, string> = {
    'mas-claro': 'Más claro', 'mas-oscuro': 'Más oscuro', 'otro-color': 'Otro color',
    'otra-plantilla': 'Otro diseño', 'otra-letra': 'Otra letra',
  };

  // `said` = el texto que escribió el vendedor (si vino del chat); si vino de un botón se usa su etiqueta.
  // `quiet`: vino de una duda que Toogi ya contestó; solo se avisa si cambió el diseño.
  const tweak = (t: Tweak, said?: string, quiet = false) => {
    if (!current) return;
    // «Otro diseño» con la IA: una dirección creativa nueva, no solo otra plantilla.
    if (t === 'otra-plantilla' && current.source === 'ia' && regenerated.current.length < MAX_REGENERATIONS && !regenerating) {
      anotherDirection(current, said, quiet);
      return;
    }
    tweakSeed.current += 1;
    bump(designLog.current.tweaks, t);
    const next = applyTweak(current, t, tweakSeed.current);
    setProposals((prev) => prev.map((p, i) => (i === selected ? next : p)));
    setView('tienda');
    const changedTpl = next.templateId !== current.templateId;
    if (quiet) {
      if (changedTpl) say('toogi', `Ahora con el diseño ${templateLabel(next.templateId)}.`);
      return;
    }
    say('user', said ?? TWEAK_LABEL[t]);
    say(
      'toogi',
      t === 'mas-oscuro' && changedTpl
        ? `Listo. Para fondo oscuro usé el diseño ${templateLabel('cyber')}: es el que mejor se ve así.`
        : t === 'mas-claro' && changedTpl
          ? `Listo. Lo pasé a fondo claro con el diseño ${templateLabel(next.templateId)}.`
          : t === 'otra-plantilla'
            ? `Ahora con el diseño ${templateLabel(next.templateId)}.`
            : 'Hecho. ¿Así?',
    );
  };

  const anotherDirection = (from: DesignProposal, said?: string, quiet = false) => {
    bump(designLog.current.tweaks, 'otra-plantilla');
    if (!quiet) say('user', said ?? TWEAK_LABEL['otra-plantilla']);
    say('toogi', 'Te armo otra dirección, distinta a las que viste…');
    setRegenerating(true);
    const idx = selected;
    const exclude = Array.from(new Set([...bases, ...proposals].map((p) => p.direction).concat(regenerated.current).filter(Boolean) as string[]));
    fetchDirections(brief, { count: 1, exclude, excludeTemplates: [from.templateId], avoidColors: proposals.map((p) => p.colors.primary) }).then((res) => {
      setRegenerating(false);
      if (!res) {
        tweakSeed.current += 1;
        const next = applyTweak(from, 'otra-plantilla', tweakSeed.current);
        setProposals((prev) => prev.map((p, i) => (i === idx ? next : p)));
        say('toogi', `No pude armar otra dirección ahora; te puse el diseño ${templateLabel(next.templateId)}.`);
        return;
      }
      const base = buildProposals(brief)[0] ?? from;
      const next = directionToProposal(res.directions[0], res.brief, { ...base, announcementText: from.announcementText });
      if (next.direction) regenerated.current.push(next.direction);
      setProposals((prev) => prev.map((p, i) => (i === idx ? next : p)));
      setView('tienda');
      say('toogi', `Otra dirección: ${next.name}.${next.rationale ? ` ${next.rationale}` : ''}`);
    });
  };

  // Cambios desde la tarjeta de diseño (flechas, paletas, letra): se aplican a la propuesta elegida.
  const patchCurrent = (fn: (p: DesignProposal) => DesignProposal, kind?: string) => {
    if (kind) bump(designLog.current.manual, kind);
    setProposals((prev) => prev.map((p, i) => (i === selected ? fn(p) : p)));
    setView('tienda');
  };

  // Lo que cambian la tarjeta de diseño (escritorio) y el celular (MobileDesignPicker).
  const designHandlers = {
    onTemplate: (id: string) => patchCurrent((p) => withTemplate(p, id), 'template'),
    onPalette: (pal: Palette) => patchCurrent((p) => withPalette(p, pal), 'palette'),
    onCustomColor: (hex: string) => patchCurrent((p) => withPalette(p, paletteFromColor(hex, isDark(p))), 'custom_color'),
    onFont: (token: string) => patchCurrent((p) => withFont(p, token), 'font'),
  };

  // Los 3 sugeridos originales: tocar uno lo deja como se propuso (deshace la personalización).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const bases = useMemo(() => (brief.style || ai?.status === 'ready' ? proposalsFor(brief) : []), [brief, ai]);
  const pickSuggested = (i: number) => {
    setProposals((prev) => prev.map((p, j) => (j === i && bases[i] ? bases[i] : p)));
    setSelected(i);
    setView('tienda');
  };

  // Lo que queda escrito de la tarjeta del paso cuando la plática sigue debajo.
  const optionsSummary = (): { title: string; items: string[] } | null => {
    switch (step) {
      case 'nombre': return { title: 'Nombre de tu tienda', items: [] };
      case 'estilo': return { title: 'Estilo', items: STYLES.map((s) => s.label) };
      case 'logo': return { title: 'Logo', items: ['Sí, lo subo', 'No, créalo con IA', 'Por ahora, solo el nombre'] };
      case 'productos':
        return productsDraft
          ? { title: productsDraft.length === 1 ? 'Tu producto' : `Tus ${productsDraft.length} productos`, items: [] }
          : listOpen
            ? { title: 'Tu lista de productos', items: [] }
            : { title: 'Productos', items: ['Sí, te pego la lista', 'Pon unos de ejemplo'] };
      case 'cobros': return { title: 'Cobros', items: Object.values(PAYMENT_LABEL) };
      case 'diseno': return current ? { title: 'Diseños', items: bases.map((b) => b.name) } : null;
      default: return null;
    }
  };

  const confirmDesign = () => {
    if (!current) return;
    say('user', `Me quedo con «${current.name}»`);
    goTo('cuenta');
  };

  const stashLogo = () => {
    if (!brief.logoDataUrl) return;
    try {
      sessionStorage.setItem(LOGO_STASH_KEY, brief.logoDataUrl);
    } catch { /* sin espacio: el logo se vuelve a subir desde el panel */ }
  };

  const create = async () => {
    if (!current) return;
    setCreateError(null);
    setProgress({});
    goTo('creando');
    try {
      const designMeta: StudioDesignMeta = {
        business_kind: detectBusiness(brief.idea).id,
        style: brief.style ?? null,
        suggested: bases.map((b) => b.templateId),
        chosen_index: selected,
        final_template: current.templateId,
        final_palette: paletteIdFor(current) ?? 'custom',
        final_font: current.heroTitleFont ?? null,
        tweaks: designLog.current.tweaks,
        manual: designLog.current.manual,
        engine: bases.some((b) => b.source === 'ia') || current.source === 'ia' ? 'ia' : 'local',
        directions: [...bases.map((b) => b.direction ?? 'local'), ...regenerated.current],
        final_direction: current.direction ?? null,
        regenerations: regenerated.current.length,
      };
      const res = await createStoreFromStudio(brief, current, dashboard, (p) =>
        setProgress((prev) => ({ ...prev, [p.step]: p })),
      designMeta);
      // Correo de bienvenida: no se espera ni detiene nada si falla. La petición
      // sale ya, antes de que la página se vaya al panel.
      supabase.functions
        .invoke('send-welcome-email', { body: { tenantId: res.tenantId } })
        .catch(() => { /* sin correo: la tienda ya está creada */ });
      const { data: who } = await supabase.auth.getUser();
      trackCompleteRegistration(who.user?.email ?? '', brief.subdomain);
      logFunnel('tienda_creada', res.tenantId);
      setStep('listo');
      say('toogi', QUESTIONS.listo(brief));
      const url = await dashboardHandshakeUrl(res.host, res.ownProducts);
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(LOGO_STASH_KEY);
      try {
        const { data } = await supabase.rpc('get_active_plan_promo');
        if ((data as any)?.active) {
          setPromo({ tenantId: res.tenantId, url });
          return;
        }
      } catch { /* sin promo: seguimos */ }
      setTimeout(() => { window.location.href = url; }, 2500);
    } catch (e: any) {
      const msg = e?.message || 'Algo salió mal al crear tu tienda.';
      setCreateError(msg);
      say('toogi', `No pude terminar: ${msg}`);
      setStep(msg.includes('ocupada') ? 'nombre' : 'cuenta');
    }
  };

  // ── Dudas: Toogi contesta y regresa al paso (función studio-toogi) ────────
  const doneSteps = (at: Step) => STEPPER.filter((st) => ORDER.indexOf(st.id) < ORDER.indexOf(at)).map((st) => st.id);

  // Lo que Toogi propone solo se aplica si tiene sentido en el paso donde se preguntó.
  const applyToogiAction = ({ action, value }: ToogiAnswer, step: Step) => {
    if (action === 'idea' && step === 'idea' && value.trim()) {
      // La idea es el primer paso: se arranca de cero con ella (como desde la portada).
      // Toogi ya reaccionó al negocio en su respuesta: aquí solo sigue la entrevista.
      const b = { ...EMPTY_BRIEF, idea: value.trim() };
      setBrief(b);
      return goTo('nombre', b, NOMBRE_AFTER_TOOGI);
    }
    if (action === 'goto') {
      const target = STEPPER.find((st) => st.id === value)?.id;
      if (target && ORDER.indexOf(target) < ORDER.indexOf(step)) {
        if (target === 'diseno') setView('tienda');
        return goTo(target);
      }
      return;
    }
    if (action === 'estilo' && step === 'estilo') {
      const st = STYLES.find((x) => x.id === value);
      if (st) answerStyle(st.id, false);
      return;
    }
    if (action === 'cobros' && step === 'cobros' && (value === 'mercadopago' || value === 'whatsapp' || value === 'ambos')) {
      return answerPayments(value, false);
    }
    if (action === 'logo' && step === 'logo' && (value === 'ia' || value === 'solo-nombre')) return answerLogo(value, false);
    if (action === 'productos' && step === 'productos') {
      if (value === 'ejemplos') return answerExamples(false, false);
      if (value === 'lista') { setProductsDraft(null); setListOpen(true); }
      return;
    }
    if (action === 'tweak' && step === 'diseno' && value in TWEAK_LABEL) return tweak(value as Tweak, undefined, true);
  };

  // `fresh`: viene de la portada, recién reiniciado (el estado de esta vuelta aún trae lo guardado).
  const askToogi = async (text: string, fresh = false) => {
    const at: Step = fresh ? 'idea' : step;
    const atBrief = fresh ? EMPTY_BRIEF : brief;
    if (!fresh) freeze();
    say('user', text);
    if (questionsAsked.current >= MAX_QUESTIONS_PER_SESSION) {
      say('toogi', 'Ya platicamos un buen rato. Terminemos tu tienda con las opciones de abajo y en tu panel te sigo ayudando con calma.');
      return;
    }
    questionsAsked.current += 1;
    // Burbuja de Toogi "escribiendo" hasta que llega la respuesta (detrás de lo que ya iba escribiendo).
    // `gate`: la tarjeta del paso vuelve a salir hasta que llegue la respuesta, debajo de ella.
    const id = Date.now() + Math.random();
    const history = fresh
      ? []
      : messages
        .filter((m): m is Msg & { from: 'toogi' | 'user' } => m.from !== 'options' && !!m.text && !m.typing)
        .map((m) => ({ from: m.from, text: m.text }));
    setMessages((prev) => [...prev, { id, from: 'toogi', text: '', typing: true, gate: true }]);
    setAsking(true);
    let answer: ToogiAnswer;
    try {
      answer = await askStudioToogi({ message: text, step: at, done: doneSteps(at), brief: atBrief, history });
    } catch {
      setAsking(false);
      // Si solo era revisar una idea (no una duda) y Toogi no contestó, se sigue con
      // ella tal cual, como antes: nadie se queda atorado en el primer paso.
      if (at === 'idea' && !isQuestion(text)) {
        setMessages((prev) => prev.filter((m) => m.id !== id));
        const b = { ...EMPTY_BRIEF, idea: text };
        setBrief(b);
        goTo('nombre', b);
        return;
      }
      answer = {
        reply: at === 'idea'
          ? 'Ahorita no pude revisar eso. Cuéntame qué vendes y empezamos a armar tu tienda.'
          : 'Ahorita no pude revisar eso. Sigue con las opciones de abajo y en tu panel te ayudo con calma.',
        action: 'none',
        value: '',
      };
    }
    setAsking(false);
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, text: answer.reply, typing: false } : m)));
    typingUntil.current = Math.max(typingUntil.current, Date.now());
    applyToogiAction(answer, at);
  };

  // ¿La idea necesita que Toogi la entienda primero? Si no trae ninguna palabra
  // conocida («voy a vender yayos»), Toogi la revisa: si no sabe qué es, pregunta
  // («Disculpa, ¿qué son los yayos?») en vez de seguir como si supiera; si la
  // persona no quiere explicar, sigue con lo que dijo. Ya en plática (después de
  // una duda o de esa pregunta), lo que escriba en este paso también lo ve Toogi.
  const ideaNeedsToogi = (text: string) => isQuestion(text) || messages.length > 0 || detectBusiness(text).id === 'general';

  // Texto libre: una duda la contesta Toogi; si no, cada paso entiende lo suyo
  // y lo que no entienda también se lo pasa a Toogi (ya no hay "elige una opción").
  const onFreeText = (text: string) => {
    const t = text.toLowerCase();
    // Paso Productos: si pegó la lista en el chat en vez de en la cajita, se lee igual.
    // Ya revisando su lista, un solo renglón («la gorra cuesta 200») no es otra lista.
    if (step === 'productos' && !/[?¿]/.test(text)) {
      const multiLine = text.split('\n').filter((l) => l.trim()).length >= 2;
      if (multiLine || (!productsDraft && looksLikeList(text) && !isQuestion(text))) return submitList(text);
    }
    if (isQuestion(text)) return askToogi(text);
    if (step === 'idea') return ideaNeedsToogi(text) ? askToogi(text) : answerIdea(text);
    if (step === 'nombre') {
      freeze();
      say('user', text);
      say('toogi', 'Escríbelo en la cajita de abajo y revisa que la dirección esté libre.');
      return;
    }
    if (step === 'estilo') {
      const match = STYLES.find((s) => t.includes(s.label.toLowerCase().slice(0, 5)))
        ?? (/(lujo|fino|elegan)/.test(t) ? STYLES[1] : /(color|alegre|divert)/.test(t) ? STYLES[2]
          : /(oscur|negro|neon|neón|atrev)/.test(t) ? STYLES[4] : /(revista|editor)/.test(t) ? STYLES[5] : null);
      if (match) return answerStyle(match.id);
    }
    if (step === 'logo') {
      if (RX.logoNo.test(t) || RX.logoIa.test(t)) return answerLogo('ia');
    }
    if (step === 'productos') {
      if (!productsDraft && RX.productosNo.test(t)) { say('user', text); return answerExamples(false); }
      if (!productsDraft && RX.productosSi.test(t)) {
        freeze();
        say('user', text);
        setListOpen(true);
        say('toogi', 'Va, pégala aquí abajo, como la tengas.');
        return;
      }
    }
    if (step === 'cobros') {
      if (RX.cobrosAmbos.test(t) || (RX.cobrosWhats.test(t) && RX.cobrosMp.test(t))) return answerPayments('ambos');
      if (RX.cobrosWhats.test(t)) return answerPayments('whatsapp');
      if (RX.cobrosMp.test(t)) return answerPayments('mercadopago');
    }
    if (step === 'diseno') {
      // Un color dicho con palabras («azul marino», «terracota») se pone como si lo tocara
      // en la tarjeta; «más oscuro», «fondo negro» y similares siguen siendo ajustes.
      const hit = /(m[aá]s|menos) (claro|oscuro)|fondo|negro|blanco/.test(t) ? null : colorFromText(t);
      if (hit && current) {
        freeze();
        say('user', text);
        patchCurrent((p) => withPalette(p, hit.palette), 'color_chat');
        say('toogi', `Listo, en ${hit.name.toLowerCase()}. ¿Así?`);
        return;
      }
      const tw: Tweak | null = /oscur|negro/.test(t) ? 'mas-oscuro' : /clar|blanco/.test(t) ? 'mas-claro'
        : /plantilla|otro dise[nñ]o|layout|acomodo/.test(t) ? 'otra-plantilla' : /letra|fuente|tipogra/.test(t) ? 'otra-letra'
        : /color/.test(t) ? 'otro-color' : null;
      if (tw) { freeze(); return tweak(tw, text); }
      const n = RX.disenoUno.test(t) ? 0 : RX.disenoDos.test(t) ? 1 : RX.disenoTres.test(t) ? 2 : -1;
      if (n >= 0) { freeze(); say('user', text); setSelected(n); setView('tienda'); return; }
      if (RX.disenoOk.test(t)) { say('user', text); return confirmDesign(); }
    }
    return askToogi(text);
  };

  // La caja grande del inicio: una idea arranca la entrevista; una duda la contesta Toogi.
  const startFromText = (text: string) => (ideaNeedsToogi(text) ? askToogi(text) : answerIdea(text));

  const send = () => {
    const text = input.trim();
    if (!text || asking) return;
    setInput('');
    onFreeText(text);
  };

  const restart = () => {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(LOGO_STASH_KEY);
    typingTimers.current.forEach((t) => window.clearTimeout(t));
    typingTimers.current = [];
    typingUntil.current = 0;
    setStep('idea');
    setBrief(EMPTY_BRIEF);
    setMessages([]);
    setProposals([]);
    setSelected(0);
    setView('tienda');
    setProductsDraft(null);
    setListOpen(false);
  };

  // La portada (toogo.store) trae la idea ya escrita en el estado de la
  // navegación: se empieza de cero con ella y se limpia para que recargar
  // no la vuelva a disparar.
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const idea = (location.state as { idea?: string } | null)?.idea?.trim();
    if (!idea) return;
    navigate('/crear', { replace: true, state: null });
    restart();
    // Recién reiniciado: se revisa solo por la idea, no por la plática guardada.
    if (isQuestion(idea) || detectBusiness(idea).id === 'general') {
      askToogi(idea, true);
      return;
    }
    const b = { ...EMPTY_BRIEF, idea };
    setBrief(b);
    say('user', idea);
    goTo('nombre', b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stepIndex = ORDER.indexOf(step);
  const busy = step === 'creando' || step === 'listo';
  // Posición dentro del stepper (creando/listo cuentan como el último paso).
  const stepperIdx = STEPPER.findIndex((s) => s.id === step);
  const stepperPos = stepperIdx === -1 ? STEPPER.length - 1 : stepperIdx;
  // Si hay varios mensajes de Toogi "escribiéndose", solo se ve el primero; los demás esperan su turno.
  const visibleMessages = messages.filter((m, i) => !(m.typing && messages.slice(0, i).some((x) => x.typing)));
  // La tarjeta del paso espera a que Toogi termine de hacer la pregunta.
  const gated = messages.some((m) => m.typing && m.gate);

  // Celular: al llegar a Diseño sube solo el celular para elegir ahí el diseño,
  // en cuanto Toogi termina de hablar. Si lo cierra, no vuelve a subir solo.
  const pickerOpened = useRef(false);
  useEffect(() => {
    if (step !== 'diseno') { pickerOpened.current = false; return; }
    if (isDesktop || !payload || !current || gated || pickerOpened.current) return;
    const t = window.setTimeout(() => { pickerOpened.current = true; setMobilePreview(true); }, 500);
    return () => window.clearTimeout(t);
  }, [step, isDesktop, payload, current, gated]);

  // ── Pantalla inicial (como Lovable: una sola caja grande) ─────────────────
  if (step === 'idea' && messages.length === 0) {
    return (
      <div className="tg-app relative flex min-h-[100dvh] flex-col overflow-hidden bg-background" style={CHAT_FONT}>
        <Helmet><title>Crea tu tienda con Toogi · Toogo</title></Helmet>
        <ToogoFont />
        <StudioHeader transparent />
        <StudioStart onIdea={startFromText} />
      </div>
    );
  }

  // ── Widget del paso actual ────────────────────────────────────────────────
  const designLogoNote = logoSpec?.mark === 'symbol' ? 'El símbolo de tu logo lo dibujo al crear tu tienda; aquí ves tu nombre con la letra que llevará.' : null;
  const widget = (() => {
    switch (step) {
      case 'nombre':
        return <NameWidget idea={brief.idea} initial={brief.storeName} onDone={answerName} />;
      case 'estilo':
        return <StyleWidget suggested={suggestStyle(brief.idea)} current={brief.style} onPick={answerStyle} />;
      case 'logo':
        return <LogoWidget onPick={(c) => (c === 'subido' ? null : answerLogo(c))} onFile={answerLogoFile} />;
      case 'productos':
        return (
          <ProductsWidget
            draft={productsDraft}
            initialText={brief.productsText ?? ''}
            openList={listOpen}
            onOpenList={() => setListOpen(true)}
            onList={submitList}
            onExamples={() => answerExamples()}
            onConfirm={confirmProducts}
            onEditList={() => { setProductsDraft(null); setListOpen(true); }}
          />
        );
      case 'cobros':
        return <PaymentsWidget onPick={answerPayments} />;
      case 'diseno':
        if (!current) return null;
        // Celular: el diseño se elige en el celular (sube solo); aquí queda el elegido.
        if (!isDesktop)
          return (
            <MobileDesignCard
              current={current}
              rationale={current.source === 'ia' && current.rationale ? `${current.directionLabel}. ${current.rationale}` : null}
              logoNote={designLogoNote}
              aiLoading={ai?.status === 'loading'}
              onConfirm={confirmDesign}
            />
          );
        return (
          <DesignsWidget
            bases={bases}
            selected={selected}
            current={current}
            onSelect={pickSuggested}
            {...designHandlers}
            onConfirm={confirmDesign}
            aiLoading={ai?.status === 'loading'}
            logoNote={designLogoNote}
          />
        );
      case 'cuenta':
        return (
          <>
            {createError && <p className="mb-2 text-xs text-red-600">{createError}</p>}
            <AccountWidget onReady={create} onBeforeGoogle={stashLogo} />
          </>
        );
      case 'creando':
      case 'listo':
        return <CreatingWidget progress={progress} ownProducts={brief.productsChoice === 'lista' && !!brief.products?.length} />;
      default:
        return null;
    }
  })();

  const placeholder: Partial<Record<Step, string>> = {
    idea: 'Cuéntame qué vendes…',
    estilo: 'O escríbelo: «algo elegante»…',
    productos: 'O pégame aquí tu lista…',
    diseno: 'Pídeme cambios: «más oscuro»…',
    panel: 'O dime: «con Toogi a mi lado»',
  };

  return (
    <div className="tg-app flex h-[100dvh] flex-col bg-background" style={CHAT_FONT}>
      <Helmet><title>{brief.storeName ? `${brief.storeName} · Estudio Toogo` : 'Estudio Toogo'}</title></Helmet>
      <ToogoFont />
      <StudioHeader>
        <nav className="hidden items-center gap-1 lg:flex">
          {STEPPER.map((s, i) => {
            const idx = ORDER.indexOf(s.id);
            const done = idx < stepIndex;
            const active = s.id === step;
            return (
              <button
                key={s.id}
                disabled={!done || busy}
                onClick={() => goTo(s.id)}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition ${
                  active ? 'bg-primary text-white' : done ? 'text-primary hover:bg-primary/5' : 'text-gray-400'
                }`}
                title={done ? `Cambiar ${s.label.toLowerCase()}` : undefined}
              >
                <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${active ? 'bg-white/25' : done ? 'bg-primary/10' : 'bg-gray-100'}`}>
                  {done ? '✓' : i + 1}
                </span>
                {s.label}
              </button>
            );
          })}
        </nav>
        {!busy && (
          <button onClick={restart} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800" title="Empezar de nuevo">
            <RotateCcw className="h-3.5 w-3.5" /> <span className="hidden sm:inline lg:hidden xl:inline">Empezar de nuevo</span>
          </button>
        )}
      </StudioHeader>

      <div className="flex min-h-0 flex-1">
        {/* Chat: la pared toma el color de la marca conforme se elige el diseño */}
        <section className="relative flex w-full min-w-0 flex-col lg:w-[440px] lg:shrink-0 lg:border-r lg:border-black/5" style={wallStyle(brandColor)}>
          <Bokeh />

          {/* Celular: avance del paso (en escritorio está en el header) */}
          <div className={`relative px-4 pt-3 lg:hidden ${step === 'idea' ? 'hidden' : ''}`}>
            <div className="flex items-center justify-between text-[11px] font-medium text-gray-700">
              <span>Paso {stepperPos + 1} de {STEPPER.length}</span>
              <span>{STEPPER[stepperPos].label}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/60">
              <div className="h-full rounded-full bg-gray-900 transition-all duration-500" style={{ width: `${((stepperPos + 1) / STEPPER.length) * 100}%` }} />
            </div>
          </div>

          {/* Celular: en cuanto sale la tienda, un botón para verla (sin partir la pantalla) */}
          {!isDesktop && payload && !busy && (
            <MobilePreviewButton onOpen={() => setMobilePreview(true)} label={step === 'diseno' ? 'Elige tu diseño' : undefined} />
          )}

          <div className="relative flex-1 space-y-3 overflow-y-auto px-4 py-5">
            {visibleMessages.map((m, i) =>
              m.from === 'options' ? (
                <PastOptions key={m.id} title={m.text} items={m.options ?? []} />
              ) : m.from === 'toogi' ? (
                <ToogiBubble key={m.id} first={i === 0 || visibleMessages[i - 1].from !== 'toogi'} typing={m.typing}>
                  {m.text}
                </ToogiBubble>
              ) : (
                <UserBubble key={m.id}>{m.text}</UserBubble>
              ),
            )}
            {widget && !gated && <WidgetCard>{widget}</WidgetCard>}
            <div ref={endRef} />
          </div>

          {!busy && step !== 'cuenta' && (
            <div className="relative px-3 pb-3 pt-1">
              <Composer
                value={input}
                onChange={setInput}
                onSend={send}
                canSend={!asking && !!input.trim()}
                brand={brandColor}
                placeholder={placeholder[step] ?? 'Escríbele a Toogi…'}
              />
            </div>
          )}
        </section>

        {/* Vista previa (escritorio). En el celular no se monta: ahí va el botón «Mira cómo va tu tienda». */}
        {isDesktop && (
        <section className="min-w-0 flex-1">
          <PreviewCanvas
            payload={payload}
            emptyHint={EMPTY_HINT}
            host={host}
            view={view}
            onViewChange={setView}
            device={device}
            onDeviceChange={setDevice}
            dashboard={stepIndex >= ORDER.indexOf('cuenta') ? { layout: dashboard.layout, accent: TOOGO_BLUE } : null}
          />
        </section>
        )}
      </div>

      {/* Celular: la vista previa sube desde abajo; en Diseño, ahí mismo se elige el diseño */}
      {mobilePreview && !isDesktop && payload && (
        step === 'diseno' && current ? (
          <MobilePreviewSheet onClose={() => setMobilePreview(false)} label="Elige tu diseño">
            <MobileDesignPicker
              payload={payload}
              bases={bases}
              selected={selected}
              current={current}
              onSelect={pickSuggested}
              {...designHandlers}
              onConfirm={() => { setMobilePreview(false); confirmDesign(); }}
              aiLoading={ai?.status === 'loading'}
            />
          </MobilePreviewSheet>
        ) : (
          <MobilePreviewSheet onClose={() => setMobilePreview(false)}>
            <div className="h-full px-4 pb-4 pt-5"><PhoneFrame payload={payload} /></div>
          </MobilePreviewSheet>
        )
      )}

      <PlanPromoModal open={!!promo} tenantId={promo?.tenantId ?? null} onDone={() => { if (promo) window.location.href = promo.url; }} />
    </div>
  );
};

// Tarjeta de un paso que quedó arriba en la plática: se ve apagada y sin botones;
// la que se usa es la de hasta abajo.
const PastOptions = ({ title, items }: { title: string; items: string[] }) => (
  <div aria-hidden className="ml-10 select-none rounded-[22px] bg-white/55 px-3.5 py-3 lg:ml-[50px]">
    <p className="text-xs font-medium text-gray-400">{title}</p>
    {items.length > 0 && (
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((label) => (
          <span key={label} className="rounded-full border border-gray-200/80 px-2.5 py-1 text-xs text-gray-400">
            {label}
          </span>
        ))}
      </div>
    )}
  </div>
);

const StudioHeader = ({ children, transparent = false }: { children?: React.ReactNode; transparent?: boolean }) => (
  <header className={`relative flex h-14 shrink-0 items-center justify-between gap-4 px-4 ${transparent ? '' : 'border-b border-black/5 bg-white/85 backdrop-blur'}`}>
    <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="Toogo">
      <span className="flex items-center gap-1">
        <img src="/assets/toogo-mascot.png" alt="" className="h-8 w-8 object-contain" />
        <img src="/assets/l2/toogo-wordmark.webp" alt="Toogo" className="h-[18px] w-auto" />
      </span>
      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">Estudio</span>
    </Link>
    {children}
    <Link to="/auth" className={`text-xs text-gray-500 hover:text-gray-800 ${children ? 'hidden sm:inline lg:hidden xl:inline' : ''}`}>¿Ya tienes tienda? Entra</Link>
  </header>
);

export default StudioPage;
