// El logo del vendedor, sin fondo y que se lea en la barra de la tienda.
//
// Regla: el logo NO se rediseña. Solo se le quita el fondo (queda PNG
// transparente). Lo único que puede cambiar es el color de letras que en esa
// barra no se verían; lo de color (dorado, verde...) y el dibujo nunca cambian:
//   - Barra clara: si el logo venía sobre fondo oscuro (azul marino, negro), sus
//     letras blancas toman el color de ese fondo. En un logo que ya era
//     transparente lo blanco se deja: suele ser parte del dibujo (una hoja, los
//     ojos de una mascota).
//   - Barra oscura: letras negras/gris oscuro sueltas sobre lo transparente
//     toman el color del fondo claro que tenía el logo, o blanco.
//
// Dos momentos:
//   - Al subirlo (cleanLogo.ts): fondo liso claro u oscuro → PNG transparente con
//     los mismos colores. El color del fondo se apunta dentro del PNG (nota tEXt).
//   - Al mostrarlo (LogoDisplay): logos de antes que todavía traen su cuadro
//     oscuro (JPG, captura) se muestran sin él sobre una barra clara, y se aplica
//     lo de las letras. El archivo guardado no se toca.

export type Rgb = [number, number, number];
export type Box = { x: number; y: number; w: number; h: number };
export type SurfaceMode = 'light' | 'dark';

const MAX_SIDE = 800;
const LIGHT_INK: Rgb = [255, 255, 255];

const toLinear = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (r: number, g: number, b: number) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

/** ¿El fondo es claro? (luminancia relativa) */
export const isLightSurface = (c: Rgb) => lum(...c) > 0.4;

// ---------------------------------------------------------------- placa oscura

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
  if (lum(...bg) > 0.06) return null; // placa clara o de color: aquí no
  const far = (p: number) => Math.max(Math.abs(d[p * 4] - bg[0]), Math.abs(d[p * 4 + 1] - bg[1]), Math.abs(d[p * 4 + 2] - bg[2]));
  const dists = pts.map(far).sort((a, b) => a - b);
  const p90 = dists[Math.floor(dists.length * 0.9)];
  if (p90 > 40) return null; // la orilla no es lisa: foto, degradado
  return { bg, tol: Math.max(22, Math.min(48, p90 * 2 + 10)) };
}

/**
 * Quita la placa oscura del logo en `d` (RGBA, se modifica) sin cambiar sus
 * colores: lo blanco queda blanco, lo dorado dorado. Devuelve la caja del
 * contenido y el color de la placa, o null si el logo no es de placa oscura.
 */
