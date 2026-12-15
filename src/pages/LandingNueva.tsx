import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { SEOHead } from "@/components/SEOHead";
import { Helmet } from "react-helmet-async";
import { usePlatformFacebookPixel } from "@/hooks/usePlatformFacebookPixel";
import { StudioStart } from "@/studio/StudioStart";
import "./LandingNueva.css";
import "./LandingPropuestas.css";

const A = "/assets/l2";      // assets propios de esta landing
const T = "/assets/templates";      // svg de plantillas (compartidos)
const TPL = "/assets/l2/tpl";        // plantillas png → webp optimizado

const TEMPLATES = [
  { img: `${TPL}/atlantico.webp`, name: "Atlántico", tags: ["Versátil", "Clásico"] },
  { img: `${TPL}/pacifico.webp`, name: "Pacífico", tags: ["Deporte", "Dinámico", "Moderno"] },
  { img: `${TPL}/mediterraneo.webp`, name: "Mediterráneo", tags: ["Lujo", "Moda"] },
  { img: `${TPL}/adriatico.webp`, name: "Adriático", tags: ["Moda", "Editorial", "Moderno"] },
  { img: `${TPL}/indico.webp`, name: "Índico", tags: ["Moda", "Hero Foto", "Split Layout"] },
  { img: `${TPL}/caribe.webp`, name: "Caribe", tags: ["Moda", "Elegante", "Premium"] },
  { img: `${TPL}/nature.webp`, name: "Nature & Earth", tags: ["Ecológico", "Outdoor", "Limpio"] },
  { img: `${T}/premium_brand.svg`, name: "Premium Brand", tags: ["Premium", "Café", "Oscuro"] },
  { img: `${T}/bauhaus.svg`, name: "Bauhaus", tags: ["Editorial", "Arte", "Geométrico"] },
  { img: `${T}/cyber.svg`, name: "Cyber", tags: ["Tech", "Dark", "Neón"] },
];

const INTEGRATIONS = ["whatsapp", "mercadopago", "instagram", "facebook", "meta", "googleanalytics", "googlegemini", "anthropic"];
const INT_NAMES: Record<string, string> = {
  whatsapp: "WhatsApp", mercadopago: "Mercado Pago", paypal: "PayPal", instagram: "Instagram",
  facebook: "Facebook", meta: "Meta", googleanalytics: "Google Analytics", googlegemini: "Gemini", anthropic: "Claude",
};

const FAQS = [
  ["¿Necesito saber de diseño o programación?", "No. Tu tienda ya viene lista y configurada. No instalas nada ni aprendes herramientas complicadas: entras y empiezas a vender."],
  ["¿Puedo usar mi propio dominio?", "Sí. Empiezas gratis con un subdominio (mitienda.toogo.store) y cuando quieras conectas tu dominio o compras uno nuevo directo en TOOGO."],
  ["¿Qué incluye mi tienda al registrarme?", "Carrito de compras, catálogo, pasarela de pago conectable desde el primer día y un panel sencillo para pedidos y clientes."],
  ["¿Tengo que pagar algo para probar?", "No. Comienzas gratis y sin tarjeta. Cuando quieras tu propio dominio o funciones avanzadas, eliges un plan de pago."],
  ["¿Cómo funciona el soporte?", "Chat y correo, más guías paso a paso para resolver todo sin depender de terceros."],
];

// Títulos del hero a prueba (?h=0..3). El 0 es el actual.
const HEADLINES = [
  "¿Qué tienda quieres crear?",
  "¿Qué vas a vender hoy?",
  "¿Qué tienda abrimos hoy?",
  "Cuéntame qué vendes",
];

// Contenido de las propuestas (lo que va después del hero). Ahora que la
// portada ES el Estudio, lo de abajo cuenta una sola historia: cómo funciona,
// qué incluye, cómo se ve, cómo se maneja y cuánto cuesta.
const STEPS = [
  ["Cuéntale a Toogi qué vendes", "Como se lo dirías a un amigo. Sin formularios ni configuraciones."],
  ["Mira cómo la arma en vivo", "Elige el diseño, los colores y los textos. Tú ajustas lo que quieras con un mensaje."],
  ["Publica y empieza a vender", "Carrito, pagos y pedidos listos desde el primer día. Gratis para empezar."],
];

