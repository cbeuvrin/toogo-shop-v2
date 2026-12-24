import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { SEOHead } from "@/components/SEOHead";
import { usePlatformFacebookPixel } from "@/hooks/usePlatformFacebookPixel";
import { logFunnel } from "@/lib/studioFunnel";
import { StudioStart } from "@/studio/StudioStart";
import "./LandingNext.css";

// Portada de toogo.store. Estructura y efectos de scroll de la plantilla
// "Ledger" (Temlis) adaptados a Toogo; ver LandingNext.css para el detalle de
// cada efecto. El hero es la caja de Toogi (StudioStart) con los diseños
// quietos detrás y el campo de Toogi debajo. Todo el contenido existe en el
// HTML sin JS: el motor de scroll solo escribe variables CSS de progreso.

const A = "/assets/l2";
const TPL = "/assets/l2/tpl";
const BLUE = "#2671DE"; // azul de Toogi

// Textos del hero
const HERO_TITLE = "Cuéntame qué vendes y armo tu tienda gratis en minutos";
const HERO_SUB = "Después administras todo desde WhatsApp, sin complicarte.";
const HERO_NOTE = "Gratis para empezar · No pedimos tarjeta · Tu tienda queda en tutienda.toogo.store";
const IDLE_PLACEHOLDER = "Escribe aquí...";
const PLACEHOLDER_EXAMPLES = [
  "vendo velas de soya artesanales",
  "tengo una papelería en Iztapalapa",
  "hago postres por encargo",
  "vendo ropa de mujer tallas grandes",
];
// [etiqueta del chip, frase con la que llena el campo]
const CHIPS: [string, string][] = [
  ["Papelería", "tengo una papelería"],
  ["Postres por encargo", "hago postres por encargo"],
  ["Ropa", "vendo ropa"],
  ["Accesorios", "vendo accesorios"],
];
const TYPE_MS = 30; // por carácter, en el tecleo del placeholder
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Placeholder que escribe y borra los ejemplos en bucle mientras `on` sea true
// (2 s de pausa con el ejemplo completo). Apagado, muestra `idle`. Con
// movimiento reducido no anima: deja fijo el primer ejemplo.
const useLoopingPlaceholder = (on: boolean, idle: string) => {
  const [text, setText] = useState(idle);
  useEffect(() => {
    if (!on) { setText(idle); return; }
    if (reducedMotion()) { setText(PLACEHOLDER_EXAMPLES[0]); return; }
    let i = 0, n = 0, dir = 1, t = 0;
    const step = () => {
      const word = PLACEHOLDER_EXAMPLES[i];
      n += dir;
      setText(word.slice(0, n));
      if (dir > 0 && n >= word.length) { dir = -1; t = window.setTimeout(step, 2000); return; }
      if (dir < 0 && n <= 0) { dir = 1; i = (i + 1) % PLACEHOLDER_EXAMPLES.length; t = window.setTimeout(step, 300); return; }
      t = window.setTimeout(step, TYPE_MS);
    };
    setText("");
    t = window.setTimeout(step, TYPE_MS);
    return () => window.clearTimeout(t);
  }, [on, idle]);
  return text;
};

const ArrowUp = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

// Campo de Toogi: Enter o la flecha envían y la idea viaja a /crear. Foco
// automático solo en escritorio (>= 768px); ese foco no cuenta como
// interacción, así que el placeholder sigue animándose hasta que la persona
// toque el campo, escriba o elija un chip.
const HeroField = ({ onIdea }: { onIdea: (idea: string) => void }) => {
  const [text, setText] = useState("");
  const [engaged, setEngaged] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const autoFocusing = useRef(false);
  const placeholder = useLoopingPlaceholder(!engaged, IDLE_PLACEHOLDER);

  useEffect(() => {
    if (!window.matchMedia("(min-width: 768px)").matches) return;
    autoFocusing.current = true;
    ref.current?.focus({ preventScroll: true });
    autoFocusing.current = false;
  }, []);
  // El campo crece con el texto (hasta ~4 renglones)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  const send = () => {
    const t = text.trim();
    if (!t) { ref.current?.focus(); return; }
    onIdea(t);
  };
  const pick = (phrase: string) => {
    setEngaged(true);
    setText(phrase);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(phrase.length, phrase.length);
    });
  };

  return (
    <>
      <form className="lx-field" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <span className="lx-field-avatar" aria-hidden="true"><img src="/assets/toogo-mascot.png" alt="" /></span>
        <textarea
          ref={ref}
          rows={1}
          value={text}
          aria-label="Cuéntale a Toogi qué vendes"
          placeholder={placeholder}
          onChange={(e) => { setText(e.target.value); setEngaged(true); }}
          onPointerDown={() => setEngaged(true)}
          onFocus={() => { if (!autoFocusing.current) setEngaged(true); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
          }}
        />
        <button type="submit" className="lx-field-send" aria-label="Enviar"><ArrowUp /></button>
      </form>
      <div className="lx-chips">
        {CHIPS.map(([label, phrase]) => (
          <button key={label} type="button" onClick={() => pick(phrase)}>{label}</button>
        ))}
      </div>
      {/* Cada frase entera en su renglón: el punto medio nunca empieza una línea */}
      <p className="lx-hero-note">
        {HERO_NOTE.split(" · ").map((part, i, all) => (
          <Fragment key={part}>
            {i > 0 && " "}
            <span className="lx-note-part">{part}{i < all.length - 1 ? " ·" : ""}</span>
          </Fragment>
        ))}
      </p>
    </>
  );
};