export function liftDarkPlate(d: Uint8ClampedArray, w: number, h: number): { box: Box; plate: Rgb } | null {
  const found = darkPlate(d, w, h);
  if (!found) return null;
  const { bg, tol } = found;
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
  const around = (x: number, y: number, r: number, fn: (q: number) => void) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) fn(ny * w + nx);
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
      // Blanco/gris: queda blanco, con la opacidad de qué tan blanco era.
      const a = Math.max(0, Math.min(1, (tOf[p] - t0) / Math.max(0.05, 0.8 - t0)));
      d[o] = 255; d[o + 1] = 255; d[o + 2] = 255;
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
  const box = contentBox(d, w, h);
  return box ? { box, plate: bg } : null;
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
export function contentBox(d: Uint8ClampedArray, w: number, h: number): Box | null {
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

// ---------------------------------------------------------------- tinta que no se ve

/**
 * En un logo transparente, la tinta blanca/gris clara (barra clara) o negra/gris
 * oscura (barra oscura) que va directo sobre la barra no se vería: toma el color
 * `ink`. Solo los trazos que están sueltos sobre lo transparente (letras); lo
 * blanco que va dentro de algo de color (una estrella blanca en un círculo rojo)
 * se queda. `fondo` = el color que tenía el fondo del logo (para suavizar la
 * orilla). Devuelve cuántos píxeles cambió.
 */
export function recolorInk(d: Uint8ClampedArray, w: number, h: number, mode: SurfaceMode, ink: Rgb, fondo?: Rgb | null): number {
  const n = w * h;
  const luma = (o: number) => 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2];
  const chroma = (o: number) => Math.max(d[o], d[o + 1], d[o + 2]) - Math.min(d[o], d[o + 1], d[o + 2]);
  // Tinta: blanca/gris clara (barra clara) o negra/gris oscura (barra oscura). Un
  // color de marca se respeta. Solo en barra oscura, un color tan oscuro que casi
  // no se vería (verde o azul marino muy oscuro, contraste < 1.6 con negro) cuenta
  // como tinta. En barra clara no: el dorado tiene brillos casi blancos.
  const barL = lum(18, 18, 18);
  const faintOnDark = (o: number) => (lum(d[o], d[o + 1], d[o + 2]) + 0.05) / (barL + 0.05) < 1.6;
  const isInk = new Uint8Array(n);
  const grow: number[] = [];
  for (let p = 0; p < n; p++) {
    const o = p * 4;
    if (d[o + 3] < 40) continue;
    const neutral = chroma(o) <= 40;
    if (mode === 'light' ? neutral && luma(o) >= 175 : neutral ? luma(o) <= 80 : faintOnDark(o)) { isInk[p] = 1; grow.push(p); }
  }
  // Una letra gris que cae justo en el límite quedaba a pedazos: desde lo que sí es
  // tinta se crece por los grises pegados que todavía se ven poco en esa barra.
  const weak = (q: number) => {
    const o = q * 4;
    return d[o + 3] >= 40 && chroma(o) <= 40 && (mode === 'light' ? luma(o) >= 140 : luma(o) <= 120);
  };
  while (grow.length) {
    const p = grow.pop()!;
    const x = p % w;
    const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1];
    for (const q of nb) if (q >= 0 && !isInk[q] && weak(q)) { isInk[q] = 1; grow.push(q); }
  }
  // ¿Lo que rodea a la tinta la enmarca? Algo de color, o del tono contrario (negro
  // alrededor de blanco), sí. Lo transparente, la orilla suavizada y la mezcla de
  // la letra con el fondo que tenía el logo (el halo gris de un JPG) no: ahí se ve
  // la barra.
  // Sin saber de qué color era el fondo no se adivina la mezcla: un contorno negro
  // con su orilla gris alrededor de algo blanco sí enmarca (los ojos de una mascota).
  const from: Rgb = fondo ?? (mode === 'light' ? [0, 0, 0] : [255, 255, 255]);
  const bgL = 0.299 * from[0] + 0.587 * from[1] + 0.114 * from[2];
  const frames = (q: number, inkC: number[]) => {
    const o = q * 4;
    if (d[o + 3] < 200) return false;
    const v = [from[0] - inkC[0], from[1] - inkC[1], from[2] - inkC[2]];
    const len2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    if (fondo && len2 > 900) {
      const t = ((d[o] - inkC[0]) * v[0] + (d[o + 1] - inkC[1]) * v[1] + (d[o + 2] - inkC[2]) * v[2]) / len2;
      const r = Math.hypot(d[o] - inkC[0] - t * v[0], d[o + 1] - inkC[1] - t * v[1], d[o + 2] - inkC[2] - t * v[2]);
      if (r < 40 && t > 0.05 && t < 0.85) return false; // mezcla de letra y fondo
    }
    if (chroma(o) > 40) return true;
    return mode === 'light' ? luma(o) < 110 : luma(o) > 150;
  };
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  const comp = new Int32Array(n);
  let changed = 0;
  for (let start = 0; start < n; start++) {
    if (!isInk[start] || seen[start]) continue;
    let size = 0, sp = 0, edge = 0;
    const inkC = [0, 0, 0];
    const border: number[] = [];
    seen[start] = 1;
    stack[sp++] = start;
    while (sp > 0) {
      const p = stack[--sp];
      comp[size++] = p;
      inkC[0] += d[p * 4]; inkC[1] += d[p * 4 + 1]; inkC[2] += d[p * 4 + 2];
      const x = p % w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1];
      for (const q of nb) {
        if (q < 0) { edge++; continue; } // la orilla de la imagen: afuera está la barra
        if (isInk[q]) { if (!seen[q]) { seen[q] = 1; stack[sp++] = q; } continue; }
        border.push(q);
      }
    }
    if (size < 4) continue;
    inkC[0] /= size; inkC[1] /= size; inkC[2] /= size;
    let framed = 0;
    for (const q of border) if (frames(q, inkC)) framed++;
    const open = edge + border.length - framed;
    if (open < (open + framed) * 0.7) continue;
    const inkL = 0.299 * inkC[0] + 0.587 * inkC[1] + 0.114 * inkC[2];
    const ring: number[] = [];
    for (let i = 0; i < size; i++) {
      const p = comp[i];
      const o = p * 4;
      d[o] = ink[0]; d[o + 1] = ink[1]; d[o + 2] = ink[2];
      const x = p % w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, q = p + dy * w + dx;
        if (nx >= 0 && nx < w && q >= 0 && q < n && !isInk[q] && d[q * 4 + 3] > 0 && !frames(q, inkC)) ring.push(q);
      }
    }
    // La orilla suavizada toma el color nuevo; si era la mezcla de la letra con el
    // fondo que tenía, con la transparencia de qué tanto era letra.
    for (const q of ring) {
      const o = q * 4;
      if (d[o] === ink[0] && d[o + 1] === ink[1] && d[o + 2] === ink[2]) continue;
      if (d[o + 3] >= 200 && Math.abs(inkL - bgL) > 30) {
        const cover = Math.max(0, Math.min(1, (luma(o) - bgL) / (inkL - bgL)));
        d[o + 3] = Math.round(d[o + 3] * cover);
      }
      d[o] = ink[0]; d[o + 1] = ink[1]; d[o + 2] = ink[2];
    }
    changed += size;
  }
  return changed;
}

// ---------------------------------------------------------------- nota en el PNG

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const NOTE_KEY = 'toogo-fondo';
const hex = (c: Rgb) => c.map((v) => v.toString(16).padStart(2, '0')).join('');

