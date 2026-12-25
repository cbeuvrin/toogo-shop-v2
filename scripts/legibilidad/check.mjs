// Revisión automática: el título de la portada se lee en TODOS los diseños del
// catálogo (src/lib/templatesCatalog.ts), también los que se agreguen después.
//
//   npm run check:legibilidad            (todos los diseños)
//   npm run check:legibilidad -- bazar   (solo los diseños indicados)
//
// Dibuja cada diseño con colores guardados «malos» (título blanco con fondo claro,
// título oscuro sobre la foto, título oscuro con la portada oscurecida), en
// computadora y celular, y mide el color del título contra lo que tiene detrás:
//   - fondo liso: contraste de al menos 3:1 (texto grande);
//   - foto: título claro, al menos 7:1 contra negro (como makeStyleFor).
// También comprueba que cada diseño declare `heroText` en el catálogo y que la
// declaración coincida con lo que se ve: título encima de la foto, sobre fondo
// liso o sin título. Y que el título no se salga de su lugar ni de la pantalla,
// también con palabras largas (caso «largo»: «electrodomésticos», «minimalistas»).
// En ese caso la tienda se llama «Manantial de las Flores» (sin logo de imagen):
// el logo de texto no debe encimarse con el menú ni los íconos, ni salirse.
// Y que las opiniones de la tienda salgan antes del pie de página y se lean
// (título, promedio y botón) sobre el fondo que les toque, sin salirse.
// Sale con código 1 si algo falla. Necesita Google Chrome (CHROME_PATH para otra ruta).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => fs.existsSync(p));
if (!CHROME) { console.error('No encontré Google Chrome. Indica la ruta con CHROME_PATH.'); process.exit(2); }

const CASOS = ['blanco', 'oscuro', 'fondo-oscuro', 'largo'];
const PANTALLAS = [
  { nombre: 'computadora', width: 1440, height: 900, isMobile: false },
  { nombre: 'celular', width: 390, height: 844, isMobile: true },
];
const MIN_LISO = 3;
// En el caso «largo» la tienda también lleva un nombre largo, para revisar el logo de texto.
const NOMBRE_LARGO = 'Manantial de las Flores';
const MIN_FOTO = 7;
// Texto chico de las opiniones (promedio y botón): contraste normal de lectura.
const MIN_CHICO = 4.5;
const OPINIONES = [
  { sel: '[data-store-reviews-title]', min: MIN_LISO, que: 'el título' },
  { sel: '[data-store-reviews-sub]', min: MIN_CHICO, que: 'el promedio' },
  { sel: '[data-store-reviews-more]', min: MIN_CHICO, que: 'el botón' },
];

const lum = ([r, g, b]) => {
  const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// Se ejecutan en la página. El título se busca por su texto de prueba (el de
// harness.tsx), no por la etiqueta: hay diseños que lo ponen en h2 o en un div.
function marcarTitulo() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (!/t[íi]tulo de prueba/i.test(node.textContent || '')) continue;
    let el = node.parentElement;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
    for (let i = 0; i < 3 && !/l[íi]neas/i.test(el.textContent || '') && el.parentElement; i++) el = el.parentElement;
    el.setAttribute('data-legibilidad-titulo', '');
    el.scrollIntoView({ block: 'center' });
    return true;
  }
  return false;
}

function medir(sel = '[data-legibilidad-titulo]') {
  const rgb = (s) => {
    const m = String(s).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 };
  };
  const titulo = document.querySelector(sel);
  if (!titulo) return { sinTitulo: true };
  const range = document.createRange();
  range.selectNodeContents(titulo);
  const boxes = [...range.getClientRects()].filter((r) => r.width > 4 && r.height > 4);
  const puntos = [];
  for (const r of boxes) for (const fx of [0.2, 0.5, 0.8]) puntos.push([r.left + r.width * fx, r.top + r.height / 2]);
  const muestras = [];
  for (const [x, y] of puntos) {
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const pila = document.elementsFromPoint(x, y);
    const texto = pila.find((el) => titulo.contains(el)) || titulo;
    const color = rgb(getComputedStyle(texto).color);
    let fondo = null;
    for (const el of pila.slice(Math.max(0, pila.indexOf(texto)))) {
      const cs = getComputedStyle(el);
      if (['IMG', 'VIDEO', 'CANVAS', 'PICTURE'].includes(el.tagName) || /url\(/.test(cs.backgroundImage)) { fondo = { foto: true }; break; }
      const bg = rgb(cs.backgroundColor);
      if (bg && bg.a >= 0.5) { fondo = { color: bg.rgb }; break; }
    }
    muestras.push({ color: color && color.rgb, fondo: fondo || { color: [255, 255, 255] } });
  }
  // ¿Se sale? El texto debe quedar dentro de su bloque (el primer contenedor que
  // no es texto en línea) y dentro de la pantalla.
  let bloque = titulo;
  while (['inline', 'contents'].includes(getComputedStyle(bloque).display) && bloque.parentElement) bloque = bloque.parentElement;
  const caja = bloque.getBoundingClientRect();
  const cs = getComputedStyle(bloque);
  const izq = caja.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
  const der = caja.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
  const ancho = document.documentElement.clientWidth;
  let seSale = 0;
  for (const r of boxes) seSale = Math.max(seSale, r.right - der, izq - r.left, r.right - ancho, -r.left);
  return { texto: titulo.innerText.slice(0, 40), muestras, seSale: Math.round(seSale) };
}