// Tarjetas que suben: un resumen y tres ventajas concretas. Todo sale de lo
// que Toogo ya hace (planes, bot de WhatsApp y panel de Resumen).
const CARDS = [
  {
    k: "c1", title: "Tienda", rest: -3,
    lead: "Se ve profesional desde el primer día, sin saber de diseño.",
    points: ["Toogi diseña tu tienda con IA, también en Gratis", "Carrito y pago listos para vender", "Tu dirección: tutienda.toogo.store"],
  },
  {
    k: "c2", title: "Cobros", rest: 2.5,
    lead: "Cobra como tus clientes prefieren pagar.",
    points: ["Mercado Pago o transferencia", "O cierra la venta por WhatsApp", "0% de comisión por venta"],
  },
  {
    k: "c3", title: "WhatsApp", rest: -2,
    lead: "Manejas tu tienda desde el chat que ya usas todos los días.",
    points: ["Sube un producto con una foto", "Cambia precios con un mensaje", "Pregunta “¿cuánto vendí hoy?”"],
  },
  {
    k: "c4", title: "Toogi", rest: 3,
    lead: "Tu asistente con IA: le dices qué quieres y lo hace.",
    points: ["Arma tu tienda platicando contigo", "Crea banners y textos de productos", "Hace cambios en tu tienda al instante"],
  },
  {
    k: "c5", title: "Métricas", rest: -1.5,
    lead: "Sabes qué se vende, quién te compra y cuánto llevas.",
    points: ["Pedidos y clientes en un solo panel", "Tus productos más vendidos", "Google Analytics y Meta Pixel (Basic)"],
  },
];

const LOGOS: [string, string][] = [
  ["whatsapp", "WhatsApp"], ["mercadopago", "Mercado Pago"], ["instagram", "Instagram"], ["facebook", "Facebook"],
  ["meta", "Meta"], ["googleanalytics", "Google Analytics"], ["googlegemini", "Gemini"], ["anthropic", "Claude"],
];

// Las mismas opiniones de la portada actual. Antes de publicar hay que
// confirmar que sean reales o cambiarlas por las de clientes de verdad.
const QUOTES = [
  { text: "En 2 días ya tenía mi tienda funcionando y vendiendo.", who: "María González", biz: "Boutique Luna" },
  { text: "La integración con WhatsApp es perfecta. Mis clientes compran sin complicaciones.", who: "Carlos Ruiz", biz: "TechStore MX" },
  { text: "En una tarde mi negocio estaba online. Así de fácil.", who: "Ana Pérez", biz: "Delicias Caseras" },
];

const MARQ_WORDS = "Vender en línea debería sentirse simple".split(" ");
const STATEMENT = "Diseño, pagos y un asistente con IA, todo manejado desde WhatsApp. Menos tiempo peleando con la tecnología, más tiempo vendiendo.";