const INCLUDED = [
  ["Diseños que cambias con un click", "Diez estilos listos. Con un plan de pago, Toogi te diseña uno propio desde cero."],
  ["Carrito y cobros listos", "Cobra con Mercado Pago o cierra la venta por WhatsApp. 0% de comisión por venta."],
  ["Manéjala por WhatsApp", "Cambia precios, sube productos y consulta tus ventas con un mensaje."],
  ["Toogi, tu asistente con IA", "Genera banners y textos, y hace los cambios por ti al instante."],
  ["Tu propio dominio", "Empiezas en tutienda.toogo.store y conectas o compras tu dominio cuando quieras."],
  ["Panel sencillo", "Pedidos, clientes y estadísticas en un solo lugar, sin complicarte."],
];

const WA_LIST = [
  "Cambia precios y stock con un mensaje",
  "Sube productos enviando una foto",
  "Genera imágenes y banners con IA",
  "Pregunta cuánto vendiste hoy",
];

// Vista previa local de las propuestas: ?p=1|2|3 cambia el diseño de lo que
// viene después del hero (sin ?p se ve la portada actual) y ?h=0..3 prueba
// los títulos. Se lee una vez al montar.
const readPreview = () => {
  if (typeof window === "undefined") return { variant: 0, headline: 0, on: false };
  const q = new URLSearchParams(window.location.search);
  const num = (k: string, max: number) => Math.min(max, Math.max(0, Number(q.get(k)) || 0));
  return { variant: num("p", 3), headline: num("h", HEADLINES.length - 1), on: q.has("p") || q.has("h") };
};

