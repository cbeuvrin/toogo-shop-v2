// Limpia un logo antes de subirlo: lo deja en PNG transparente SIN rediseñarlo.
// Quita el fondo liso (blanco, crema, gris claro, o azul marino/negro) y recorta
// los márgenes vacíos; los colores y el dibujo se quedan igual. Muchos logos (y
// los que hacen las IA) vienen como un cuadro con fondo y el dibujo chiquito en
// medio; en la tienda se veían diminutos y como una cajita sobre la barra.
// El color del fondo quitado se apunta dentro del PNG (logoOnSurface): si las
// letras son blancas y la barra es blanca, al mostrarlo toman ese color.
// Fondos de color fuerte (rojo, rosa mexicano...) suelen ser parte del logo: se dejan.
//
// (Los logos que hace la IA se limpian en el servidor: makeTransparentLogo en
// supabase/functions/_shared/optimizeGeneratedImage.ts.)
// Nunca lanza: ante cualquier duda devuelve el archivo original.

import { contentBox, liftDarkPlate, notePlate, type Box, type Rgb } from './logoOnSurface';

const MAX_SIDE = 1200;
const BG_TOLERANCE = 30;
const EDGE_SOFT = 120;

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

const dist = (d: Uint8ClampedArray, o: number, bg: number[]) =>
  Math.max(Math.abs(d[o] - bg[0]), Math.abs(d[o + 1] - bg[1]), Math.abs(d[o + 2] - bg[2]));

/** Quita el fondo claro que toca los bordes (y huecos chicos del mismo color); devuelve su color. */
function keyOutBackground(d: Uint8ClampedArray, w: number, h: number): Rgb | null {
  const n = w * h;
  const corners = [0, w - 1, (h - 1) * w, n - 1].map((p) => p * 4);
  const bg = [0, 1, 2].map((c) => Math.round(corners.reduce((s, o) => s + d[o + c], 0) / 4));
  if (corners.some((o) => dist(d, o, bg) > 24)) return null;
  // Fondos claros: blanco, crema, gris claro, pastel suave. Uno de color fuerte
  // suele ser parte del diseño (una placa) y se deja tal cual.
  if (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2] < 200) return null;
  if (Math.max(...bg) - Math.min(...bg) > 40) return null;

  const isBg = new Uint8Array(n);
  const stack = new Int32Array(n);
  let sp = 0;
  const near = (p: number) => dist(d, p * 4, bg) <= BG_TOLERANCE;
  const push = (p: number) => { if (!isBg[p] && near(p)) { isBg[p] = 1; stack[sp++] = p; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < n - w) push(p + w);
  }

  // Huecos encerrados chicos (el ojo de la "a", "o"...) también son fondo.
  const seen = new Uint8Array(n);
  const comp = new Int32Array(n);
  // Con fondo blanco, un hueco blanco grande puede ser parte del dibujo (la cara
  // blanca de una mascota): solo se quitan los chicos (el ojo de la "o"). Con fondo
  // crema o gris, ese color dentro del logo es el mismo fondo: se quita todo.
  const white = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2] >= 228 && Math.max(...bg) - Math.min(...bg) <= 18;
  const maxHole = white ? Math.round(n * 0.02) : n;
  for (let start = 0; start < n; start++) {
    if (isBg[start] || seen[start] || !near(start)) continue;
    let size = 0;
    sp = 0;
    seen[start] = 1;
    stack[sp++] = start;
    while (sp > 0) {
      const p = stack[--sp];
      comp[size++] = p;
      const x = p % w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1];
      for (const q of nb) if (q >= 0 && !seen[q] && !isBg[q] && near(q)) { seen[q] = 1; stack[sp++] = q; }
    }
    if (size <= maxHole) for (let i = 0; i < size; i++) isBg[comp[i]] = 1;
  }

  let bgCount = 0;
  for (let p = 0; p < n; p++) bgCount += isBg[p];
  if (bgCount < n * 0.05 || bgCount > n * 0.995) return null;

  const src = new Uint8ClampedArray(d);
  for (let p = 0; p < n; p++) {
    const o = p * 4;
    if (isBg[p]) { d[o + 3] = 0; continue; }
    const x = p % w;
    const touchesBg = (x > 0 && isBg[p - 1]) || (x < w - 1 && isBg[p + 1]) || (p >= w && isBg[p - w]) || (p < n - w && isBg[p + w]);
    if (!touchesBg) continue;
    const dd = dist(src, o, bg);
    if (dd >= EDGE_SOFT) continue;
    const a = Math.max(0, Math.min(255, Math.round(((dd - BG_TOLERANCE) / (EDGE_SOFT - BG_TOLERANCE)) * 255)));
    if (a === 0) { d[o + 3] = 0; continue; }
    const k = a / 255;
    for (let c = 0; c < 3; c++) d[o + c] = Math.round(bg[c] + (src[o + c] - bg[c]) / k);
    d[o + 3] = Math.min(d[o + 3], a);
  }
  return bg as Rgb;
}

export async function cleanLogoBlob(blob: Blob): Promise<Blob> {
  try {
    if (typeof document === 'undefined') return blob;
    if (!/^image\/(png|jpe?g|webp)$/i.test(blob.type)) return blob; // SVG, GIF: se dejan igual
    const img = await loadImage(blob);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return blob;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const d = data.data;

    // Si ya trae transparencia en las esquinas, solo se recortan márgenes.
    // Si no: fondo claro, y si no, fondo oscuro (azul marino, negro).
    const cornersTransparent = [0, w - 1, (h - 1) * w, w * h - 1].every((p) => d[p * 4 + 3] < 16);
    let plate: Rgb | null = null;
    let box: Box | null = null;
    if (!cornersTransparent) {
      plate = keyOutBackground(d, w, h);
      if (plate) box = contentBox(d, w, h);
      else {
        const lifted = liftDarkPlate(d, w, h);
        if (lifted) { plate = lifted.plate; box = lifted.box; }
      }
      if (!plate) return blob; // fondo de color fuerte o foto: no se toca
    } else {
      box = contentBox(d, w, h);
    }
    const changed = !!plate;
    if (!box) return blob;
    if (!changed && box.w >= w * 0.9 && box.h >= h * 0.9) return blob; // nada que recortar

    ctx.putImageData(data, 0, 0);
    const out = document.createElement('canvas');
    out.width = box.w;
    out.height = box.h;
    out.getContext('2d')!.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
    const png = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
    if (!png || !png.size) return blob;
    return plate ? await notePlate(png, plate) : png;
  } catch (e) {
    console.warn('[cleanLogo] se sube el logo original:', e);
    return blob;
  }
}

/** Igual que cleanLogoBlob pero devuelve un File (nombre .png si cambió). */
export async function cleanLogoFile(file: File): Promise<File> {
  const out = await cleanLogoBlob(file);
  if (out === file) return file;
  const base = file.name.replace(/\.[^.]+$/, '') || 'logo';
  return new File([out], `${base}.png`, { type: 'image/png' });
}
