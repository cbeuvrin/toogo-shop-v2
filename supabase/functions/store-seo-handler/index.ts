import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const FB_APP_ID = Deno.env.get('FACEBOOK_APP_ID') || '1595938024873627';

// ─── Prerender del SITIO DE MARKETING (www.toogo.store) ───
// Cuando el host es el de marketing (no una tienda de tenant), servimos HTML de
// marketing con el mensaje correcto (tienda gratis + administrar por WhatsApp).
// Va aquí (mismo handler) porque Vercel no permite dos rewrites con source "/".
const MKT_SITE = 'https://www.toogo.store';
const MKT_OG = `${MKT_SITE}/assets/mascot-toogo.png`;
type Plan = { name: string; price: string; period: string; summary: string; features: string[] };
const MKT_PAGES: Record<string, { title: string; description: string; h1: string; body: string[]; faq?: [string, string][]; plans?: Plan[]; crumb?: string }> = {
    '/': {
        title: 'Crea tu tienda en línea gratis y manéjala por WhatsApp | TOOGO',
        description: 'Crea tu tienda en línea gratis en 5 minutos y adminístrala desde WhatsApp: sube productos con una foto, recibe pedidos y consulta tus ventas por chat. Hecho para México.',
        h1: 'Crea tu tienda en línea gratis. Manéjala desde WhatsApp.',
        body: [
            'TOOGO es la plataforma mexicana para crear tu tienda en línea gratis en 5 minutos, sin programar. Le cuentas a Toogi qué vendes, él diseña tu tienda y empiezas a vender.',
            'Lo que hace diferente a TOOGO: administras toda tu tienda desde WhatsApp. Subes un producto mandando una foto y un precio, recibes y gestionas tus pedidos, cambias el diseño de tu tienda y consultas tus ventas del día — todo por chat, sin abrir la computadora.',
            'Tus clientes también pueden pedirte por WhatsApp, y cobras en línea con Mercado Pago: tarjeta de crédito, débito o saldo de Mercado Pago. Conecta tu dominio propio y vende en toda la República.',
        ],
        // Copy aprobado por Carlos (Sep 8 2026). También alimenta el FAQPage del JSON-LD.
        faq: [
            ['¿Cuánto cuesta crear una tienda en TOOGO?', 'Nada: el plan gratuito es real y no pide tarjeta. Creas tu tienda, subes productos y vendes sin pagar mensualidad.'],
            ['¿Cómo administro mi tienda desde WhatsApp?', 'Mandas una foto con el precio y el producto se publica; recibes pedidos, cambias el diseño y consultas tus ventas por chat.'],
            ['¿Cómo cobro en línea?', 'Conectas tu propia cuenta de Mercado Pago con un clic y tus clientes pagan con tarjeta de crédito, débito o saldo de Mercado Pago; el dinero llega directo a tu cuenta. También puedes recibir pedidos por WhatsApp y acordar el pago con tu cliente.'],
            ['¿Necesito saber programar?', 'No. Le cuentas a Toogi qué vendes, él diseña tu tienda y queda lista en unos 5 minutos.'],
        ],
    },
    // /precios existia en el nav y en offers.url del schema pero nunca fue una ruta:
    // devolvia 404 a todos los bots. Los precios salen de la seccion #precios de
    // LandingNext.tsx; si cambian alli, cambiarlos aqui.
    '/precios': {
        title: 'Precios de TOOGO: plan gratis y plan Basic desde $299 MXN al mes',
        description: 'TOOGO tiene un plan gratuito real, sin tarjeta y para siempre, y un plan Basic de $299 MXN al mes con dominio propio y productos ilimitados. 0% de comisión por venta en ambos.',
        h1: 'Precios de TOOGO',
        crumb: 'Precios',
        body: [
            'TOOGO tiene dos planes y ninguno cobra comisión por venta: te quedas con el 100% de lo que vendes. El plan gratuito no pide tarjeta de crédito y no vence.',
            'El plan Basic cuesta $299 MXN al mes y agrega dominio propio, productos ilimitados y tu tienda sin el sello de TOOGO. Puedes empezar gratis y cambiar de plan cuando quieras, sin permanencia.',
        ],
        plans: [
            {
                name: 'Gratis', price: '0', period: 'para siempre',
                summary: 'Para empezar a vender hoy, sin tarjeta de crédito.',
                features: [
                    'Tienda con subdominio .toogo.store',
                    'Hasta 20 productos',
                    'Diseño de tu tienda con IA',
                    'Carrito y checkout listos',
                    'Bot de WhatsApp para editar tu tienda',
                    'Cobra con Mercado Pago o por WhatsApp',
                    'Toogi, tu asistente con IA para tu tienda',
                    'Panel de pedidos y clientes',
                    '0% de comisión por venta',
                ],
            },
            {
                name: 'Basic', price: '299', period: 'al mes',
                summary: 'Todo lo del plan gratuito, y además tu propio dominio.',
                features: [
                    'Dominio propio (conéctalo o cómpralo aquí)',
                    'Productos ilimitados',
                    'Tu marca sin sello TOOGO',
                    'Tu logo como ícono de la tienda',
                    'Estadísticas y analytics avanzados',
                    'Google Analytics y Meta Pixel',
                    'Soporte prioritario',
                    '0% de comisión por venta',
                ],
            },
        ],
        faq: [
            ['¿Cuánto cuesta TOOGO?', 'El plan gratuito cuesta $0 MXN y no vence ni pide tarjeta. El plan Basic cuesta $299 MXN al mes. Ninguno cobra comisión por venta.'],
            ['¿El plan gratis tiene límite de tiempo?', 'No. Es gratis para siempre, con hasta 20 productos y tu tienda en un subdominio .toogo.store.'],
            ['¿TOOGO cobra comisión por cada venta?', 'No. La comisión de TOOGO es 0% en todos los planes. Solo pagas lo que cobre tu pasarela de pago (Mercado Pago).'],
            ['¿Necesito tarjeta de crédito para empezar?', 'No. Creas tu tienda con el plan gratuito sin registrar ningún medio de pago.'],
            ['¿Puedo cambiar de plan después?', 'Sí, cuando quieras y sin permanencia. Empiezas gratis y pasas a Basic el día que necesites dominio propio o más productos.'],
        ],
    },
    '/soporte': {
        title: 'Soporte de TOOGO: ayuda para tu tienda en línea',
        description: 'Cómo contactar al soporte de TOOGO y dónde encontrar las guías para configurar pagos, conectar tu dominio y administrar tu tienda desde WhatsApp.',
        h1: 'Soporte de TOOGO',
        crumb: 'Soporte',
        body: [
            'Si necesitas ayuda con tu tienda, escríbenos a soporte@toogo.store. Respondemos en español y te acompañamos hasta que tu tienda quede vendiendo.',
            'Las dudas más comunes son cómo conectar tu pasarela de pago y cómo administrar la tienda desde WhatsApp. Para lo primero tenemos una guía paso a paso para conectar Mercado Pago y recibir pedidos por WhatsApp.',
            'También puedes escribirle al bot de TOOGO por WhatsApp para subir productos, cambiar precios o consultar tus ventas sin abrir la computadora.',
        ],
        faq: [
            ['¿Cómo contacto al soporte de TOOGO?', 'Escribe a soporte@toogo.store. También puedes pedir ayuda por WhatsApp desde tu panel.'],
            ['¿Cómo conecto mi pasarela de pago?', 'En la sección Pagos de tu panel das clic en «Conectar con MercadoPago» y autorizas la conexión. La guía completa está en la página de ayuda para configurar pagos.'],
        ],
    },
    '/ayuda/configurar-pagos': {
        title: 'Cómo configurar los pagos de tu tienda (Mercado Pago y WhatsApp) | TOOGO',
        description: 'Guía paso a paso para conectar Mercado Pago a tu tienda TOOGO con un clic y recibir pedidos por WhatsApp: cómo cobrar con tarjeta en México sin copiar claves.',
        h1: 'Cómo configurar los pagos de tu tienda en TOOGO',
        body: [
            'Tu tienda TOOGO cobra de dos formas y puedes activar las dos: con tarjeta a través de tu propia cuenta de Mercado Pago, y con pedidos por WhatsApp en los que acuerdas el pago con tu cliente.',
            'Mercado Pago: en la sección Pagos de tu panel das clic en «Conectar con MercadoPago», inicias sesión y autorizas la conexión. No copias ni pegas claves. Tus clientes pagan con tarjeta de crédito, débito o saldo de Mercado Pago sin salir de tu tienda, el pedido aparece como pagado y el dinero llega directo a tu cuenta.',
            'WhatsApp: en Pagos activas WhatsApp y escribes tu número con código de país. Tu cliente arma su carrito y te manda el pedido completo por WhatsApp; ustedes acuerdan el pago por transferencia, depósito o efectivo, y cuando lo confirmas marcas el pedido como pagado.',
            'En cuanto conectas Mercado Pago o activas WhatsApp, tu tienda muestra esa forma de pago en el checkout. Si necesitas ayuda, escríbenos a soporte@toogo.store.',
        ],
    },
    '/terminos-condiciones': {
        title: 'Términos y Condiciones de Uso | TOOGO',
        description: 'Términos y condiciones de uso de la plataforma TOOGO (Keting Media, S.A. de C.V.): registro, funcionamiento, responsabilidades, pagos y comisiones, devoluciones, propiedad intelectual y jurisdicción.',
        h1: 'Términos y Condiciones de Uso',
        body: [
            'La plataforma TOOGO es operada por Keting Media, S.A. de C.V. Estos términos regulan el uso de la plataforma por parte de vendedores y compradores.',
            'El documento completo cubre: objeto y aceptación de los términos; registro y cuentas de usuario; funcionamiento de la plataforma; responsabilidad del vendedor; responsabilidad de la plataforma; pagos, comisiones y facturación; devoluciones, reembolsos y cancelaciones; propiedad intelectual e industrial; datos personales y privacidad; suspensión y terminación de cuentas; exoneración y liberación de responsabilidad; modificaciones; contacto; y jurisdicción y ley aplicable.',
            'Consulta el texto íntegro en esta página dentro de la aplicación, o escríbenos a soporte@toogo.store.',
        ],
    },
    '/politica-privacidad': {
        title: 'Aviso de Privacidad Integral | TOOGO',
        description: 'Aviso de privacidad de TOOGO (Keting Media, S.A. de C.V.): finalidades del tratamiento, datos que se recaban, derechos ARCO, revocación del consentimiento, transferencias y uso de cookies.',
        h1: 'Aviso de Privacidad Integral',
        body: [
            'TOOGO, operado por Keting Media, S.A. de C.V., trata tus datos personales conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (México).',
            'El aviso completo cubre: finalidades del tratamiento; datos personales que se recaban; derechos ARCO (acceso, rectificación, cancelación y oposición); área responsable de datos personales; revocación del consentimiento; transferencias de datos personales; uso de cookies y tecnologías similares; modificaciones al aviso; y autoridad competente.',
            'Para ejercer tus derechos ARCO o resolver dudas, escríbenos a soporte@toogo.store.',
        ],
    },
    '/liberacion-responsabilidad': {
        title: 'Liberación de Responsabilidad | TOOGO',
        description: 'Liberación de responsabilidad de la plataforma TOOGO: responsabilidad de los vendedores, facultades de la plataforma, obligación de indemnización y limitación de responsabilidad.',
        h1: 'Liberación de Responsabilidad',
        body: [
            'Este documento establece el alcance de la responsabilidad entre TOOGO (Keting Media, S.A. de C.V.), los vendedores que crean su tienda y los compradores.',
            'Cubre: responsabilidad de los vendedores sobre sus productos y ventas; facultades de la plataforma; obligación de indemnización; limitación de responsabilidad; y vigencia y modificaciones.',
            'Consulta el texto íntegro en esta página dentro de la aplicación, o escríbenos a soporte@toogo.store.',
        ],
    },
};