// landing.html (prerender por host) ya trae la portada pintada; el relevo
// estático→React lo cuida la caja de Toogi (ver burstResumeStyle).
const LandingNueva = () => {
  const [{ variant, headline, on: preview }] = useState(readPreview);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showFloatingCta, setShowFloatingCta] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const videoSectionRef = useRef<HTMLElement>(null);
  const videoFrameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoStarted, setVideoStarted] = useState(false);
  const [posts, setPosts] = useState<{ slug: string; title: string }[]>([]);
  const { trackPageView, trackLead } = usePlatformFacebookPixel();
  const navigate = useNavigate();

  useEffect(() => { trackPageView('/', 'TOOGO - Landing'); }, []);

  // (El globo de chat de la landing ya no va aquí: en la portada Toogi es la
  // caja de arriba, y su saludo flotante se abría justo encima de ella.)

  // La caja de Toogi (arriba de todo) es donde se empieza a crear la tienda.
  const focusStudio = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => {
      document.querySelector<HTMLTextAreaElement>('.studio-start textarea')?.focus({ preventScroll: true });
    }, 450);
  };

  // "?crear=1" (CTA del blog): deja la caja de Toogi lista para escribir
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('crear')) {
      trackLead('onboarding_started', { source: 'blog_cta' });
      window.history.replaceState(null, '', '/');
      focusStudio();
    }
  }, []);

  // Todos los botones de "crear tienda" llevan a la caja de Toogi de arriba;
  // con la idea escrita, la plática sigue en el Estudio (/crear).
  const startStudio = (source: string) => {
    trackLead('onboarding_started', { source });
    setMobileOpen(false);
    focusStudio();
  };
  const startWithIdea = (idea: string) => {
    trackLead('onboarding_started', { source: 'home_studio' });
    navigate('/crear', { state: { idea } });
  };

  // CTA flotante en móvil: aparece cuando el hero sale de pantalla
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    const io = new IntersectionObserver(
      ([e]) => setShowFloatingCta(!e.isIntersecting),
      { threshold: 0 }
    );
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  // Reveal + stagger al hacer scroll (solo la portada actual los usa; las
  // propuestas se ven completas en reposo, sin esperar al scroll).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          if (e.target.classList.contains('stagger')) {
            setTimeout(() => e.target.classList.add('ready'), 1400);
          }
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.15 });
    root.querySelectorAll('.reveal, .stagger').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Video bajo el hero: entra un poco reducido y crece hasta su tamaño al
  // avanzar el scroll (solo transform, sin layout). No arranca solo: el
  // usuario le da play con los controles nativos; si sale de pantalla mientras
  // se reproduce, se pausa. preload="none" para que no pese en la carga inicial.
  useEffect(() => {
    const section = videoSectionRef.current;
    const frame = videoFrameRef.current;
    const video = videoRef.current;
    if (!section || !frame || !video) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const update = () => {
      raf = 0;
      if (reduced) { frame.style.transform = ''; return; }
      const r = section.getBoundingClientRect();
      const vh = window.innerHeight;
      // 0 cuando el borde superior de la sección asoma por abajo;
      // 1 cuando ya subió hasta ~el 12% de la pantalla (crecimiento gradual).
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.88)));
      const eased = 1 - Math.pow(1 - p, 2);
      const min = window.innerWidth < 768 ? 0.9 : 0.82;
      frame.style.transform = `scale(${(min + (1 - min) * eased).toFixed(4)})`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting && !video.paused) video.pause();
    }, { threshold: 0.2 });
    io.observe(section);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  // Últimos artículos para el pie: enlaces internos del sitio hacia el blog.
  // Sin ellos Google deja los posts en "Descubierta, sin indexar" (conoce las
  // URLs por el sitemap, pero nada apunta a ellas). Se piden con fetch pelado
  // a PostgREST, NO con el cliente de Supabase: ese arrastra ~34KB y lo
  // sacamos a propósito del camino crítico de la landing.
  useEffect(() => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return;
    const pedir = () => {
      fetch(
        `${url}/rest/v1/blog_posts?select=slug,seo_title,title&status=eq.published&order=published_at.desc&limit=3`,
        { headers: { apikey: key, Authorization: `Bearer ${key}` } },
      )
        .then((r) => (r.ok ? r.json() : []))
        .then((d: { slug: string; seo_title?: string; title: string }[]) =>
          setPosts(d.map((p) => ({ slug: p.slug, title: p.seo_title || p.title }))),
        )
        .catch(() => {});
    };
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(pedir, { timeout: 2500 });
    else setTimeout(pedir, 1200);
  }, []);

  // Snap del carrusel solo tras la primera interacción del usuario: la regla
  // .carousel.snap vive en el CSS. Nunca poner scroll-snap mandatory de
  // entrada — los scrolls de acomodo que dispara al cargar hacen que Chrome
  // deje de medir el LCP de toda la página (NO_LCP en PageSpeed).
  useEffect(() => {
    const el = carouselRef.current;
    if (!el) return;
    const enable = () => el.classList.add('snap');
    el.addEventListener('pointerdown', enable, { once: true, passive: true });
    el.addEventListener('wheel', enable, { once: true, passive: true });
    return () => {
      el.removeEventListener('pointerdown', enable);
      el.removeEventListener('wheel', enable);
    };
  }, []);

  const scrollCarousel = (dir: number) => {
    carouselRef.current?.classList.add('snap');
    carouselRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": FAQS.map(([q, a]) => ({
      "@type": "Question",
      "name": q,
      "acceptedAnswer": { "@type": "Answer", "text": a },
    })),
  };

  const carousel = (
    <div className="carousel-wrap">
      <button className="carousel-arrow left" aria-label="Anterior" onClick={() => scrollCarousel(-1)}>←</button>
      <button className="carousel-arrow right" aria-label="Siguiente" onClick={() => scrollCarousel(1)}>→</button>
      <div className="carousel" tabIndex={0} ref={carouselRef}>
        {TEMPLATES.map((t) => (
          <div className="tpl-card" key={t.name}>
            <div className="tpl-thumb"><img src={t.img} alt={`Plantilla ${t.name}`} loading="lazy" /></div>
            <div className="tpl-body">
              <h3>{t.name}</h3>
              {variant === 0
                ? <div className="tpl-tags">{t.tags.map((tag) => <span className="tpl-tag" key={tag}>{tag}</span>)}</div>
                : <span className="tpl-meta">{t.tags.slice(0, 2).join(' · ')}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <SEOHead />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(faqSchema)}</script>
      </Helmet>
      <div className="l2root" data-p={variant || undefined} ref={rootRef}>
        {/* HEADER */}
        <header className="site-header">
          <nav className="navbar">
            <a href="#" className="logo" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              <img src={`${A}/mascota.webp`} alt="" className="logo-toogi" />
              <img src={`${A}/toogo-wordmark.webp`} alt="Toogo" className="logo-img" />
            </a>
            <ul className="nav-links">
              <li><a href="#disenos">Diseños</a></li>
              <li><a href="#whatsapp">WhatsApp</a></li>
              <li><a href="#precios">Precios</a></li>
              <li><a href="#faq">Preguntas</a></li>
              <li><Link to="/blog">Blog</Link></li>
            </ul>
            <div className="nav-auth">
              <Link to="/auth" className="btn btn-ghost">Iniciar sesión</Link>
              <button className="btn btn-primary" onClick={() => startStudio('nav_button')}>Crear mi tienda</button>
            </div>
            <button className="nav-burger" aria-label="Abrir menú" aria-expanded={mobileOpen} onClick={() => setMobileOpen(!mobileOpen)}>
              <span></span><span></span><span></span>
            </button>
          </nav>
          {mobileOpen && (
            <div className="mobile-menu">
              <a href="#disenos" onClick={() => setMobileOpen(false)}>Diseños</a>
              <a href="#whatsapp" onClick={() => setMobileOpen(false)}>WhatsApp</a>
              <a href="#precios" onClick={() => setMobileOpen(false)}>Precios</a>
              <a href="#faq" onClick={() => setMobileOpen(false)}>Preguntas</a>
              <Link to="/blog" onClick={() => setMobileOpen(false)}>Blog</Link>
              <Link to="/auth" className="mobile-login">Iniciar sesión</Link>
            </div>
          )}
        </header>

        <main>
          {/* PORTADA = ESTUDIO: la caja de Toogi arriba de todo (como Lovable).
              La idea escrita viaja a /crear y ahí sigue la plática. */}
          <section className="home-studio" ref={heroRef}>
            <StudioStart
              home
              title={HEADLINES[headline]}
              onIdea={startWithIdea}
              subtitle="Cuéntale a Toogi qué vendes y arma tu tienda en línea gratis, en minutos. Después la manejas desde WhatsApp."
            />
          </section>

          {/* VIDEO — entra reducido y crece con el scroll */}
          <section className="video-section" ref={videoSectionRef}>
            <div className="video-frame" ref={videoFrameRef}>
              <video
                ref={videoRef}
                className="video-el"
                src={`${A}/toogov2.mp4`}
                poster={`${A}/toogov2-poster.jpg`}
                controls={videoStarted}
                playsInline
                preload="none"
                aria-label="Demo de TOOGO"
                onPlay={() => { setVideoPlaying(true); setVideoStarted(true); }}
                onPause={() => setVideoPlaying(false)}
              />
              {!videoPlaying && (
                <button
                  type="button"
                  className="video-play"
                  onClick={() => videoRef.current?.play().catch(() => {})}
                  aria-label="Reproducir video"
                >
                  <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
                </button>
              )}
            </div>
          </section>

          {variant > 0 ? (
            <>
              {/* CÓMO FUNCIONA */}
              <section className="p-sec p-how">
                <div className="wrap">
                  <div className="p-head">
                    <p className="p-kicker">Cómo funciona</p>
                    <h2 className="p-h2">De la idea a la tienda, platicando.</h2>
                  </div>
                  <ol className="p-steps">
                    {STEPS.map(([t, d], i) => (
                      <li className="p-step" key={t}>
                        <span className="p-num">{i + 1}</span>
                        <h3>{t}</h3>
                        <p>{d}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>

              {/* INTEGRACIONES */}
              <section className="p-sec p-int">
                <div className="wrap">
                  <p className="p-int-label">Se conecta con lo que ya usas</p>
                  <ul className="p-int-row">
                    {INTEGRATIONS.map((slug) => (
                      <li key={slug}>
                        <img src={`${A}/icons/${slug}.svg`} alt="" />
                        <span>{INT_NAMES[slug]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              {/* INCLUIDO */}
              <section className="p-sec p-inc">
                <div className="wrap">
                  <div className="p-head">
                    <p className="p-kicker">Incluido en tu tienda</p>
                    <h2 className="p-h2">Todo lo que necesitas para vender, desde el día uno.</h2>
                  </div>
                  <ul className="p-inc-grid">
                    {INCLUDED.map(([t, d]) => (
                      <li key={t}><h3>{t}</h3><p>{d}</p></li>
                    ))}
                  </ul>
                </div>
              </section>

              {/* DISEÑOS */}
              <section className="p-sec p-tpl" id="disenos">
                <div className="wrap">
                  <div className="p-head p-head-row">
                    <div>
                      <p className="p-kicker">Diseños</p>
                      <h2 className="p-h2">Cambia el diseño con un click.</h2>
                      <p className="p-sub">Un estilo para cada marca y seguimos sumando. Si quieres uno solo tuyo, Toogi lo diseña contigo desde cero.</p>
                    </div>
                    <a className="p-link" href="https://volta.toogo.store" target="_blank" rel="noopener noreferrer">Ver una tienda de ejemplo →</a>
                  </div>
                  {carousel}
                </div>
              </section>

              {/* WHATSAPP */}
              <section className="p-sec p-wa" id="whatsapp">
                <div className="wrap p-wa-grid">
                  <div className="p-wa-copy">
                    <p className="p-kicker">WhatsApp</p>
                    <h2 className="p-h2">Manéjala desde tu WhatsApp.</h2>
                    <p className="p-sub">Toogi también vive en tu teléfono. Escríbele como le escribirías a alguien de confianza en tu negocio.</p>
                    <ul className="p-wa-list">
                      {WA_LIST.map((t) => <li key={t}>{t}</li>)}
                    </ul>
                    <button className="btn btn-primary btn-lg" onClick={() => startStudio('whatsapp_section')}>Crear mi tienda</button>
                  </div>
                  <div className="p-chat" aria-hidden="true">
                    <div className="p-bubble p-out">Cambia el precio de las velas de soya a $150</div>
                    <div className="p-bubble p-in">Listo. Velas de soya ahora cuesta $150 en tu tienda.</div>
                    <div className="p-bubble p-out">Genera un banner para la promo de diciembre</div>
                    <div className="p-bubble p-in">
                      <img src={`${A}/ia-banner.webp`} alt="" />
                      <span>Aquí lo tienes. ¿Lo subo a la tienda?</span>
                    </div>
                  </div>
                </div>
              </section>

              {/* PRECIOS */}
              <section className="p-sec p-price" id="precios">
                <div className="wrap">
                  <div className="p-head p-head-center">
                    <p className="p-kicker">Precios</p>
                    <h2 className="p-h2">Empieza gratis. En serio.</h2>
                    <p className="p-sub">0% de comisión por venta en todos los planes. Sin permanencia: cambias o cancelas cuando quieras.</p>
                  </div>
                  <div className="p-plans">
                    <article className="p-plan">
                      <h3>Gratis</h3>
                      <p className="p-amount">$0<small>MXN · para siempre</small></p>
                      <p className="p-plan-tag">Perfecto para empezar a vender hoy</p>
                      <ul>
                        <li>Tienda con subdominio .toogo.store</li>
                        <li>Hasta 20 productos</li>
                        <li>Todos los diseños premium</li>
                        <li>Carrito y checkout listos</li>
                        <li>Bot de WhatsApp para editar tu tienda</li>
                        <li>Cobra con Mercado Pago o por WhatsApp</li>
                        <li>Toogi, tu asistente con IA para tu tienda</li>
                        <li>Panel de pedidos y clientes</li>
                        <li>0% de comisión por venta</li>
                      </ul>
                      <button className="btn btn-outline" onClick={() => startStudio('pricing_free')}>Empezar gratis</button>
                    </article>
                    <article className="p-plan p-plan-featured">
                      <p className="p-badge">Más popular</p>
                      <h3>Basic</h3>
                      <p className="p-amount">$299<small>MXN al mes</small></p>
                      <p className="p-plan-tag">Todo lo de Gratis, y además:</p>
                      <ul>
                        <li>Dominio propio (conéctalo o cómpralo aquí)</li>
                        <li>Productos ilimitados</li>
                        <li>Tu marca sin sello TOOGO</li>
                        <li>Tu logo como ícono de la tienda</li>
                        <li>Estadísticas y analytics avanzados</li>
                        <li>Google Analytics y Meta Pixel</li>
                        <li>Soporte prioritario</li>
                      </ul>
                      <button className="btn btn-primary" onClick={() => startStudio('pricing_basic')}>Empezar con Basic</button>
                    </article>
                  </div>
                  <p className="p-price-foot">¿Dudas? Empieza gratis y cambia de plan cuando quieras.</p>
                </div>
              </section>

              {/* PREGUNTAS */}
              <section className="p-sec p-faq" id="faq">
                <div className="wrap p-faq-grid">
                  <div className="p-head">
                    <p className="p-kicker">Preguntas frecuentes</p>
                    <h2 className="p-h2">Lo que más nos preguntan.</h2>
                  </div>
                  <div className="faq-list">
                    {FAQS.map(([q, a]) => (
                      <details key={q}><summary>{q}</summary><p>{a}</p></details>
                    ))}
                  </div>
                </div>
              </section>

              {/* CTA FINAL */}
              <section className="p-sec p-cta">
                <div className="wrap p-cta-box">
                  <h2 className="p-h2">¿Listo? Cuéntale a Toogi qué vendes.</h2>
                  <button className="btn btn-primary btn-lg" onClick={() => startStudio('final_cta')}>Crear mi tienda gratis</button>
                  <p className="cta-microcopy">Gratis para siempre · Sin tarjeta · Cancela cuando quieras</p>
                </div>
              </section>
            </>
          ) : (
            <>
              {/* ===== PORTADA ACTUAL (se va cuando se elija una propuesta) ===== */}
              {/* INTEGRACIONES */}
              <section className="int-section">
                <div className="container">
                  <p className="int-eyebrow reveal">SE CONECTA CON LAS HERRAMIENTAS QUE YA USAS</p>
                  <div className="int-row stagger">
                    {INTEGRATIONS.map((slug) => (
                      <div className="int-tile" key={slug}>
                        <img src={`${A}/icons/${slug}.svg`} alt={INT_NAMES[slug]} title={INT_NAMES[slug]} />
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* HERRAMIENTAS (3 cuadros) */}
              <section className="feat-section">
                <div className="container">
                  <h2 className="section-title feat-heading reveal">Herramientas potentes,<br />desde el primer día.</h2>
                  <div className="feat-grid">
                    <article className="feat-card reveal">
                      <div className="feat-text">
                        <h3>Diseños que enamoran</h3>
                        <p>Elige el estilo que va con tu marca y cámbialo cuando quieras, con un solo click.</p>
                      </div>
                      <div className="feat-visual feat-templates">
                        <img src={`${TPL}/indico.webp`} alt="" className="ft-back" />
                        <img src={`${TPL}/mediterraneo.webp`} alt="" className="ft-front" />
                      </div>
                    </article>
                    <article className="feat-card reveal">
                      <div className="feat-text">
                        <h3>Fácil de verdad</h3>
                        <p>Sin complicaciones, sin sorpresas. Solo entra y empieza a vender.</p>
                      </div>
                      <div className="feat-visual feat-perks">
                        {["Tu tienda y tus pagos, protegidos", "Lista en menos de 5 minutos", "Sin saber programar", "Sin costos de mantenimiento", "Soporte cuando lo necesites"].map((t) => (
                          <div className="perk" key={t}><span className="perk-check"></span> {t}</div>
                        ))}
                      </div>
                    </article>
                    <article className="feat-card reveal">
                      <div className="feat-text">
                        <h3>Manéjala por WhatsApp</h3>
                        <p>Cambia precios, sube productos y consulta ventas con un mensaje. Sin abrir el panel.</p>
                      </div>
                      <div className="feat-visual feat-steps">
                        {["Registra tu número en tu perfil", "Confirma el código que te llega", "Escríbele a tu tienda y listo", "Tus mensajes van solo a tu tienda y viajan cifrados"].map((t, i) => (
                          <div className="step" key={i}><span className="step-num">{i + 1}</span> {t}</div>
                        ))}
                      </div>
                    </article>
                  </div>
                </div>
              </section>

              {/* DEMO Toogi brincando */}
              <section className="demo-section">
                <div className="container demo-inner">
                  <div className="demo-card reveal">
                    <img src={`${A}/toogi-brinca.webp`} alt="Mascota Toogi" className="demo-mascot" />
                    <a href="https://volta.toogo.store" target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-lg">Mira tu próxima tienda</a>
                  </div>
                </div>
              </section>

              {/* DISEÑOS / CARRUSEL */}
              <section className="templates-section" id="disenos">
                <div className="tpl-container">
                  <div className="tpl-header reveal">
                    <div className="tpl-header-left">
                      <h2 className="tpl-title">Cambia el diseño de tu tienda con un click</h2>
                      <p className="tpl-sub">Un estilo para cada marca, y seguimos sumando nuevos estilos.</p>
                    </div>
                    <div className="tpl-header-right">
                      <button className="btn btn-primary btn-lg" onClick={() => startStudio('templates_carousel')}>Crea tu tienda y pruébalos</button>
                    </div>
                  </div>
                  {carousel}
                </div>
              </section>

              {/* TOOGI STATEMENT */}
              <section className="toogi-section">
                <div className="container toogi-inner">
                  <div className="toogi-chip reveal">
                    <span className="toogi-avatar"><img src={`${A}/mascot-chat.webp`} alt="Toogi" /></span>
                    <span>Hola, soy tu asistente Toogi</span>
                  </div>
                  <p className="toogi-statement reveal">Pídeme cambiar precios, subir productos o crear tu banner y lo hago al instante. Olvídate de contratar programadores o pagar mantenimiento: tú vendes y yo me encargo del resto de tu tienda.</p>
                </div>
              </section>

              {/* WHATSAPP */}
              <section className="wa-section" id="whatsapp">
                <div className="container wa-grid">
                  <div className="wa-chat reveal" aria-hidden="true">
                    <div className="wa-bubble wa-out">Cambia el precio de las velas de soya a $150</div>
                    <div className="wa-bubble wa-in">Listo. Velas de soya ahora cuesta $150 en tu tienda.</div>
                    <div className="wa-bubble wa-out">Genera un banner para la promo de diciembre</div>
                    <div className="wa-bubble wa-in wa-img">
                      <img src={`${A}/ia-banner.webp`} alt="" />
                      <span>Aquí lo tienes. ¿Lo subo a la tienda?</span>
                    </div>
                  </div>
                  <div className="wa-copy reveal">
                    <h2 className="section-title reveal">Maneja tu tienda<br /><span className="text-wa">por WhatsApp</span></h2>
                    <ul className="wa-list">
                      {WA_LIST.map((t) => <li key={t}>{t}</li>)}
                    </ul>
                    <button className="btn btn-wa btn-lg" onClick={() => startStudio('whatsapp_section')}>Crear mi tienda</button>
                  </div>
                </div>
              </section>

              {/* PRECIOS */}
              <section className="pricing-section" id="precios">
                <div className="container">
                  <div className="section-head reveal">
                    <h2 className="section-title reveal">Empieza gratis. En serio.</h2>
                    <p className="section-sub reveal">Menos que una comida a la semana. Sin programadores, sin comisiones y 0% por venta en todos los planes.</p>
                  </div>
                  <div className="pricing-grid">
                    <article className="price-card reveal">
                      <h3>Gratis</h3>
                      <p className="price"><span>$0</span> MXN · para siempre</p>
                      <p className="plan-tag">Perfecto para empezar a vender hoy</p>
                      <ul>
                        <li>Tienda con subdominio .toogo.store</li>
                        <li>Hasta 20 productos</li>
                        <li>Todos los diseños premium</li>
                        <li>Carrito y checkout listos</li>
                        <li>Bot de WhatsApp para editar tu tienda</li>
                        <li>Cobra con Mercado Pago o por WhatsApp</li>
                        <li>Toogi, tu asistente con IA para tu tienda</li>
                        <li>Panel de pedidos y clientes</li>
                        <li>0% de comisión por venta</li>
                      </ul>
                      <button className="btn btn-outline" onClick={() => startStudio('pricing_free')}>Empezar gratis</button>
                    </article>
                    <article className="price-card price-featured reveal">
                      <p className="badge">Más popular</p>
                      <h3>Basic</h3>
                      <p className="price"><span>$299</span> MXN · al mes</p>
                      <p className="plan-tag">Todo lo de Gratis, y además:</p>
                      <ul>
                        <li>Dominio propio (conéctalo o cómpralo aquí)</li>
                        <li>Productos ilimitados</li>
                        <li>Tu marca sin sello TOOGO</li>
                        <li>Tu logo como ícono de la tienda</li>
                        <li>Estadísticas y analytics avanzados</li>
                        <li>Google Analytics y Meta Pixel</li>
                        <li>Soporte prioritario</li>
                      </ul>
                      <button className="btn btn-primary" onClick={() => startStudio('pricing_basic')}>Empezar con Basic</button>
                    </article>
                  </div>
                  <p className="pricing-foot reveal">¿Dudas? Empieza gratis y cambia de plan cuando quieras. Sin permanencia.</p>
                </div>
              </section>

              {/* TESTIMONIOS */}
              <section className="quotes-section">
                <div className="container quotes-grid">
                  <blockquote className="reveal"><p>"En 2 días ya tenía mi tienda funcionando y vendiendo."</p><footer>María González <span>Boutique Luna</span></footer></blockquote>
                  <blockquote className="reveal"><p>"La integración con WhatsApp es perfecta. Mis clientes compran sin complicaciones."</p><footer>Carlos Ruiz <span>TechStore MX</span></footer></blockquote>
                  <blockquote className="reveal"><p>"En una tarde mi negocio estaba online. Así de fácil."</p><footer>Ana Pérez <span>Delicias Caseras</span></footer></blockquote>
                </div>
              </section>

              {/* FAQ */}
              <section className="faq-section" id="faq">
                <div className="container faq-grid">
                  <div className="faq-head reveal">
                    <h2 className="section-title reveal">Preguntas frecuentes</h2>
                    <img src={`${A}/mascota.webp`} alt="Mascota de TOOGO" className="faq-mascot" />
                  </div>
                  <div className="faq-list reveal">
                    {FAQS.map(([q, a]) => (
                      <details key={q}><summary>{q}</summary><p>{a}</p></details>
                    ))}
                  </div>
                </div>
              </section>

              {/* CTA FINAL */}
              <section className="final-cta">
                <div className="cta-content reveal">
                  <button className="btn btn-primary btn-lg" onClick={() => startStudio('final_cta')}>Crear tienda gratis →</button>
                  {/* En móvil el microcopy se parte en dos líneas (micro-sep/micro-b) */}
                  <p className="cta-microcopy"><span>Gratis para siempre · Sin tarjeta</span><span className="micro-sep"> · </span><span className="micro-b">Cancela cuando quieras</span></p>
                </div>
              </section>
            </>
          )}
        </main>

        {/* FOOTER */}
        <footer className="site-footer">
          <div className="container footer-grid">
            <div className="footer-brand">
              <img src={`${A}/toogo-wordmark.webp`} alt="Toogo" className="footer-logo" />
              <p>La plataforma más fácil para crear tu tienda online.</p>
            </div>
            {posts.length > 0 && (
              <nav className="footer-col footer-posts">
                <h3>Últimos artículos</h3>
                {posts.map((p) => (
                  <Link key={p.slug} to={`/blog/${p.slug}`}>{p.title}</Link>
                ))}
                <Link to="/blog" className="footer-posts-all">Ver todos →</Link>
              </nav>
            )}
            <nav className="footer-col">
              <h3>Soporte</h3>
              <Link to="/blog">Blog</Link>
              <Link to="/soporte">Centro de ayuda</Link>
              <a href="mailto:soporte@toogo.store">soporte@toogo.store</a>
            </nav>
            <nav className="footer-col">
              <h3>Legal</h3>
              <Link to="/terminos-condiciones">Términos y condiciones</Link>
              <Link to="/politica-privacidad">Política de privacidad</Link>
            </nav>
          </div>
          <p className="footer-copy">© 2026 Toogo. Todos los derechos reservados.</p>
        </footer>

        {/* CTA FLOTANTE (móvil) — se oculta con el onboarding abierto: su z-index
            (60) queda por encima del modal (z-50) y se veía flotando sobre el form */}
        {showFloatingCta && (
          <button className="floating-cta" onClick={() => startStudio('floating_cta')}>Crear tienda gratis</button>
        )}

        {/* Conmutador de vista previa (solo con ?p o ?h en la URL, para
            comparar propuestas y títulos en local). */}
        {preview && (
          <div className="p-switch" role="group" aria-label="Vista previa de propuestas">
            <span>Propuesta</span>
            {[0, 1, 2, 3].map((n) => (
              <a key={n} href={`?p=${n}&h=${headline}`} className={n === variant ? 'on' : ''}>{n === 0 ? 'actual' : n}</a>
            ))}
            <span>Título</span>
            {HEADLINES.map((_, n) => (
              <a key={n} href={`?p=${variant}&h=${n}`} className={n === headline ? 'on' : ''}>{n === 0 ? 'actual' : 'ABC'[n - 1]}</a>
            ))}
          </div>
        )}
      </div>
    </>
  );
};

export default LandingNueva;
