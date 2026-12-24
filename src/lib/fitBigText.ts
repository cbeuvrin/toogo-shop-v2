import { useLayoutEffect } from 'react';

// Ningún texto grande de la tienda se sale de su lugar. Si una palabra no cabe
// (un título como «ZAPATOS MINIMALISTAS» en letra enorme, sobre todo en
// celular), se achica la letra de ESE bloque lo justo para que quepa. Si ya
// cabía, no se toca nada. Sirve para todos los diseños, los que vengan después
// incluidos, y para cualquier texto: el de la IA, el del Estudio o el que
// escriba el vendedor. Lo revisa `npm run check:legibilidad` (caso «largo»).
//
// Se vuelve a medir al cambiar el tamaño de la pantalla, al cargar las letras y
// al cambiar los textos. Un elemento con data-fit="off" (o aria-hidden) queda
// fuera, para letras decorativas que se salen a propósito.

const BIG_PX = 24;       // solo textos grandes: títulos, no textos normales
const MIN_SCALE = 0.4;   // no achicar a menos del 40 % ...
const MIN_PX = 16;       // ... ni a menos de 16 px
const TOL = 1.5;
const MARK = 'data-fit-ajustado';

type Saved = { prop: string; value: string; priority: string; written: string };
const saved = new Map<HTMLElement, Saved[]>();

function write(el: HTMLElement, prop: string, value: string) {
  let list = saved.get(el);
  if (!list) saved.set(el, (list = []));
  let s = list.find((x) => x.prop === prop);
  if (!s) {
    s = { prop, value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop), written: '' };
    list.push(s);
  }
  el.style.setProperty(prop, value, 'important');
  s.written = el.style.getPropertyValue(prop);
  el.setAttribute(MARK, '');
}

// Deja todo como estaba antes de medir otra vez. Si alguien cambió el valor
// después de nosotros (el editor, React), se respeta el suyo.
function restoreAll() {
  for (const [el, list] of saved) {
    for (const s of list) {
      if (el.style.getPropertyValue(s.prop) !== s.written) continue;
      if (s.value) el.style.setProperty(s.prop, s.value, s.priority);
      else el.style.removeProperty(s.prop);
    }
    el.removeAttribute(MARK);
  }
  saved.clear();
}

const isInline = (display: string) => display === 'inline' || display === 'contents';
const keepsOneLine = (ws: string) => ws === 'nowrap' || ws === 'pre';

// Bloques (el primer contenedor que no es texto en línea) con texto grande,
// cada uno con sus textos.
function collect(root: HTMLElement) {
  const blocks = new Map<HTMLElement, Text[]>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (/\S/.test(n.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  let n: Node | null;
  while ((n = walker.nextNode())) {
    const el = n.parentElement;
    if (!el || el.closest('script,style,noscript,textarea,svg,[aria-hidden="true"],[data-fit="off"]')) continue;
    const cs = getComputedStyle(el);
    if (parseFloat(cs.fontSize) < BIG_PX || keepsOneLine(cs.whiteSpace)) continue;
    let b = el;
    let bcs = cs;
    while (isInline(bcs.display) && b.parentElement && b.parentElement !== root) {
      b = b.parentElement;
      bcs = getComputedStyle(b);
    }
    if (keepsOneLine(bcs.whiteSpace)) continue;
    let list = blocks.get(b);
    if (!list) blocks.set(b, (list = []));
    list.push(n as Text);
  }
  return blocks;
}

const range = typeof document !== 'undefined' ? document.createRange() : null;

// ¿El texto se sale de su bloque, o de la pantalla?
function overflows(b: HTMLElement, texts: Text[]) {
  const box = b.getBoundingClientRect();
  if (!box.width || !range) return false;
  const cs = getComputedStyle(b);
  const left = box.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
  const right = box.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
  const vw = document.documentElement.clientWidth;
  // Un menú escondido fuera de la pantalla no cuenta como «se sale».
  const onScreen = box.left > -TOL && box.left < vw;
  for (const t of texts) {
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) {
      if (!r.width) continue;
      if (r.right > right + TOL || r.left < left - TOL) return true;
      if (onScreen && r.right > vw + TOL) return true;
    }
  }
  return false;
}

function fit(b: HTMLElement, texts: Text[]) {
  const start = parseFloat(getComputedStyle(b).fontSize);
  const floor = Math.max(MIN_PX, start * MIN_SCALE);
  if (floor >= start) return;
  write(b, 'font-size', `${floor}px`);
  if (overflows(b, texts)) {
    // Ni así cabe (una palabra larguísima): se parte la palabra.
    write(b, 'overflow-wrap', 'anywhere');
    return;
  }
  let lo = floor;
  let hi = start;
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    write(b, 'font-size', `${mid}px`);
    if (overflows(b, texts)) hi = mid;
    else lo = mid;
  }
  write(b, 'font-size', `${Math.floor(lo * 2) / 2}px`);
}

function run(root: HTMLElement) {
  restoreAll();
  for (const [b, texts] of collect(root)) if (overflows(b, texts)) fit(b, texts);
}

export function useFitBigText() {
  // useLayoutEffect: la primera revisión va antes de que se pinte la página,
  // para que el título nunca se vea salido ni por un instante.
  useLayoutEffect(() => {
    if (typeof window === 'undefined' || !document.body) return;
    const root = document.body;
    let frame = 0;
    let timer = 0;
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type !== 'attributes') return schedule();
        // Solo importa si alguien cambió un tamaño que habíamos ajustado.
        const el = r.target as HTMLElement;
        const list = saved.get(el);
        if (list?.some((s) => el.style.getPropertyValue(s.prop) !== s.written)) return schedule();
      }
    });
    const pass = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      frame = 0;
      timer = 0;
      run(root);
      observer.takeRecords(); // los cambios que acabamos de hacer nosotros
    };
    // Antes del siguiente cuadro; si el navegador no da cuadros (pestaña en
    // segundo plano, iframe fuera de la vista), con un temporizador de respaldo.
    function schedule() {
      if (frame || timer) return;
      frame = requestAnimationFrame(pass);
      timer = window.setTimeout(pass, 120);
    }
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style'] });
    window.addEventListener('resize', schedule);
    const fonts = document.fonts;
    fonts?.addEventListener?.('loadingdone', schedule);
    fonts?.ready?.then(schedule);
    pass();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      fonts?.removeEventListener?.('loadingdone', schedule);
      restoreAll();
    };
  }, []);
}
