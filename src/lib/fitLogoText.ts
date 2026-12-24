import { useLayoutEffect, type RefObject } from 'react';

// Logo de texto del encabezado (la tienda no tiene logo de imagen): un nombre largo
// («Manantial de las Flores») se encimaba con el menú y los íconos en el celular, o
// los empujaba fuera de la pantalla. Si el nombre ya cabe, no se toca (las tiendas
// que se veían bien quedan iguales); si choca, la letra se achica lo justo para que
// quepa en una línea entre los íconos. Lo usan LogoDisplay y el letrero de Glow.

/** Lo más chica que queda la letra de un logo de texto largo (px). */
const MIN_FONT_PX = 10;
/** Aire entre el logo y los íconos cuando hay que achicarlo (px). */
const GAP = 12;

interface HeaderRow { icons: DOMRect[]; left: number; right: number }

// La fila del encabezado donde va el logo: el ancestro más cercano (hasta 5
// niveles) con íconos a la altura del logo (botones, enlaces, íconos SVG). Sus
// bordes se recortan a la pantalla.
function headerRow(box: HTMLElement): HeaderRow {
  const vw = document.documentElement.clientWidth;
  const b = box.getBoundingClientRect();
  let row = box.parentElement;
  for (let i = 0; row && row !== document.body && i < 5; i++, row = row.parentElement) {
    const rr = row.getBoundingClientRect();
    const icons = [...row.querySelectorAll('button, a, svg, input, [role="button"]')]
      .filter((el) => !box.contains(el) && !el.contains(box))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0 && r.width < rr.width * 0.6 && r.bottom > b.top && r.top < b.bottom);
    if (icons.length) return { icons, left: Math.max(0, rr.left), right: Math.min(vw, rr.right) };
  }
  return { icons: [], left: 0, right: vw };
}

function textRect(box: HTMLElement): DOMRect {
  const range = document.createRange();
  range.selectNodeContents(box);
  return range.getBoundingClientRect();
}

// ¿El nombre choca con un ícono, se sale de la fila o empuja un ícono fuera de ella?
// (Se mide el texto completo: si el diseño lo corta con «…», cuenta lo que no cabe.)
function isCrowded(box: HTMLElement): boolean {
  const row = headerRow(box);
  const t = textRect(box);
  if (t.left < row.left - 1 || t.right > row.right + 1) return true;
  return row.icons.some((r) =>
    r.left < row.left - 1 || r.right > row.right + 1
    || (r.left < t.right - 1 && r.right > t.left + 1 && r.top < t.bottom - 1 && r.bottom > t.top + 1));
}

// Espacio para el logo entre el menú y los íconos. Se mide con el logo achicado,
// para ver dónde quedan los íconos cuando el logo no los empuja. Si el logo va al
// centro, el espacio es simétrico; si va a la izquierda, llega hasta el primer
// ícono de su derecha.
function freeRoom(box: HTMLElement): number {
  const row = headerRow(box);
  const b = box.getBoundingClientRect();
  const center = b.left + b.width / 2;
  if (Math.abs(center - (row.left + row.right) / 2) < 16) {
    let left = row.left + 8;
    let right = row.right - 8;
    for (const r of row.icons) {
      if (r.right <= center) left = Math.max(left, r.right + GAP);
      else if (r.left >= center) right = Math.min(right, r.left - GAP);
    }
    return 2 * Math.min(center - left, right - center);
  }
  let right = row.right - 8;
  for (const r of row.icons) if (r.left >= b.right - 1) right = Math.min(right, r.left - GAP);
  return right - b.left;
}

/**
 * Ajusta el logo de texto a su lugar. `baseFontPx`: la letra que pone el componente
 * (LogoDisplay la escribe en línea); null si la pone el CSS (Glow).
 */
export function fitLogoText(box: HTMLElement, baseFontPx: number | null): void {
  box.style.fontSize = baseFontPx ? `${baseFontPx}px` : '';
  box.style.letterSpacing = '';
  box.style.maxWidth = '';
  if (!isCrowded(box)) return;
  const font = baseFontPx ?? parseFloat(getComputedStyle(box).fontSize);
  let natural = textRect(box).width;
  box.style.maxWidth = '24px';
  const limit = Math.max(60, Math.floor(freeRoom(box)));
  // Las medidas son de pantalla; si el logo va dentro de algo escalado (Minimal lo
  // reduce al 75% en el celular), su ancho máximo se escribe sin la escala.
  const scale = box.offsetWidth ? box.getBoundingClientRect().width / box.offsetWidth : 1;
  box.style.maxWidth = `${Math.floor(limit / (scale || 1))}px`;
  if (!natural || !font || natural <= limit + 1) return;
  // Si hay que achicar mucho y las letras van separadas, primero se juntan.
  if (limit / natural < 0.8 && parseFloat(getComputedStyle(box).letterSpacing) > 0) {
    box.style.letterSpacing = '0';
    natural = textRect(box).width;
    if (natural <= limit + 1) return;
  }
  box.style.fontSize = `${Math.max(MIN_FONT_PX, Math.floor(font * (limit / natural) * 0.98))}px`;
}

/** fitLogoText al montar, al cargar las fuentes y al girar el celular o cambiar la ventana. */
export function useFitLogoText(ref: RefObject<HTMLElement>, baseFontPx: number | null, deps: unknown[]): void {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let alive = true;
    const run = () => { if (alive && box.isConnected) fitLogoText(box, baseFontPx); };
    run();
    document.fonts?.ready?.then(run);
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(run);
    };
    window.addEventListener('resize', onResize);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
    };
    // deps: lo que cambia el texto o su lugar (nombre, logo de imagen, carga).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, baseFontPx, ...deps]);
}