// El logo de texto (la tienda sin logo de imagen) con un nombre largo no debe
// encimarse con el menú ni con los íconos del encabezado, ni salirse de la pantalla.
// Se mide lo que se ve: si el diseño corta el nombre con «…», cuenta lo visible.
function medirLogo(nombre) {
  const vw = document.documentElement.clientWidth;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  let logo = null;
  while ((node = walker.nextNode())) {
    if ((node.nodeValue || '').trim().toLowerCase() !== nombre.toLowerCase()) continue;
    const el = node.parentElement;
    if (getComputedStyle(el).visibility === 'hidden') continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (!r.width || r.top > 200 || r.bottom < 0) continue;
    let { left, right, top, bottom } = r;
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      if (getComputedStyle(a).overflowX === 'visible') continue;
      const c = a.getBoundingClientRect();
      left = Math.max(left, c.left); right = Math.min(right, c.right);
      top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom);
    }
    if (right - left < 4 || bottom - top < 4) continue;
    if (!logo || top < logo.top) logo = { el, left, right, top, bottom };
  }
  if (!logo) return null;
  const choques = [...document.querySelectorAll('svg, button, a, input, img')].filter((o) => {
    if (logo.el.contains(o) || o.contains(logo.el)) return false;
    const st = getComputedStyle(o);
    if (st.visibility === 'hidden' || st.opacity === '0') return false;
    const r = o.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.width < 80
      && r.left < logo.right - 1 && r.right > logo.left + 1 && r.top < logo.bottom - 1 && r.bottom > logo.top + 1;
  }).length;
  return { choques, fuera: Math.round(Math.max(logo.right - vw, -logo.left, 0)) };
}

const server = await createServer({
  root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'error',
  server: { host: '127.0.0.1', port: 5199, strictPort: false, hmr: false },
});
await server.listen();
const base = server.resolvedUrls.local[0];
const { TEMPLATES } = await server.ssrLoadModule('/src/lib/templatesCatalog.ts');
const solo = process.argv.slice(2);
const disenos = TEMPLATES.filter((t) => !solo.length || solo.includes(t.id));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
const fallas = [];
const avisos = [];
const DECLARACIONES = ['sobre_foto', 'fondo_liso', 'sin_titulo'];

async function revisar(t, caso, p) {
  const page = await browser.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 120)));
  try {
    await page.setViewport({ width: p.width, height: p.height, deviceScaleFactor: 1, isMobile: p.isMobile, hasTouch: p.isMobile });
    const tienda = caso === 'largo' ? `&tienda=${encodeURIComponent(NOMBRE_LARGO)}` : '';
    await page.goto(`${base}scripts/legibilidad/index.html?design=${encodeURIComponent(t.id)}&caso=${caso}${tienda}`, { waitUntil: 'networkidle0', timeout: 90000 });
    await page.waitForFunction(() => document.querySelector('#root')?.children.length, { timeout: 15000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));
    // El logo se mide antes de bajar al título (al bajar, el encabezado se puede ir).
    const logo = tienda ? await page.evaluate(medirLogo, NOMBRE_LARGO) : null;
    await page.evaluate(marcarTitulo);
    await new Promise((r) => setTimeout(r, 900));
    const r = await page.evaluate(medir);
    // Opiniones de la tienda: cada texto se mide ya en pantalla.
    let opiniones = null;
    if (await page.evaluate(() => !!document.querySelector('[data-store-reviews]'))) {
      opiniones = [];
      for (const o of OPINIONES) {
        await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center' }), o.sel);
        await new Promise((res) => setTimeout(res, 150));
        opiniones.push({ ...o, m: await page.evaluate(medir, o.sel) });
      }
    }
    return { r, logo, opiniones, errores };
  } finally {
    await page.close();
  }
}