const Play = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
);
// Planes: los mismos de la portada en producción (toogo.store/#precios).
const PLANS = [
  {
    k: "free", name: "Gratis", amount: "$0", period: "MXN · para siempre",
    tag: "Perfecto para empezar a vender hoy", cta: "Empezar gratis", source: "pricing_free",
    items: [
      "Tienda con subdominio .toogo.store",
      "Hasta 20 productos",
      "Diseño de tu tienda con IA",
      "Carrito y checkout listos",
      "Bot de WhatsApp para editar tu tienda",
      "Cobra con Mercado Pago o por WhatsApp",
      "Toogi, tu asistente con IA para tu tienda",
      "Panel de pedidos y clientes",
      "0% de comisión por venta",
    ],
  },
  {
    k: "basic", name: "Basic", amount: "$299", period: "MXN al mes", badge: "Más popular",
    tag: "Todo lo de Gratis, y además:", cta: "Empezar con Basic", source: "pricing_basic",
    items: [
      "Dominio propio (conéctalo o cómpralo aquí)",
      "Productos ilimitados",
      "Tu marca sin sello TOOGO",
      "Tu logo como ícono de la tienda",
      "Estadísticas y analytics avanzados",
      "Google Analytics y Meta Pixel",
      "Soporte prioritario",
    ],
  },
];

// Preguntas frecuentes. Las cuatro primeras son las mismas, palabra por
// palabra, que lee Google en el HTML para buscadores (MKT_PAGES['/'] en
// supabase/functions/store-seo-handler): si cambian aquí, cambiarlas allá.
const FAQS: [string, string][] = [
  ["¿Cuánto cuesta crear una tienda en TOOGO?", "Nada: el plan gratuito es real y no pide tarjeta. Creas tu tienda, subes productos y vendes sin pagar mensualidad."],
  ["¿Cómo administro mi tienda desde WhatsApp?", "Mandas una foto con el precio y el producto se publica; recibes pedidos, cambias el diseño y consultas tus ventas por chat."],
  ["¿Cómo cobro en línea?", "Conectas tu propia cuenta de Mercado Pago con un clic y tus clientes pagan con tarjeta de crédito, débito o saldo de Mercado Pago; el dinero llega directo a tu cuenta. También puedes recibir pedidos por WhatsApp y acordar el pago con tu cliente."],
  ["¿Necesito saber programar?", "No. Le cuentas a Toogi qué vendes, él diseña tu tienda y queda lista en unos 5 minutos."],
  ["¿Puedo usar mi propio dominio?", "Sí. Empiezas gratis con un subdominio (mitienda.toogo.store) y cuando quieras conectas tu dominio o compras uno nuevo directo en TOOGO."],
  ["¿Cómo funciona el soporte?", "Chat y correo, más guías paso a paso para resolver todo sin depender de terceros."],
];
const FAQ_SCHEMA = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