// Últimos artículos del blog: enlaces internos desde TODAS las páginas de
// marketing hacia los posts. Sin esto Google los deja en "Descubierta, sin
// indexar": conoce las URLs por el sitemap pero nada del sitio apunta a ellas,
// así que no gasta rastreo en ir a buscarlas.
type BlogLink = { slug: string; title: string };

const fetchLatestPosts = async (): Promise<BlogLink[]> => {
    try {
        const supabase = createClient(
            Deno.env.get('SUPABASE_URL')!,
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        );
        const { data } = await supabase
            .from('blog_posts')
            .select('slug, seo_title, title')
            .eq('status', 'published')
            .order('published_at', { ascending: false })
            .limit(6);
        return (data || []).map((p: Record<string, string>) => ({
            slug: p.slug,
            title: p.seo_title || p.title,
        }));
    } catch (e) {
        console.error('[store-seo-handler] No se pudieron leer los posts:', e);
        return [];   // el HTML se sirve igual, solo sin el bloque de artículos
    }
};

const marketingHtml = (rawPath: string, posts: BlogLink[] = []): string | null => {
    let path = rawPath || '/';
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    // Defensivo: si el path llega como la ruta de la propia función (query
    // param perdido en el rewrite), es la home. BUG histórico: esto producía
    // canonical https://www.toogo.store/store-seo-handler en la portada.
    if (path === '/store-seo-handler' || path.startsWith('/functions/')) path = '/';
    const page = MKT_PAGES[path];
    if (!page) return null; // ruta desconocida → 404 (evita soft-404 con canonical falso)
    const canonical = `${MKT_SITE}${path === '/' ? '/' : path}`;
    const title = escapeHtml(page.title);
    const description = escapeHtml(page.description);
    const faqLd = page.faq ? [{
        '@type': 'FAQPage',
        '@id': `${MKT_SITE}${path === '/' ? '/' : path}#faq`,
        inLanguage: 'es-MX',
        mainEntity: page.faq.map(([q, a]) => ({
            '@type': 'Question',
            name: q,
            acceptedAnswer: { '@type': 'Answer', text: a },
        })),
    }] : [];
    // Si la pagina declara planes, publicamos un AggregateOffer con los dos precios
    // reales. Antes era un Offer suelto con price 0 apuntando a /precios, que era 404.
    // Los planes salen SIEMPRE de /precios, no de la página que se esté sirviendo:
    // el SoftwareApplication es una sola entidad (mismo @id) en todo el sitio, así
    // que debe declarar los mismos precios en la portada y en /precios. Antes la
    // portada decía solo "price: 0" y se contradecía con la tabla.
    const planes = MKT_PAGES['/precios']?.plans;
    const OFFERS_LD = planes
        ? {
            '@type': 'AggregateOffer',
            offerCount: planes.length,
            lowPrice: planes[0].price,
            highPrice: planes[planes.length - 1].price,
            priceCurrency: 'MXN',
            url: `${MKT_SITE}/precios`,
            offers: planes.map((pl) => ({
                '@type': 'Offer',
                '@id': `${MKT_SITE}/precios#plan-${pl.name.toLowerCase()}`,
                name: `Plan ${pl.name}`,
                description: pl.summary,
                price: pl.price,
                priceCurrency: 'MXN',
                availability: 'https://schema.org/InStock',
                url: `${MKT_SITE}/precios`,
                seller: { '@id': `${MKT_SITE}/#organization` },
            })),
        }
        : { '@type': 'Offer', price: '0', priceCurrency: 'MXN', availability: 'https://schema.org/InStock', url: `${MKT_SITE}/precios` };
    const crumbLd = page.crumb ? [{
        '@type': 'BreadcrumbList',
        '@id': `${canonical}#breadcrumb`,
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${MKT_SITE}/` },
            { '@type': 'ListItem', position: 2, name: page.crumb, item: canonical },
        ],
    }] : [];
    const ld = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
            ...faqLd,
            ...crumbLd,
            { '@type': 'Organization', '@id': `${MKT_SITE}/#organization`, name: 'TOOGO', alternateName: ['TOOGO Store', 'TOOGO México'], url: `${MKT_SITE}/`, logo: { '@type': 'ImageObject', url: MKT_OG }, description: 'Plataforma mexicana para crear una tienda en línea gratis en 5 minutos y administrarla desde WhatsApp, sin programar.', legalName: 'Keting Media, S.A. de C.V.', email: 'soporte@toogo.store', disambiguatingDescription: 'TOOGO (toogo.store) es una plataforma mexicana de comercio electrónico operada por Keting Media, S.A. de C.V. No tiene relación con Toogo/TOOGONET, software francés para agencias de viajes, ni con Toogo Rides, ni con Too Good To Go.', areaServed: { '@type': 'Country', name: 'México' }, sameAs: ['https://www.facebook.com/Toogo.Online/', 'https://www.youtube.com/@toogostore'] },
            { '@type': 'WebSite', '@id': `${MKT_SITE}/#website`, url: `${MKT_SITE}/`, name: 'TOOGO', inLanguage: 'es-MX', publisher: { '@id': `${MKT_SITE}/#organization` } },
            { '@type': 'SoftwareApplication', '@id': `${MKT_SITE}/#software`, name: 'TOOGO', applicationCategory: 'BusinessApplication', applicationSubCategory: 'E-commerce Platform', operatingSystem: 'Web, iOS, Android', url: `${MKT_SITE}/`, inLanguage: 'es-MX', description: 'Crea tu tienda en línea gratis en 5 minutos y adminístrala desde WhatsApp. Sin programar.', featureList: ['Administra tu tienda desde WhatsApp', 'Sube productos mandando una foto por WhatsApp', 'Recibe y gestiona pedidos por chat', 'Consulta tus ventas preguntando por WhatsApp', 'Cambia el diseño de tu tienda sin computadora', 'Cobros con tarjeta vía Mercado Pago y pedidos por WhatsApp', 'Diseño de tu tienda con IA y dominio propio'], offers: OFFERS_LD, publisher: { '@id': `${MKT_SITE}/#organization` } },
        ],
    });
    return `<!DOCTYPE html>
<html lang="es-MX">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${canonical}">
  <link rel="icon" href="${MKT_SITE}/favicon-96.png" type="image/png">
  <meta name="robots" content="index, follow">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="TOOGO">
  <meta property="og:locale" content="es_MX">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:image" content="${MKT_OG}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${MKT_OG}">
  <script type="application/ld+json">${ld}</script>
</head>
<body>
  <header><a href="${MKT_SITE}/">TOOGO</a>
    <nav><a href="${MKT_SITE}/">Inicio</a> <a href="${MKT_SITE}/precios">Precios</a> <a href="${MKT_SITE}/blog">Blog</a></nav>
  </header>
  <main>
    <h1>${escapeHtml(page.h1)}</h1>
    ${page.body.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n    ')}
    ${page.plans ? `<table>
      <caption>Planes y precios de TOOGO</caption>
      <thead><tr><th>Plan</th><th>Precio</th><th>Comisión por venta</th><th>Incluye</th></tr></thead>
      <tbody>
        ${page.plans.map((pl) => `<tr><td>${escapeHtml(pl.name)}</td><td>$${escapeHtml(pl.price)} MXN ${escapeHtml(pl.period)}</td><td>0%</td><td>${escapeHtml(pl.features.join('; '))}</td></tr>`).join('\n        ')}
      </tbody>
    </table>
    ${page.plans.map((pl) => `<section>
      <h2>Plan ${escapeHtml(pl.name)} — $${escapeHtml(pl.price)} MXN ${escapeHtml(pl.period)}</h2>
      <p>${escapeHtml(pl.summary)}</p>
      <ul>${pl.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
    </section>`).join('\n    ')}` : ''}
    ${page.faq ? `<section>
      <h2>Preguntas frecuentes</h2>
      ${page.faq.map(([q, a]) => `<h3>${escapeHtml(q)}</h3>\n      <p>${escapeHtml(a)}</p>`).join('\n      ')}
    </section>` : ''}
  </main>
  <footer>
    ${posts.length ? `<nav>
      <h2>Últimos artículos</h2>
      <ul>
        ${posts.map((p) => `<li><a href="${MKT_SITE}/blog/${escapeHtml(p.slug)}">${escapeHtml(p.title)}</a></li>`).join('\n        ')}
      </ul>
      <p><a href="${MKT_SITE}/blog">Ver todos los artículos</a></p>
    </nav>` : ''}
    <nav>
      <a href="${MKT_SITE}/precios">Precios</a>
      <a href="${MKT_SITE}/ayuda/configurar-pagos">Cómo configurar los pagos</a>
      <a href="${MKT_SITE}/soporte">Soporte</a>
      <a href="${MKT_SITE}/terminos-condiciones">Términos y condiciones</a>
      <a href="${MKT_SITE}/politica-privacidad">Aviso de privacidad</a>
      <a href="${MKT_SITE}/liberacion-responsabilidad">Liberación de responsabilidad</a>
    </nav>
    <p>TOOGO — Crea tu tienda en línea gratis y manéjala desde WhatsApp. Hecho para México. Operado por Keting Media, S.A. de C.V.</p>
  </footer>
</body>
</html>`;
};

