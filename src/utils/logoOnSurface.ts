// Logo con "placa" oscura sobre una barra clara.
//
// Hay vendedores que suben su logo como captura o JPG: el dibujo viene sobre un
// cuadro oscuro (azul marino, negro) y en la barra blanca de la tienda se veía
// como un cuadro oscuro con el logo chiquito adentro. Aquí, solo cuando la placa
// es oscura y la barra donde va el logo es clara:
//   - la placa se vuelve transparente (también la que queda adentro de las letras),
//   - lo blanco o gris del logo (las letras) toma el color de la placa, para que
//     se lea sobre lo claro; lo de color (dorado, verde) se queda igual,
//   - se quitan pedacitos sueltos lejos del logo (un "03" de la presentación),
//   - y se recortan los márgenes.
// El archivo guardado no se toca: se hace al mostrarlo. Sobre una barra oscura
// el logo se ve tal cual. Ante cualquier duda se deja el original.

export type Rgb = [number, number, number];
type Box = { x: number; y: number; w: number; h: number };

const MAX_SIDE = 800;

const toLinear = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (r: number, g: number, b: number) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

/** Placa oscura y pareja en las cuatro orillas; devuelve su color y qué tanto varía. */
function darkPlate(d: Uint8ClampedArray, w: number, h: number): { bg: Rgb; tol: number } | null {
  const pts: number[] = [];
  const step = Math.max(1, Math.round(Math.min(w, h) / 60));
  for (let x = 0; x < w; x += step) pts.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += step) pts.push(y * w, y * w + w - 1);
  // Mediana por canal: un pedacito de dibujo que toque la orilla no la mueve.
  const bg = [0, 1, 2].map((c) => {
    const v = pts.map((p) => d[p * 4 + c]).sort((a, b) => a - b);
    return v[v.length >> 1];
  }) as Rgb;
  if (pts.some((p) => d[p * 4 + 3] < 250)) return null; // ya trae transparencia
  if (lum(...bg) > 0.06) return null; // placa clara o de color: no se toca
  const far = (p: number) => Math.max(Math.abs(d[p * 4] - bg[0]), Math.abs(d[p * 4 + 1] - bg[1]), Math.abs(d[p * 4 + 2] - bg[2]));
  const dists = pts.map(far).sort((a, b) => a - b);
  if (dists[Math.floor(dists.length * 0.9)] > 40) return null; // la orilla no es lisa: foto, degradado
  const p90 = dists[Math.floor(dists.length * 0.9)];
  return { bg, tol: Math.max(22, Math.min(48, p90 * 2 + 10)) };
}

/**
 * Quita la placa oscura del logo en `d` (RGBA, se modifica) y devuelve la caja
 * del contenido, o null si el logo no es de placa oscura.
 */
export function liftDarkPlate(d: Uint8ClampedArray, w: number, h: number): Box | null {
  const plate = darkPlate(d, w, h);
  if (!plate) return null;
  const { bg, tol } = plate;
  const n = w * h;
  const span = [255 - bg[0], 255 - bg[1], 255 - bg[2]];
  const spanLen2 = span[0] ** 2 + span[1] ** 2 + span[2] ** 2;
  const t0 = tol / Math.max(1, Math.max(...span));

  // Cada píxel: fondo, blanco/gris (en la línea placa→blanco) o de color.
  const kind = new Uint8Array(n); // 0 fondo, 1 blanco/gris, 2 color
  const tOf = new Float32Array(n); // qué tan blanco (0 a 1)
  const distOf = new Float32Array(n); // qué tan lejos de la placa (0 a 255)
  let bgCount = 0;
  for (let p = 0; p < n; p++) {
    const o = p * 4;
    const dr = d[o] - bg[0], dg = d[o + 1] - bg[1], db = d[o + 2] - bg[2];
    const dist = Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db));
    distOf[p] = dist;
    if (dist <= tol) { bgCount++; continue; }
    const t = Math.max(0, Math.min(1, (dr * span[0] + dg * span[1] + db * span[2]) / spanLen2));
    const ex = d[o] - (bg[0] + t * span[0]), ey = d[o + 1] - (bg[1] + t * span[1]), ez = d[o + 2] - (bg[2] + t * span[2]);
    tOf[p] = t;
    kind[p] = Math.sqrt(ex * ex + ey * ey + ez * ez) < 30 ? 1 : 2;
  }
  if (bgCount < n * 0.25) return null; // casi todo es dibujo: no era una placa

  // Un gris junto a algo de color es parte de ese color (la orilla mezclada con
  // la placa, o un brillo casi blanco del dorado), no una letra blanca: si en los
  // alrededores hay más color que blanco, se trata como color.
  const around = (x: number, y: number, r: number, fn: (q: number, dx: number, dy: number) => void) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) fn(ny * w + nx, dx, dy);
    }
  };
  const toColor: number[] = [];
  for (let p = 0; p < n; p++) {
    if (kind[p] !== 1) continue;
    let colored = 0, white = 0;
    around(p % w, (p / w) | 0, 3, (q) => { if (kind[q] === 2) colored++; else if (kind[q] === 1 && tOf[q] >= 0.6) white++; });
    if (colored > white) toColor.push(p);
  }
  for (const p of toColor) kind[p] = 2;

  const soft = tol * 0.6;
  for (let p = 0; p < n; p++) {
    const o = p * 4;
    if (kind[p] === 0) { d[o + 3] = 0; continue; }
    if (kind[p] === 1) {
      // Blanco/gris: se pinta del color de la placa, con la opacidad de qué tan blanco era.
      const a = Math.max(0, Math.min(1, (tOf[p] - t0) / Math.max(0.05, 0.8 - t0)));
      d[o] = bg[0]; d[o + 1] = bg[1]; d[o + 2] = bg[2];
      d[o + 3] = Math.round(a * 255);
      continue;
    }
    // De color: se queda. Lo que está entre el color y la placa (la orilla, que
    // en un JPG son 2 o 3 píxeles) se separa: el color va lleno y la mezcla se
    // vuelve transparencia, para que no quede un borde oscuro. "Lleno" = el color
    // más lejano a la placa en los alrededores; lo de adentro se queda igual.
    let full = tol + 20;
    around(p % w, (p / w) | 0, 3, (q) => { if (kind[q] === 2 && distOf[q] > full) full = distOf[q]; });
    const a = Math.max(0.02, Math.min(1, (distOf[p] - soft) / (full * 0.85 - soft)));
    for (let c = 0; c < 3; c++) d[o + c] = Math.max(0, Math.min(255, Math.round(bg[c] + (d[o + c] - bg[c]) / a)));
    d[o + 3] = Math.round(a * 255);
  }

  dropStrays(d, w, h);
  return contentBox(d, w, h);
}