try {
  const tareas = [];
  for (const t of disenos) for (const caso of CASOS) for (const p of PANTALLAS) tareas.push({ t, caso, p });
  const resultados = new Map();
  let siguiente = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (siguiente < tareas.length) {
      const tarea = tareas[siguiente++];
      resultados.set(tarea, await revisar(tarea.t, tarea.caso, tarea.p));
    }
  }));

  for (const t of disenos) {
    const antes = fallas.length;
    if (!DECLARACIONES.includes(t.heroText)) fallas.push(`${t.id}: falta declarar heroText ('sobre_foto', 'fondo_liso' o 'sin_titulo') en el catálogo`);
    let visto = null;
    for (const tarea of tareas.filter((x) => x.t === t)) {
      const { r, logo, opiniones, errores } = resultados.get(tarea);
      const donde = `${t.id} · ${tarea.caso} · ${tarea.p.nombre}`;
      if (errores.length) { fallas.push(`${donde}: error en la página: ${errores[0]}`); continue; }
      if (!opiniones) fallas.push(`${donde}: no salen las opiniones de la tienda antes del pie (falta {!isCatalog && props.beforeFooter})`);
      for (const o of opiniones || []) {
        if (o.m.sinTitulo) { fallas.push(`${donde}: en las opiniones de la tienda no encontré ${o.que}`); continue; }
        if (o.m.seSale > 2) fallas.push(`${donde}: en las opiniones de la tienda ${o.que} se sale ${o.m.seSale} px`);
        const mala = o.m.muestras.find((m) => m.color && !m.fondo.foto && contrast(m.color, m.fondo.color) < o.min);
        if (mala) fallas.push(`${donde}: en las opiniones de la tienda ${o.que} no se lee (rgb(${mala.color}) sobre rgb(${mala.fondo.color}))`);
      }
      if (logo?.choques) fallas.push(`${donde}: el logo «${NOMBRE_LARGO}» se encima con ${logo.choques} ícono(s) del encabezado`);
      if (logo?.fuera > 2) fallas.push(`${donde}: el logo «${NOMBRE_LARGO}» se sale ${logo.fuera} px de la pantalla`);
      if (r.sinTitulo) {
        if (t.heroText !== 'sin_titulo') fallas.push(`${donde}: no encontré el título de la portada (si el diseño no tiene título, declara heroText 'sin_titulo')`);
        continue;
      }
      if (t.heroText === 'sin_titulo') { fallas.push(`${donde}: el catálogo dice 'sin_titulo' pero la portada sí muestra el título`); continue; }
      if (r.seSale > 2) fallas.push(`${donde}: el título «${r.texto.replace(/\n/g, ' ')}» se sale ${r.seSale} px de su lugar`);
      const sobreFoto = r.muestras.some((m) => m.fondo.foto);
      if (tarea.caso === 'blanco' && tarea.p.nombre === 'computadora') visto = sobreFoto ? 'sobre_foto' : 'fondo_liso';
      for (const m of r.muestras) {
        if (!m.color) continue;
        const ok = m.fondo.foto ? contrast(m.color, [0, 0, 0]) >= MIN_FOTO : contrast(m.color, m.fondo.color) >= MIN_LISO;
        if (!ok) {
          fallas.push(`${donde}: el título «${r.texto.replace(/\n/g, ' ')}» no se lee (color rgb(${m.color}) sobre ${m.fondo.foto ? 'la foto' : `rgb(${m.fondo.color})`})`);
          break;
        }
      }
    }
    if (visto && t.heroText !== 'sin_titulo' && visto !== t.heroText) fallas.push(`${t.id}: el catálogo dice heroText '${t.heroText}' pero en computadora el título va ${visto === 'sobre_foto' ? 'encima de la foto' : 'sobre fondo liso'}`);
    console.log(`${fallas.length > antes ? '✗' : '✓'} ${t.id} (${visto || t.heroText})`);
  }
} finally {
  await browser.close();
  await server.close();
}
for (const a of avisos) console.log(`  aviso: ${a}`);
if (fallas.length) {
  console.error(`\n${fallas.length} problema(s) con el título o el logo:`);
  for (const f of fallas) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`\nListo: el título se lee y cabe en los ${disenos.length} diseños, en ${CASOS.length} casos (colores y palabras largas) y en computadora y celular; el logo con un nombre largo no se encima con los íconos; las opiniones de la tienda salen y se leen.`);