/** Apunta dentro del PNG de qué color era el fondo que se le quitó al logo. */
export async function notePlate(png: Blob, plate: Rgb): Promise<Blob> {
  const bytes = new Uint8Array(await png.arrayBuffer());
  const isPng = bytes.length > 33 && bytes[0] === 0x89 && bytes[1] === 0x50 && String.fromCharCode(...bytes.subarray(12, 16)) === 'IHDR';
  if (!isPng) return png;
  const text = new TextEncoder().encode(`${NOTE_KEY}\0${hex(plate)}`);
  const chunk = new Uint8Array(12 + text.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, text.length);
  chunk.set(new TextEncoder().encode('tEXt'), 4);
  chunk.set(text, 8);
  view.setUint32(8 + text.length, crc32(chunk.subarray(4, 8 + text.length)));
  // Justo después de IHDR (firma 8 + IHDR 25 bytes).
  return new Blob([bytes.subarray(0, 33), chunk, bytes.subarray(33)], { type: 'image/png' });
}

/** El color de fondo apuntado por notePlate, si lo hay. */
export function readPlateNote(bytes: Uint8Array): Rgb | null {
  if (bytes.length < 33 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let o = 8; o + 8 <= bytes.length;) {
    const len = view.getUint32(o);
    const type = String.fromCharCode(...bytes.subarray(o + 4, o + 8));
    if (type === 'IDAT' || type === 'IEND') break;
    if (type === 'tEXt' && len < 200) {
      const s = String.fromCharCode(...bytes.subarray(o + 8, o + 8 + len));
      const m = s.match(new RegExp(`^${NOTE_KEY}\\0([0-9a-f]{6})$`));
      if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as Rgb;
    }
    o += 12 + len;
  }
  return null;
}

// ---------------------------------------------------------------- al mostrarlo

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

async function adapt(url: string, mode: SurfaceMode): Promise<string | null> {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) return null;
  const blob = await res.blob();
  if (/svg/i.test(blob.type) || /\.svg(\?|$)/i.test(url)) return null;
  const note = readPlateNote(new Uint8Array(await blob.arrayBuffer()));
  const img = await loadImage(blob);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih) return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * scale)), h = Math.max(1, Math.round(ih * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const d = data.data;

  // Logo de antes con su cuadro oscuro, sobre barra clara: se le quita el cuadro.
  let box: Box | null = null;
  let plate = note;
  if (mode === 'light') {
    const lifted = liftDarkPlate(d, w, h);
    if (lifted) { box = lifted.box; plate = lifted.plate; }
  }
  if (!box) {
    let transparent = false;
    for (let p = 3; p < d.length; p += 4 * 7) if (d[p] < 40) { transparent = true; break; }
    if (!transparent) return null; // logo con su fondo: se muestra tal cual
  }
  // La tinta que no se vería en esta barra toma el color del fondo que tenía el
  // logo. En barra clara, solo si se sabe que el logo venía sobre fondo oscuro (lo
  // blanco eran sus letras): en un logo transparente lo blanco suele ser parte del
  // dibujo (una hoja, los ojos de una mascota) y se ve blanco a propósito. En barra
  // oscura, la tinta negra suelta (letras) se vuelve del color del fondo claro que
  // tenía, o blanca.
  let recolored = 0;
  if (mode === 'light') {
    if (plate && lum(...plate) < 0.12) recolored = recolorInk(d, w, h, mode, plate, plate);
  } else {
    const lightPlate = plate && lum(...plate) > 0.5 ? plate : null;
    recolored = recolorInk(d, w, h, mode, lightPlate ?? LIGHT_INK, lightPlate);
  }
  if (!box && !recolored) return null;
  const b = box ?? { x: 0, y: 0, w, h }; // solo cambió de color: mismo tamaño que antes
  ctx.putImageData(data, 0, 0);
  const out = document.createElement('canvas');
  out.width = b.w;
  out.height = b.h;
  out.getContext('2d')!.drawImage(canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  const png = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
  return png && png.size > 0 ? URL.createObjectURL(png) : null;
}

const cache = new Map<string, Promise<string | null>>();
const done = new Map<string, string | null>();

/** El resultado si ya se calculó (undefined si no): para no esconder el logo otra vez al cambiar de página. */
export const peekLogoForSurface = (url: string, mode: SurfaceMode): string | null | undefined => done.get(`${mode}|${url}`);

/**
 * Versión del logo para una barra clara u oscura (URL de objeto), o null si se
 * muestra tal cual. Se calcula una vez por logo y tipo de barra.
 */
export function logoForSurface(url: string, mode: SurfaceMode): Promise<string | null> {
  const key = `${mode}|${url}`;
  let p = cache.get(key);
  if (!p) {
    p = typeof document === 'undefined'
      ? Promise.resolve(null)
      : adapt(url, mode).catch(() => null); // imagen que no se deja leer: se muestra la original
    p.then((r) => done.set(key, r));
    cache.set(key, p);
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