const Check = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 6L9 17l-5-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
// Íconos de las tarjetas: tienda, cobro, el logo de WhatsApp, Toogi y una gráfica.
const CARD_ICONS = [
  <svg key="a" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7l2-3h12l2 3v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-4-2.8V7zm1 5.5V20h14v-7.5M10 20v-5h4v5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>,
  <svg key="b" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M2.5 10h19M6.5 14.5h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  <img key="c" className="wa" src={`${A}/icons/whatsapp-green.svg`} alt="" />,
  <img key="d" className="toogi" src="/assets/toogo-mascot.png" alt="" />,
  <svg key="e" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><rect x="5" y="12" width="3.5" height="6" rx="1" fill="currentColor" /><rect x="10.25" y="8" width="3.5" height="10" rx="1" fill="currentColor" /><rect x="15.5" y="4" width="3.5" height="14" rx="1" fill="currentColor" /></svg>,
];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const LandingNext = () => {
  const navigate = useNavigate();
  const { trackPageView, trackLead } = usePlatformFacebookPixel();
  const [menu, setMenu] = useState(false);
  const [quote, setQuote] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const zoomRunRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const manifestoRef = useRef<HTMLParagraphElement>(null);
  const stackRunRef = useRef<HTMLDivElement>(null);
  const featMediaRef = useRef<HTMLDivElement>(null);
  const logosRowRef = useRef<HTMLUListElement>(null);
  const marqRunRef = useRef<HTMLDivElement>(null);
  const marqTextRef = useRef<HTMLParagraphElement>(null);
  const circleRunRef = useRef<HTMLDivElement>(null);
  const circleRef = useRef<HTMLDivElement>(null);

  useEffect(() => { trackPageView("/", "TOOGO - Landing"); logFunnel("portada"); }, []);

  // Los botones de "Crear mi tienda" suben a la caja de Toogi y la enfocan.
  const focusAsk = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => rootRef.current?.querySelector<HTMLTextAreaElement>(".lx-hero textarea")?.focus({ preventScroll: true }), 450);
  };
  const startStudio = (source: string) => {
    trackLead("onboarding_started", { source });
    setMenu(false);
    focusAsk();
  };

  // "?crear=1" (CTA del blog): deja la caja de Toogi lista para escribir
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).get("crear")) return;
    trackLead("onboarding_started", { source: "blog_cta" });
    window.history.replaceState(null, "", "/");
    focusAsk();
  }, []);

  // "/#incluido" (barra del blog): baja a esa sección cuando ya está montada.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    let tries = 0;
    const t = window.setInterval(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: "auto", block: "start" });
      if (el || ++tries > 20) window.clearInterval(t);
    }, 100);
    return () => window.clearInterval(t);
  }, []);

  // La idea escrita viaja a /crear y ahí sigue la plática.
  const startWithIdea = (idea: string) => {
    trackLead("onboarding_started", { source: "home_studio" });
    navigate("/crear", { state: { idea } });
  };

  // Opiniones: avanzan solas cada 6 s
  useEffect(() => {
    const id = window.setInterval(() => setQuote((q) => (q + 1) % QUOTES.length), 6000);
    return () => window.clearInterval(id);
  }, []);

  // Aparición de bloques bajo el pliegue
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    root.querySelectorAll(".lx-reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Motor de scroll: un solo rAF que calcula el progreso de cada pista y lo
  // escribe como variable CSS, con un poco de inercia (como un scrub suave).
  // Con prefers-reduced-motion no corre: el CSS deja todo en su estado final.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let alive = true;
    const cur = { z: 0, k: 0, w: 0, s: 0, f: 0.9, l: 0, m: 0, c: 0 };
    const tgt = { ...cur };
    type Key = keyof typeof cur;
    const keys = Object.keys(cur) as Key[];
    const cards = Array.from(stackRunRef.current?.querySelectorAll<HTMLElement>(".lx-card") ?? []);
    const words = Array.from(manifestoRef.current?.querySelectorAll<HTMLElement>(".lx-word") ?? []);
    // En celular el título va arriba de las tarjetas: suben menos para no taparlo.
    let liftStep = 14;

    const measure = () => {
      const vw = window.innerWidth, vh = window.innerHeight;
      liftStep = vw < 768 ? 8 : 14;
      const circle = circleRef.current;
      if (circle && circle.offsetWidth) circle.style.setProperty("--cmax", String(Math.hypot(vw, vh) / circle.offsetWidth + 0.1));
      const t = marqTextRef.current;
      if (t) t.style.setProperty("--mw", `${Math.max(0, t.scrollWidth - vw + vw * 0.1)}px`);
      const row = logosRowRef.current;
      if (row) row.style.setProperty("--lo", `${Math.max(0, row.scrollWidth - row.clientWidth)}px`);
    };
    const compute = () => {
      const vh = window.innerHeight, y = window.scrollY;
      const zr = zoomRunRef.current?.getBoundingClientRect();
      if (zr) {
        const top0 = zr.top + y; // arriba de la pista en coordenadas de documento
        tgt.z = clamp01(y / Math.max(1, top0));
        tgt.k = clamp01(-zr.top / Math.max(1, zr.height - vh));
      }
      const mr = manifestoRef.current?.getBoundingClientRect();
      if (mr) tgt.w = clamp01((vh * 0.9 - mr.top) / (vh * 0.6));
      const sr = stackRunRef.current?.getBoundingClientRect();
      if (sr) tgt.s = clamp01(-sr.top / Math.max(1, sr.height - vh));
      const fr = featMediaRef.current?.getBoundingClientRect();
      if (fr) tgt.f = 0.9 + 0.1 * clamp01((vh * 0.95 - fr.top) / (vh * 0.5));
      const lr = logosRowRef.current?.getBoundingClientRect();
      if (lr) tgt.l = clamp01((vh - lr.top) / (vh + lr.height));
      const qr = marqRunRef.current?.getBoundingClientRect();
      if (qr) tgt.m = clamp01(-qr.top / Math.max(1, qr.height - vh));
      const cr = circleRunRef.current?.getBoundingClientRect();
      if (cr) tgt.c = clamp01((vh - cr.top) / Math.max(1, cr.height));
    };
    const apply = () => {
      const panel = panelRef.current;
      if (panel) { panel.style.setProperty("--z", cur.z.toFixed(4)); panel.style.setProperty("--k", cur.k.toFixed(4)); }
      const n = words.length;
      words.forEach((w, i) => { w.style.opacity = String(0.22 + 0.78 * clamp01(cur.w * (n + 4) - i)); });
      // Tarjetas: la i-ésima entra en su tramo; las de abajo suben 14px por
      // cada tarjeta que les cae encima.
      const N = cards.length;
      let lift = 0;
      for (let i = N - 1; i >= 0; i--) {
        const u = i === 0 ? 1 : clamp01(cur.s * (N - 1) - (i - 1));
        const rest = CARDS[i]?.rest ?? 0;
        cards[i].style.transform = `translate3d(0, calc(${((1 - u) * 110).toFixed(2)}vh - ${lift.toFixed(1)}px), 0) rotate(${(rest + (1 - u) * 10).toFixed(2)}deg)`;
        lift += u * liftStep;
      }
      featMediaRef.current?.style.setProperty("--f", cur.f.toFixed(4));
      if (logosRowRef.current) logosRowRef.current.style.transform = `translate3d(calc(var(--lo) * -${cur.l.toFixed(4)}), 0, 0)`;
      if (marqTextRef.current) {
        // Escritorio: la frase corre de lado. Celular: el CSS usa --m para encender palabra por palabra.
        marqTextRef.current.style.transform = `translate3d(calc(var(--mw) * -${cur.m.toFixed(4)}), 0, 0)`;
        marqTextRef.current.style.setProperty("--m", cur.m.toFixed(4));
      }
      circleRef.current?.style.setProperty("--c", cur.c.toFixed(4));
    };
    const tick = () => {
      raf = 0;
      compute();
      let busy = false;
      for (const key of keys) {
        const d = tgt[key] - cur[key];
        if (Math.abs(d) > 0.0005) { cur[key] += d * 0.16; busy = true; } else cur[key] = tgt[key];
      }
      apply();
      if (busy && alive) raf = requestAnimationFrame(tick);
    };
    const kick = () => { if (!raf && alive) raf = requestAnimationFrame(tick); };
    const settle = () => { measure(); compute(); Object.assign(cur, tgt); apply(); };
    const onResize = () => { measure(); kick(); };

    settle();
    const t1 = window.setTimeout(settle, 400);
    document.fonts?.ready.then(() => { if (alive) settle(); });
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      alive = false;
      window.clearTimeout(t1);
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const q = QUOTES[quote];
  const initials = q.who.split(" ").map((p) => p[0]).slice(0, 2).join("");

  return (
    <>
      <SEOHead />
      <Helmet>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700;800&display=swap" rel="stylesheet" />
        <script type="application/ld+json">{FAQ_SCHEMA}</script>
      </Helmet>
      <div className="lx" ref={rootRef}>
        {/* BARRA */}
        <header className="lx-nav">
          <nav className="lx-nav-inner" aria-label="Principal">
            <a href="#inicio" className="lx-logo" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
              <img src="/assets/toogo-mascot.png" alt="" />
              <img src={`${A}/toogo-wordmark.webp`} alt="Toogo" />
            </a>
            <ul className="lx-nav-links">
              <li><a className="lx-link" href="#incluido">Qué incluye</a></li>
              <li><a className="lx-link" href="#precios">Precios</a></li>
              <li><Link className="lx-link" to="/blog">Blog</Link></li>
            </ul>
            <div className="lx-nav-right">
              <Link to="/auth" className="lx-ghost lx-link">Iniciar sesión</Link>
              <button type="button" className="lx-btn lx-btn-dark" onClick={() => startStudio("nav_button")}>
                Crear mi tienda <span className="ico"><Play /></span>
              </button>
              <button className="lx-burger" aria-label="Abrir menú" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                <span></span><span></span><span></span>
              </button>
            </div>
          </nav>
        </header>
        {menu && (
          <div className="lx-menu">
            <a href="#incluido" onClick={() => setMenu(false)}>Qué incluye</a>
            <a href="#precios" onClick={() => setMenu(false)}>Precios</a>
            <Link to="/blog" onClick={() => setMenu(false)}>Blog</Link>
            <Link to="/auth" onClick={() => setMenu(false)}>Iniciar sesión</Link>
            <a href="#inicio" onClick={(e) => { e.preventDefault(); startStudio("mobile_menu"); }}>Crear mi tienda</a>
          </div>
        )}

        <main>
          {/* HERO: Toogi con los diseños quietos en abanico detrás y su campo debajo */}
          <section className="lx-hero" id="inicio">
            <StudioStart
              home
              burst={false}
              brand={BLUE}
              onIdea={startWithIdea}
              title={HERO_TITLE}
              subtitle={HERO_SUB}
              ask={<HeroField onIdea={startWithIdea} />}
            />
          </section>

          {/* CELULAR: el panel crece hasta llenar la pantalla; dentro, la tienda en el teléfono */}
          <section className="lx-showcase" aria-label="Así se ve una tienda hecha con Toogo">
            <div className="lx-zoom" ref={zoomRunRef}>
              <div className="lx-zoom-stick">
                <div className="lx-panel" ref={panelRef}>
                  <div className="lx-panel-in">
                  <div className="lx-float f1"><img src={`${TPL}/mediterraneo.webp`} alt="" loading="eager" /></div>
                  <div className="lx-float f2"><img src={`${TPL}/pacifico.webp`} alt="" loading="eager" /></div>
                  <div className="lx-float f3"><img src={`${TPL}/nature.webp`} alt="" loading="eager" /></div>
                  {/* Toogi le cuenta al visitante de qué va la sección */}
                  <div className="lx-toogi">
                    <div className="lx-say">
                      <h2>Administra tu tienda desde WhatsApp</h2>
                      <p>Escríbeme «sube el enchufe a $349» y yo lo cambio.</p>
                    </div>
                    <img src="/assets/toogo-mascot.png" alt="" />
                  </div>
                  <div className="lx-phone" aria-label="Una tienda hecha con Toogo, vista en el teléfono">
                    <div className="lx-screen"><img src="/assets/lx/store-phone.webp" alt="" /></div>
                  </div>
                  <div className="lx-note n1" aria-hidden="true">
                    <span className="lx-note-ico ok"><Check /></span>
                    <span><strong>Nuevo pedido <span className="amt">+$1,299.00</span></strong><small>Cámara de seguridad · hace un momento</small></span>
                  </div>
                  <div className="lx-note n2" aria-hidden="true">
                    <span className="lx-note-ico wa"><img src={`${A}/icons/whatsapp-green.svg`} alt="" /></span>
                    <span><strong>Toogi</strong><small>Listo. El enchufe ya cuesta $349 en tu tienda.</small></span>
                  </div>
                  <div className="lx-note n3" aria-hidden="true">
                    <span className="lx-note-ico ok"><Check /></span>
                    <span><strong>Pago recibido <span className="amt">+$899.00</span></strong><small>Mercado Pago · Power Bank</small></span>
                  </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* MANIFIESTO */}
          <section className="lx-dark" id="toogo">
            <div className="lx-wrap">
              <div className="lx-manifesto">
                <div>
                  <p className="lx-eyebrow">/ Toogo</p>
                  <p className="lx-statement" ref={manifestoRef}>
                    {STATEMENT.split(" ").map((w, i) => <span className="lx-word" key={i}>{w} </span>)}
                  </p>
                </div>
                <div className="lx-manifesto-media lx-reveal">
                  <img src={`${A}/ia-banner.webp`} alt="Banner generado con IA para una tienda Toogo" loading="lazy" />
                </div>
              </div>
              <div className="lx-dark-foot">
                <div className="lx-badge-row lx-reveal">
                  <span className="lx-badge-ico"><Check /></span>
                  0% de comisión por venta · Hecho en México
                </div>
                <div className="col lx-reveal">
                  <p>Creemos que vender en línea debería sentirse simple. Por eso Toogo arma tu tienda platicando, cobra sin comisiones y se maneja desde el mismo WhatsApp que ya usas todos los días.</p>
                  <a className="lx-btn lx-btn-white" href="#incluido">Ver qué incluye <span className="ico"><Play /></span></a>
                </div>
              </div>
            </div>
          </section>

          {/* TARJETAS APILADAS */}
          <section className="lx-stack" id="incluido">
            <div className="lx-stack-run" ref={stackRunRef}>
              <div className="lx-stack-stick">
                <p className="lx-eyebrow">/ Una sola plataforma</p>
                <div className="lx-cards">
                  {CARDS.map((c, i) => (
                    <article className={`lx-card ${c.k}`} key={c.k} style={{ zIndex: i + 1 }}>
                      <div className="lx-card-top">
                        <span className="lx-card-ico">{CARD_ICONS[i]}</span>
                        <span className="lx-card-num" aria-hidden="true">{String(i + 1).padStart(2, "0")} / {String(CARDS.length).padStart(2, "0")}</span>
                      </div>
                      <div>
                        <h3>{c.title}</h3>
                        <p className="lx-card-lead">{c.lead}</p>
                        <ul>
                          {c.points.map((pt) => (
                            <li key={pt}><span className="chk"><Check /></span>{pt}</li>
                          ))}
                        </ul>
                      </div>
                    </article>
                  ))}
                </div>
                <h2 className="lx-stack-h2">Todo tu negocio, en un solo lugar</h2>
              </div>
            </div>
          </section>

          {/* LO MISMO EL PRIMER DÍA */}
          <section className="lx-feat" id="listo">
            <div className="lx-wrap">
              <div className="lx-feat-head lx-reveal">
                <p className="lx-eyebrow l">/ Toogo</p>
                <p className="lx-eyebrow r">/ Tienda en línea</p>
                <h2 className="lx-h2">Lo mismo el primer día que en el Buen Fin</h2>
              </div>
              <div className="lx-feat-media" ref={featMediaRef}>
                <img src={`${A}/ia-producto.png`} alt="Foto de producto generada con IA" loading="lazy" />
              </div>
              <p className="lx-feat-text lx-reveal">Tu tienda aguanta el tráfico de una promoción igual que el de un martes cualquiera. Sin mantenimiento, sin actualizaciones y sin sorpresas en la factura.</p>
              <div className="lx-ctas lx-reveal">
                <button type="button" className="lx-btn lx-btn-dark" onClick={() => startStudio("feature_cta")}>Crear mi tienda <span className="ico"><Play /></span></button>
                <a className="lx-btn lx-btn-light" href="#precios">Ver precios</a>
              </div>
            </div>
          </section>

          {/* LOGOS */}
          <section className="lx-logos">
            <div className="lx-wrap">
              <p className="lx-logos-label">Se conecta con lo que ya usas</p>
            </div>
            <div className="lx-wrap">
              <ul className="lx-logos-row" ref={logosRowRef}>
                {LOGOS.map(([slug, name]) => (
                  <li key={slug}><img src={`${A}/icons/${slug}.svg`} alt="" loading="lazy" />{name}</li>
                ))}
              </ul>
            </div>
          </section>

          {/* OPINIONES */}
          <section className="lx-quote" id="opiniones">
            <div className="lx-wrap">
              <p className="lx-quote-mark" aria-hidden="true">“</p>
              <blockquote>
                <p key={quote}>“{q.text}”</p>
              </blockquote>
              <div className="lx-quote-foot">
                <div className="lx-quote-who">
                  <span className="lx-quote-avatar" aria-hidden="true">{initials}</span>
                  <span><strong>{q.who}</strong><span>{q.biz}</span></span>
                </div>
                <div className="lx-dots" role="tablist" aria-label="Opiniones">
                  {QUOTES.map((_, i) => (
                    <button key={i} type="button" role="tab" aria-current={i === quote} aria-label={`Opinión ${i + 1}`} onClick={() => setQuote(i)} />
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* PRECIOS */}
          <section className="lx-price" id="precios">
            <div className="lx-wrap">
              <div className="lx-price-head lx-reveal">
                <p className="lx-eyebrow">/ Precios</p>
                <h2 className="lx-h2">Empieza gratis. En serio.</h2>
                <p className="lx-price-sub">Menos que una comida a la semana. Sin programadores, sin comisiones y 0% por venta en todos los planes.</p>
              </div>
              <div className="lx-plans">
                {PLANS.map((p) => (
                  <article key={p.k} className={`lx-plan lx-reveal${p.badge ? " featured" : ""}`}>
                    <div className="lx-plan-top">
                      <h3>{p.name}</h3>
                      {p.badge && <span className="lx-plan-badge">{p.badge}</span>}
                    </div>
                    <p className="lx-plan-price"><span>{p.amount}</span>{p.period}</p>
                    <p className="lx-plan-tag">{p.tag}</p>
                    <ul>
                      {p.items.map((it) => (
                        <li key={it}><span className="lx-plan-check"><Check /></span>{it}</li>
                      ))}
                    </ul>
                    <button type="button" className={`lx-btn ${p.badge ? "lx-btn-white" : "lx-btn-dark"}`} onClick={() => startStudio(p.source)}>
                      {p.cta} <span className="ico"><Play /></span>
                    </button>
                  </article>
                ))}
              </div>
              <p className="lx-price-foot lx-reveal">¿Dudas? Empieza gratis y cambia de plan cuando quieras. Sin permanencia.</p>
            </div>
          </section>

          {/* PREGUNTAS */}
          <section className="lx-faq" id="faq" aria-labelledby="lx-faq-t">
            <div className="lx-wrap lx-faq-grid">
              <div className="lx-faq-head lx-reveal">
                <p className="lx-eyebrow">/ Preguntas</p>
                <h2 className="lx-h2" id="lx-faq-t">Lo que más nos preguntan</h2>
              </div>
              <div className="lx-faq-list lx-reveal">
                {FAQS.map(([q, a]) => (
                  <details key={q}>
                    <summary>{q}<span className="lx-faq-ico" aria-hidden="true" /></summary>
                    <p>{a}</p>
                  </details>
                ))}
                <p className="lx-faq-more">
                  ¿Otra duda? <button type="button" onClick={() => startStudio("faq_cta")}>Pregúntale a Toogi</button> y te contesta mientras armas tu tienda.
                </p>
              </div>
            </div>
          </section>

          {/* MARQUESINA */}
          <section className="lx-marq-run" ref={marqRunRef} aria-label="Vender en línea debería sentirse simple">
            <div className="lx-marq-stick">
              <p className="lx-marq-text" ref={marqTextRef} aria-hidden="true">
                <span className="lx-marq-words">
                  {MARQ_WORDS.map((w, i) => (
                    <Fragment key={i}>
                      <span className="lx-marq-w" style={{ "--i": i } as CSSProperties}>{w}</span>{i < MARQ_WORDS.length - 1 ? " " : ""}
                    </Fragment>
                  ))}
                </span>
                <span className="lx-marq-mark"><img src="/assets/toogo-mascot.png" alt="" /></span>
              </p>
            </div>
          </section>

          {/* CÍRCULO */}
          <div className="lx-circle-run" ref={circleRunRef} aria-hidden="true">
            <div className="lx-circle-stick"><div className="lx-circle" ref={circleRef} /></div>
          </div>

          {/* CIERRE */}
          <section className="lx-final">
            <div className="lx-final-top">
              <span className="lx-final-mark"><img src="/assets/toogo-mascot.png" alt="" /></span>
              <h2>Empieza gratis. Paga solo cuando crezcas.</h2>
              <div className="lx-ctas">
                <button type="button" className="lx-btn lx-btn-dark" onClick={() => startStudio("final_cta")}>Crear mi tienda <span className="ico"><Play /></span></button>
                <a className="lx-btn lx-btn-white plain" href="#precios">Ver precios</a>
              </div>
            </div>

            <footer className="lx-footer">
              <div className="lx-footer-grid">
                <div className="lx-footer-brand">
                  <img src={`${A}/toogo-wordmark.webp`} alt="Toogo" />
                  <p>Tu tienda en línea, lista en minutos y manejada desde WhatsApp.</p>
                </div>
                <div className="lx-footer-col">
                  <h4>Producto</h4>
                  <Link to="/crear">Crear mi tienda</Link>
                  <a href="#precios">Precios</a>
                  <Link to="/blog">Blog</Link>
                </div>
                <div className="lx-footer-col">
                  <h4>Soporte</h4>
                  <Link to="/soporte">Centro de ayuda</Link>
                  <a href="mailto:soporte@toogo.store">soporte@toogo.store</a>
                </div>
                <div className="lx-footer-col">
                  <h4>Contacto</h4>
                  <a href="mailto:contacto@toogo.store">contacto@toogo.store</a>
                </div>
                <div className="lx-footer-col">
                  <h4>Legal</h4>
                  <Link to="/terminos-condiciones">Términos y condiciones</Link>
                  <Link to="/politica-privacidad">Política de privacidad</Link>
                </div>
              </div>
              <div className="lx-footer-bottom">
                <span>Español · México</span>
                <span>© 2026 Toogo. Todos los derechos reservados.</span>
              </div>
            </footer>
          </section>
        </main>
      </div>
    </>
  );
};

export default LandingNext;