// Function to escape HTML special characters
const escapeHtml = (text: string): string => {
    if (!text) return '';
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

// Function to detect image type from URL
const getImageType = (url: string): string => {
    if (!url) return 'image/jpeg';
    const extension = url.split('.').pop()?.toLowerCase() || '';
    const typeMap: Record<string, string> = {
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'png': 'image/png',
        'gif': 'image/gif',
        'webp': 'image/webp',
    };
    return typeMap[extension] || 'image/jpeg';
};

Deno.serve(async (req) => {
    // Handle CORS preflight requests
    if (req.method === 'OPTIONS') {
        return new Response(null, { headers: corsHeaders });
    }

    try {
        const url = new URL(req.url);
        const userAgent = req.headers.get('user-agent') || '';
        const method = req.method;

        // Check if it's a crawler
        const isCrawler = /(Facebot|FacebookBot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|WhatsApp|Slackbot|TelegramBot|Discordbot|Pinterestbot|SkypeUriPreview|Googlebot)/i.test(userAgent);

        // Extract hostname from the request
        // The request to the function will be like https://project.supabase.co/functions/v1/store-seo-handler?host=tienda.com
        // OR we might need to rely on the 'host' query param passed by Vercel rewrite?
        // Let's assume Vercel rewrites preserve the original host header, or we pass it as a query param.
        // In the vercel.json rewrite, we can't easily capture the host unless we use a middleware or pass it explicitly.
        // However, usually Edge Functions behind Vercel might see the Vercel host.
        // BETTER APPROACH: Pass the host as a query parameter in vercel.json rewrite?
        // Vercel rewrites: "destination": "https://.../store-seo-handler?host=" + ... wait, we can't dynamic inject host in static vercel.json

        // WAIT. If I rewrite `/` to the function, the function receives the request.
        // The `req.url` might be the function URL, but `x-forwarded-host` or `host` header might have the original.
        // Let's check headers.

        let hostname = url.searchParams.get('host');
        if (!hostname) {
            // Fallback to headers if passed by proxy
            hostname = req.headers.get('x-forwarded-host') || req.headers.get('host');
        }

        // Clean hostname
        hostname = hostname?.split(':')[0] ?? null; // Remove port
        if (hostname?.startsWith('www.') && !hostname.includes('toogo.store')) {
            hostname = hostname.replace('www.', '');
        }

        console.log('Request received for SEO handler:', {
            method,
            url: req.url,
            hostname,
            userAgent
        });

        if (!hostname) {
            return new Response('Missing hostname', { status: 400, headers: corsHeaders });
        }

        // Rama de MARKETING: si el host es el sitio principal (no una tienda de
        // tenant), servimos el HTML de marketing. Evita el 404 "Tenant not found".
        if (hostname === 'toogo.store' || hostname === 'www.toogo.store') {
            const path = url.searchParams.get('path') || url.pathname || '/';
            const html = marketingHtml(path, await fetchLatestPosts());
            if (html === null) {
                return new Response('Not found', {
                    status: 404,
                    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex', ...corsHeaders },
                });
            }
            return new Response(html, {
                status: 200,
                headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...corsHeaders },
            });
        }

        // Initialize Supabase
        const supabase = createClient(
            Deno.env.get('SUPABASE_URL')!,
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
        );

        // 1. Get Tenant by Host (using the same RPC as frontend)
        const { data: tenantData, error: tenantError } = await supabase
            .rpc('get_tenant_by_host', { p_host: hostname });

        if (tenantError || !tenantData || tenantData.length === 0) {
            console.error('Tenant not found for host:', hostname, tenantError);
            return new Response('Tenant not found', { status: 404, headers: corsHeaders });
        }

        const tenant = tenantData[0];

        // 2. Get Tenant Settings
        const { data: settingsData, error: settingsError } = await supabase
            .from('tenant_settings')
            .select('*')
            .eq('tenant_id', tenant.id)
            .single();

        // Default values
        const settings = settingsData || {};

        // Construct Meta Data
        const title = escapeHtml(settings.share_title || tenant.name || 'Tienda Online');
        const description = escapeHtml(settings.share_description || `${tenant.name} - Tienda online creada con TOOGO`);
        const imageUrl = settings.share_image_url || settings.logo_url || 'https://www.toogo.store/assets/toogo-og-image.jpg';
        const imageType = getImageType(imageUrl);
        const storeUrl = `https://${hostname}`;

        // Ícono de la tienda para Google y para quien guarde el enlace: en planes
        // de pago, su logo (como en la pestaña del navegador, ver useFavicon).
        // Sin esta línea Google tomaba /favicon.ico, que es el de TOOGO en
        // todas las tiendas. Las del plan Gratis se quedan con el de TOOGO.
        const logoUrl = typeof settings.logo_url === 'string' ? settings.logo_url.trim() : '';
        const iconLinks = tenant.plan !== 'free' && /^https:\/\//.test(logoUrl)
            ? `<link rel="icon" href="${escapeHtml(logoUrl)}" type="${getImageType(logoUrl.split('?')[0])}">
  <link rel="apple-touch-icon" href="${escapeHtml(logoUrl)}">`
            : '';

        // Generate HTML
        const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  
  <title>${title}</title>
  <meta name="description" content="${description}">
  
  <!-- Open Graph / Facebook / WhatsApp -->
  <meta property="fb:app_id" content="${FB_APP_ID}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${imageUrl}">
  <meta property="og:image:secure_url" content="${imageUrl}">
  <meta property="og:image:type" content="${imageType}">
  <meta property="og:url" content="${storeUrl}">
  <meta property="og:site_name" content="${escapeHtml(tenant.name)}">
  <meta property="og:locale" content="es_MX">
  
  <!-- Twitter -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${imageUrl}">
  
  <!-- Canonical URL -->
  <link rel="canonical" href="${storeUrl}">
  ${iconLinks}
</head>
<body>
  <h1>${title}</h1>
  <p>${description}</p>
  <img src="${imageUrl}" alt="${title}" />
  ${tenant.plan === 'free' ? `<footer><p>Hecho con <a href="${MKT_SITE}">TOOGO</a></p></footer>` : ''}
</body>
</html>`;

        console.log(`Serving SEO HTML for ${hostname}`);

        return new Response(html, {
            status: 200,
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'public, max-age=60', // Short cache for dynamic updates
                ...corsHeaders
            }
        });

    } catch (error) {
        console.error('Error in store-seo-handler:', error);
        return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
            status: 500,
            headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
    }
});