/** Quita grupos chicos y apartados (un número de página, una marca de agua en la esquina). */
function dropStrays(d: Uint8ClampedArray, w: number, h: number) {
  const s = Math.max(2, Math.round(Math.max(w, h) / 50)); // celdas de ~2 %
  const cw = Math.ceil(w / s), ch = Math.ceil(h / s);
  const count = new Int32Array(cw * ch);
  let total = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > 80) { count[Math.floor(y / s) * cw + Math.floor(x / s)]++; total++; }
  }
  if (!total) return;
  // Grupos de celdas con algo, uniendo las que están a 2 celdas o menos (~4 % del logo).
  const label = new Int32Array(cw * ch).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let c0 = 0; c0 < cw * ch; c0++) {
    if (!count[c0] || label[c0] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    label[c0] = id;
    stack.push(c0);
    while (stack.length) {
      const c = stack.pop()!;
      size += count[c];
      const cx = c % cw, cy = (c / cw) | 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const q = ny * cw + nx;
        if (count[q] && label[q] < 0) { label[q] = id; stack.push(q); }
      }
    }
    sizes.push(size);
  }
  const drop = sizes.map((v) => sizes.length > 1 && v < total * 0.03);
  // Celda que se queda: de un grupo que no se quita. Lo tenue que no toca ninguna
  // (restos de lo quitado, ruido de la placa) también se borra.
  const keep = (c: number) => label[c] >= 0 && !drop[label[c]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = Math.floor(x / s), cy = Math.floor(y / s), c = cy * cw + cx;
    if (keep(c)) continue;
    let near = false;
    if (label[c] < 0) {
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && keep(ny * cw + nx)) { near = true; break; }
      }
    }
    if (!near) d[(y * w + x) * 4 + 3] = 0;
  }
}

/** Caja del contenido visible con margen del 4 %. */
function contentBox(d: Uint8ClampedArray, w: number, h: number): Box | null {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > 24) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.04);
  const x = Math.max(0, minX - pad), y = Math.max(0, minY - pad);
  return { x, y, w: Math.min(w, maxX + pad + 1) - x, h: Math.min(h, maxY + pad + 1) - y };
}

/** ¿El fondo es claro? (luminancia relativa) */
export const isLightSurface = (c: Rgb) => lum(...c) > 0.4;

const cache = new Map<string, Promise<string | null>>();
const done = new Map<string, string | null>();

/** El resultado si ya se calculó (undefined si no): para no esconder el logo otra vez al cambiar de página. */
export const peekLogoForLightSurface = (url: string): string | null | undefined => done.get(url);

/**
 * Versión del logo para una barra clara (URL de objeto) o null si el logo se
 * muestra tal cual. Se calcula una vez por logo.
 */
export function logoForLightSurface(url: string): Promise<string | null> {
  let p = cache.get(url);
  if (!p) {
    p = new Promise<string | null>((resolve) => {
      if (typeof document === 'undefined' || /\.svg(\?|$)/i.test(url)) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        try {
          const iw = img.naturalWidth, ih = img.naturalHeight;
          if (!iw || !ih) return resolve(null);
          const scale = Math.min(1, MAX_SIDE / Math.max(iw, ih));
          const w = Math.max(1, Math.round(iw * scale)), h = Math.max(1, Math.round(ih * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h);
          const box = liftDarkPlate(data.data, w, h);
          if (!box) return resolve(null);
          ctx.putImageData(data, 0, 0);
          const out = document.createElement('canvas');
          out.width = box.w;
          out.height = box.h;
          out.getContext('2d')!.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
          out.toBlob((b) => resolve(b && b.size > 0 ? URL.createObjectURL(b) : null), 'image/png');
        } catch {
          resolve(null); // imagen que no se deja leer: se muestra la original
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    p.then((r) => done.set(url, r));
    cache.set(url, p);
  }
  return p;
}

/** Color del primer fondo opaco detrás del elemento (la barra, el pie...). */
export function surfaceBehind(el: Element | null): Rgb {
  for (let node = el; node && node instanceof Element; node = node.parentElement) {
    const m = getComputedStyle(node).backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) continue;
    const [r, g, b, a = '1'] = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parseFloat(a) >= 0.5) return [Number(r), Number(g), Number(b)];
  }
  return [255, 255, 255];
}
