/**
 * Convierte a JPEG las imágenes que genera Gemini antes de subirlas a Storage.
 *
 * Gemini devuelve PNG de 1-2.5 MB (1024 px aprox.) y en la tienda esas fotos
 * tardaban en cargar; en JPEG quedan en ~150-250 KB, misma resolución.
 *
 * - Sin dependencias a propósito: nada que descargar al arrancar la función, así
 *   que no puede tumbar el bot de WhatsApp. Usa solo DecompressionStream (estándar
 *   en Deno) más un decodificador PNG y un codificador JPEG (baseline, 4:2:0)
 *   escritos aquí.
 * - Nunca lanza: ante cualquier problema (PNG entrelazado, formato raro, error)
 *   devuelve la imagen original sin tocar y la función sube el PNG como antes.
 * - Un PNG con transparencia se queda en PNG, para no ponerle fondo.
 * - Si ya es JPEG, pesa menos de 150 KB o el JPEG no ahorra al menos 15 %, se
 *   queda la original.
 * - Las imágenes de más de MAX_PIXELS se dejan como vienen: el codificador
 *   corre en el mismo hilo y Supabase corta la función a los 2 s de CPU.
 *
 * Mismas reglas que src/utils/compressImage.ts (fotos subidas desde el panel) y
 * que el script local scripts/optimize-product-images.mjs (fotos ya subidas).
 */

const JPEG_QUALITY = 78;
const SKIP_BELOW_BYTES = 150 * 1024;
const MIN_SAVINGS = 0.15;
/** 2048 x 2048. Gemini 2.5 Flash Image entrega ~1 MP. */
const MAX_PIXELS = 2048 * 2048;

export type OptimizedImage = {
  bytes: Uint8Array;
  mimeType: string;
  /** Extensión para el nombre del archivo: 'jpg' o 'png'. */
  ext: string;
};

const extFor = (mimeType: string) => (mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png');

/**
 * @param maxDim lado mayor máximo en px (1200 fotos de producto, 1920 banners).
 * @param opts.trimBands recorta franjas lisas (blancas o negras) arriba/abajo y a
 *   los lados. Gemini a veces entrega el banner "16:9" dentro de un cuadrado con
 *   franjas blancas, y en la tienda se veía una tira de foto en medio del hero.
 * @param opts.aspect ancho/alto que debe tener la foto (la del diseño de la
 *   tienda). Si Gemini no la respetó, se recorta al centro hasta tenerla.
 */
export async function optimizeGeneratedImage(
  bytes: Uint8Array,
  mimeType: string,
  maxDim: number,
  opts: { trimBands?: boolean; aspect?: number } = {},
): Promise<OptimizedImage> {
  const original: OptimizedImage = { bytes, mimeType, ext: extFor(mimeType) };
  try {
    const shape = !!opts.trimBands || !!opts.aspect;
    if (!isPng(bytes) || (bytes.length < SKIP_BELOW_BYTES && !shape)) return original;

    const started = performance.now();
    const png = await decodePng(bytes);
    if (!png) return original; // transparente o muy grande

    let { width, height, rgb } = png;
    let trimmed = false;
    if (opts.trimBands) {
      const box = findBands(rgb, width, height);
      if (box) {
        rgb = cropRgb(rgb, width, box);
        console.log(`[optimizeGeneratedImage] Franjas recortadas: ${width}x${height} -> ${box.w}x${box.h}`);
        width = box.w;
        height = box.h;
        trimmed = true;
      }
    }
    if (opts.aspect && opts.aspect > 0) {
      const box = centerBox(width, height, opts.aspect);
      if (box) {
        rgb = cropRgb(rgb, width, box);
        console.log(`[optimizeGeneratedImage] Proporción ajustada: ${width}x${height} -> ${box.w}x${box.h}`);
        width = box.w;
        height = box.h;
        trimmed = true;
      }
    }
    const scale = Math.min(1, maxDim / Math.max(width, height));
    if (scale < 1) {
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      rgb = resizeRgb(rgb, width, height, w, h);
      width = w;
      height = h;
    }

    const jpeg = encodeJpeg(rgb, width, height, JPEG_QUALITY);
    if (!trimmed && jpeg.length > bytes.length * (1 - MIN_SAVINGS)) return original;

    console.log(
      `[optimizeGeneratedImage] PNG ${png.width}x${png.height} ${kb(bytes.length)} -> JPEG ${width}x${height} ${kb(jpeg.length)} en ${Math.round(performance.now() - started)} ms`,
    );
    return { bytes: jpeg, mimeType: 'image/jpeg', ext: 'jpg' };
  } catch (err) {
    console.warn('[optimizeGeneratedImage] No se pudo convertir, se sube la original:', err);
    return original;
  }
}

const kb = (n: number) => `${Math.round(n / 1024)} KB`;

// ---------------------------------------------------------------------------
// PNG
// ---------------------------------------------------------------------------

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const isPng = (b: Uint8Array) => b.length > 8 && PNG_SIGNATURE.every((v, i) => b[i] === v);

type DecodedPng = { width: number; height: number; rgb: Uint8Array };

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Devuelve los píxeles en RGB (3 bytes por píxel), o null si la imagen tiene
 * transparencia o pasa de MAX_PIXELS. Lanza si el PNG no es de un tipo soportado.
 */
async function decodePng(bytes: Uint8Array): Promise<DecodedPng | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = -1, interlace = 0;
  let palette: Uint8Array | null = null;
  let hasTrns = false;
  const idat: Uint8Array[] = [];
  let idatLength = 0;

  while (pos + 8 <= bytes.length) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const start = pos + 8;
    const end = start + length;
    if (end > bytes.length) throw new Error('PNG truncado');

    if (type === 'IHDR') {
      width = view.getUint32(start);
      height = view.getUint32(start + 4);
      bitDepth = bytes[start + 8];
      colorType = bytes[start + 9];
      interlace = bytes[start + 12];
    } else if (type === 'PLTE') {
      palette = bytes.subarray(start, end);
    } else if (type === 'tRNS') {
      // Paleta: alfa por color (transparente si alguno < 255). Gris/RGB: un
      // color marcado como transparente.
      hasTrns = colorType === 3 ? bytes.subarray(start, end).some((a) => a < 255) : true;
    } else if (type === 'IDAT') {
      idat.push(bytes.subarray(start, end));
      idatLength += length;
    } else if (type === 'IEND') {
      break;
    }
    pos = end + 4; // + CRC
  }

  if (!width || !height) throw new Error('PNG sin IHDR');
  if (width * height > MAX_PIXELS) return null;
  if (hasTrns) return null;
  if (interlace !== 0) throw new Error('PNG entrelazado no soportado');

  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[colorType];
  if (!channels) throw new Error(`PNG tipo de color ${colorType} no soportado`);
  const validDepth = colorType === 3
    ? [1, 2, 4, 8].includes(bitDepth)
    : colorType === 0
      ? [1, 2, 4, 8, 16].includes(bitDepth)
      : [8, 16].includes(bitDepth);
  if (!validDepth) throw new Error(`PNG profundidad ${bitDepth} no soportada`);
  if (colorType === 3 && !palette) throw new Error('PNG con paleta sin PLTE');

  const compressed = new Uint8Array(idatLength);
  let off = 0;
  for (const chunk of idat) {
    compressed.set(chunk, off);
    off += chunk.length;
  }
  const raw = await inflate(compressed);

  const bitsPerPixel = channels * bitDepth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const bpp = Math.max(1, bitsPerPixel >> 3);
  if (raw.length < height * (stride + 1)) throw new Error('PNG con datos incompletos');

  unfilter(raw, height, stride, bpp);

  const rgb = new Uint8Array(width * height * 3);
  const bytesPerSample = bitDepth === 16 ? 2 : 1;
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1) + 1;
    let o = y * width * 3;
    if (bitDepth < 8) {
      // Gris o paleta con 1, 2 o 4 bits por píxel.
      const mask = (1 << bitDepth) - 1;
      const grayScale = 255 / mask;
      for (let x = 0; x < width; x++) {
        const bit = x * bitDepth;
        const v = (raw[row + (bit >> 3)] >> (8 - bitDepth - (bit & 7))) & mask;
        if (colorType === 3) {
          const p = v * 3;
          if (p + 2 >= palette!.length) throw new Error('PNG índice fuera de la paleta');
          rgb[o++] = palette![p];
          rgb[o++] = palette![p + 1];
          rgb[o++] = palette![p + 2];
        } else {
          const g = Math.round(v * grayScale);
          rgb[o++] = g;
          rgb[o++] = g;
          rgb[o++] = g;
        }
      }
      continue;
    }
    // 8 o 16 bits por muestra: en 16 bits basta el byte alto.
    const step = channels * bytesPerSample;
    for (let x = 0, i = row; x < width; x++, i += step) {
      if (colorType === 2) {
        rgb[o++] = raw[i];
        rgb[o++] = raw[i + bytesPerSample];
        rgb[o++] = raw[i + 2 * bytesPerSample];
      } else if (colorType === 6) {
        if (raw[i + 3 * bytesPerSample] !== 255 || (bytesPerSample === 2 && raw[i + 7] !== 255)) return null;
        rgb[o++] = raw[i];
        rgb[o++] = raw[i + bytesPerSample];
        rgb[o++] = raw[i + 2 * bytesPerSample];
      } else if (colorType === 0) {
        rgb[o++] = raw[i];
        rgb[o++] = raw[i];
        rgb[o++] = raw[i];
      } else if (colorType === 4) {
        if (raw[i + bytesPerSample] !== 255 || (bytesPerSample === 2 && raw[i + 3] !== 255)) return null;
        rgb[o++] = raw[i];
        rgb[o++] = raw[i];
        rgb[o++] = raw[i];
      } else {
        const p = raw[i] * 3;
        if (p + 2 >= palette!.length) throw new Error('PNG índice fuera de la paleta');
        rgb[o++] = palette![p];
        rgb[o++] = palette![p + 1];
        rgb[o++] = palette![p + 2];
      }
    }
  }
  return { width, height, rgb };
}

/** Deshace los filtros de cada fila en el mismo buffer (byte de filtro + fila). */
function unfilter(raw: Uint8Array, height: number, stride: number, bpp: number) {
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const cur = rowStart + 1;
    const prev = cur - (stride + 1); // fila anterior ya sin filtro (no se usa si y === 0)
    switch (filter) {
      case 0:
        break;
      case 1:
        for (let i = bpp; i < stride; i++) raw[cur + i] = (raw[cur + i] + raw[cur + i - bpp]) & 0xff;
        break;
      case 2:
        if (y > 0) for (let i = 0; i < stride; i++) raw[cur + i] = (raw[cur + i] + raw[prev + i]) & 0xff;
        break;
      case 3:
        for (let i = 0; i < stride; i++) {
          const left = i >= bpp ? raw[cur + i - bpp] : 0;
          const up = y > 0 ? raw[prev + i] : 0;
          raw[cur + i] = (raw[cur + i] + ((left + up) >> 1)) & 0xff;
        }
        break;
      case 4:
        for (let i = 0; i < stride; i++) {
          const a = i >= bpp ? raw[cur + i - bpp] : 0;
          const b = y > 0 ? raw[prev + i] : 0;
          const c = i >= bpp && y > 0 ? raw[prev + i - bpp] : 0;
          const p = a + b - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          raw[cur + i] = (raw[cur + i] + pred) & 0xff;
        }
        break;
      default:
        throw new Error(`PNG filtro ${filter} inválido`);
    }
  }
}

// ---------------------------------------------------------------------------
// Reducción (promedio por área: cada píxel nuevo promedia los que cubre)
// ---------------------------------------------------------------------------

function areaWeights(src: number, dst: number) {
  const ratio = src / dst;
  const index: number[][] = [];
  const weight: number[][] = [];
  for (let d = 0; d < dst; d++) {
    const from = d * ratio;
    const to = Math.min(src, (d + 1) * ratio);
    const idx: number[] = [];
    const wts: number[] = [];
    for (let s = Math.floor(from); s < Math.ceil(to); s++) {
      const w = Math.min(to, s + 1) - Math.max(from, s);
      if (w > 1e-9) {
        idx.push(s);
        wts.push(w / (to - from));
      }
    }
    index.push(idx);
    weight.push(wts);
  }
  return { index, weight };
}

function resizeRgb(src: Uint8Array, w: number, h: number, nw: number, nh: number): Uint8Array {
  // Horizontal: w x h -> nw x h
  const cols = areaWeights(w, nw);
  const tmp = new Float32Array(nw * h * 3);
  for (let y = 0; y < h; y++) {
    const srcRow = y * w * 3;
    const dstRow = y * nw * 3;
    for (let x = 0; x < nw; x++) {
      const idx = cols.index[x], wts = cols.weight[x];
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < idx.length; k++) {
        const p = srcRow + idx[k] * 3, wt = wts[k];
        r += src[p] * wt;
        g += src[p + 1] * wt;
        b += src[p + 2] * wt;
      }
      const d = dstRow + x * 3;
      tmp[d] = r;
      tmp[d + 1] = g;
      tmp[d + 2] = b;
    }
  }
  // Vertical: nw x h -> nw x nh
  const rows = areaWeights(h, nh);
  const out = new Uint8Array(nw * nh * 3);
  const line = nw * 3;
  for (let y = 0; y < nh; y++) {
    const idx = rows.index[y], wts = rows.weight[y];
    const dstRow = y * line;
    for (let i = 0; i < line; i++) {
      let v = 0;
      for (let k = 0; k < idx.length; k++) v += tmp[idx[k] * line + i] * wts[k];
      out[dstRow + i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// JPEG baseline (JFIF, Huffman estándar del Anexo K, submuestreo 4:2:0)
// ---------------------------------------------------------------------------

// Posición en zigzag -> índice natural (fila * 8 + columna).
const NATURAL_ORDER = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5,
  12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

// Tablas de cuantización del Anexo K, en orden natural.
const LUMA_QT = [
  16, 11, 10, 16, 24, 40, 51, 61,
  12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56,
  14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77,
  24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
];
const CHROMA_QT = [
  17, 18, 24, 47, 99, 99, 99, 99,
  18, 21, 26, 66, 99, 99, 99, 99,
  24, 26, 56, 99, 99, 99, 99, 99,
  47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
];

// Tablas Huffman estándar (Anexo K.3): cuántos códigos hay de cada largo 1..16 y sus símbolos.
const DC_LUMA_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_LUMA_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const DC_CHROMA_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const DC_CHROMA_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_LUMA_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const AC_LUMA_VALS = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
  0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
  0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
  0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
  0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
  0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
  0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];
const AC_CHROMA_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const AC_CHROMA_VALS = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
  0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0,
  0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
  0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
  0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
  0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3,
  0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];

type HuffTable = { code: Int32Array; size: Int32Array };

function buildHuffTable(bits: number[], vals: number[]): HuffTable {
  const code = new Int32Array(256);
  const size = new Int32Array(256);
  let c = 0, k = 0;
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < bits[len - 1]; i++) {
      const sym = vals[k++];
      code[sym] = c++;
      size[sym] = len;
    }
    c <<= 1;
  }
  return { code, size };
}

const DC_LUMA = buildHuffTable(DC_LUMA_BITS, DC_LUMA_VALS);
const AC_LUMA = buildHuffTable(AC_LUMA_BITS, AC_LUMA_VALS);
const DC_CHROMA = buildHuffTable(DC_CHROMA_BITS, DC_CHROMA_VALS);
const AC_CHROMA = buildHuffTable(AC_CHROMA_BITS, AC_CHROMA_VALS);

// Factores de escala de la DCT rápida (AAN), plegados en los divisores de cuantización.
const AAN_SCALE = [1.0, 1.387039845, 1.306562965, 1.175875602, 1.0, 0.785694958, 0.5411961, 0.275899379];

function scaledQuantTable(base: number[], quality: number) {
  const q = Math.max(1, Math.min(100, quality));
  const factor = q < 50 ? 5000 / q : 200 - 2 * q;
  const table = base.map((v) => Math.max(1, Math.min(255, Math.floor((v * factor + 50) / 100))));
  const divisors = new Float32Array(64);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const i = row * 8 + col;
      divisors[i] = 1 / (table[i] * AAN_SCALE[row] * AAN_SCALE[col] * 8);
    }
  }
  return { table, divisors };
}

class ByteWriter {
  buf: Uint8Array;
  len = 0;
  constructor(capacity: number) {
    this.buf = new Uint8Array(Math.max(1024, capacity));
  }
  byte(v: number) {
    if (this.len === this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    this.buf[this.len++] = v;
  }
  word(v: number) {
    this.byte((v >> 8) & 0xff);
    this.byte(v & 0xff);
  }
  bytes(arr: ArrayLike<number>) {
    for (let i = 0; i < arr.length; i++) this.byte(arr[i]);
  }
  result() {
    return this.buf.slice(0, this.len);
  }
}

/** DCT 8x8 en el mismo arreglo (AAN, como jfdctflt.c de libjpeg) y cuantización. */
function fdctQuantize(data: Float32Array, divisors: Float32Array, out: Int32Array) {
  for (let pass = 0; pass < 2; pass++) {
    const step = pass === 0 ? 1 : 8; // filas, luego columnas
    const next = pass === 0 ? 8 : 1;
    for (let line = 0; line < 8; line++) {
      const o = line * next;
      const d0 = data[o], d1 = data[o + step], d2 = data[o + 2 * step], d3 = data[o + 3 * step];
      const d4 = data[o + 4 * step], d5 = data[o + 5 * step], d6 = data[o + 6 * step], d7 = data[o + 7 * step];

      const tmp0 = d0 + d7, tmp7 = d0 - d7;
      const tmp1 = d1 + d6, tmp6 = d1 - d6;
      const tmp2 = d2 + d5, tmp5 = d2 - d5;
      const tmp3 = d3 + d4, tmp4 = d3 - d4;

      // Parte par
      let tmp10 = tmp0 + tmp3;
      const tmp13 = tmp0 - tmp3;
      let tmp11 = tmp1 + tmp2;
      let tmp12 = tmp1 - tmp2;
      data[o] = tmp10 + tmp11;
      data[o + 4 * step] = tmp10 - tmp11;
      const z1 = (tmp12 + tmp13) * 0.707106781;
      data[o + 2 * step] = tmp13 + z1;
      data[o + 6 * step] = tmp13 - z1;

      // Parte impar
      tmp10 = tmp4 + tmp5;
      tmp11 = tmp5 + tmp6;
      tmp12 = tmp6 + tmp7;
      const z5 = (tmp10 - tmp12) * 0.382683433;
      const z2 = 0.5411961 * tmp10 + z5;
      const z4 = 1.306562965 * tmp12 + z5;
      const z3 = tmp11 * 0.707106781;
      const z11 = tmp7 + z3;
      const z13 = tmp7 - z3;
      data[o + 5 * step] = z13 + z2;
      data[o + 3 * step] = z13 - z2;
      data[o + step] = z11 + z4;
      data[o + 7 * step] = z11 - z4;
    }
  }
  for (let i = 0; i < 64; i++) {
    const v = data[i] * divisors[i];
    out[i] = v > 0 ? (v + 0.5) | 0 : (v - 0.5) | 0;
  }
}

function encodeJpeg(rgb: Uint8Array, width: number, height: number, quality: number): Uint8Array {
  const luma = scaledQuantTable(LUMA_QT, quality);
  const chroma = scaledQuantTable(CHROMA_QT, quality);
  const out = new ByteWriter(Math.ceil(width * height * 0.5));

  // Encabezados: SOI, APP0 (JFIF), DQT, SOF0, DHT, SOS
  out.word(0xffd8);
  out.word(0xffe0);
  out.word(16);
  out.bytes([0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);

  out.word(0xffdb);
  out.word(2 + 2 * 65);
  out.byte(0);
  for (let k = 0; k < 64; k++) out.byte(luma.table[NATURAL_ORDER[k]]);
  out.byte(1);
  for (let k = 0; k < 64; k++) out.byte(chroma.table[NATURAL_ORDER[k]]);

  out.word(0xffc0);
  out.word(17);
  out.byte(8);
  out.word(height);
  out.word(width);
  out.byte(3);
  out.bytes([1, 0x22, 0]); // Y: 2x2, tabla 0
  out.bytes([2, 0x11, 1]); // Cb: 1x1, tabla 1
  out.bytes([3, 0x11, 1]); // Cr: 1x1, tabla 1

  const tables: [number, number[], number[]][] = [
    [0x00, DC_LUMA_BITS, DC_LUMA_VALS],
    [0x10, AC_LUMA_BITS, AC_LUMA_VALS],
    [0x01, DC_CHROMA_BITS, DC_CHROMA_VALS],
    [0x11, AC_CHROMA_BITS, AC_CHROMA_VALS],
  ];
  out.word(0xffc4);
  out.word(2 + tables.reduce((n, [, , vals]) => n + 17 + vals.length, 0));
  for (const [id, bits, vals] of tables) {
    out.byte(id);
    out.bytes(bits);
    out.bytes(vals);
  }

  out.word(0xffda);
  out.word(12);
  out.byte(3);
  out.bytes([1, 0x00, 2, 0x11, 3, 0x11]);
  out.bytes([0, 63, 0]);

  // Datos comprimidos
  let bitBuf = 0, bitCnt = 0;
  const writeBits = (value: number, size: number) => {
    bitBuf = (bitBuf << size) | (value & ((1 << size) - 1));
    bitCnt += size;
    while (bitCnt >= 8) {
      const b = (bitBuf >> (bitCnt - 8)) & 0xff;
      out.byte(b);
      if (b === 0xff) out.byte(0); // relleno obligatorio tras 0xFF
      bitCnt -= 8;
    }
    bitBuf &= (1 << bitCnt) - 1;
  };

  const coef = new Int32Array(64);
  const encodeBlock = (block: Float32Array, divisors: Float32Array, prevDc: number, dc: HuffTable, ac: HuffTable) => {
    fdctQuantize(block, divisors, coef);
    const diff = coef[0] - prevDc;
    if (diff === 0) {
      writeBits(dc.code[0], dc.size[0]);
    } else {
      const s = magnitude(diff);
      writeBits(dc.code[s], dc.size[s]);
      writeBits(diff < 0 ? diff + (1 << s) - 1 : diff, s);
    }
    let run = 0;
    for (let k = 1; k < 64; k++) {
      const v = coef[NATURAL_ORDER[k]];
      if (v === 0) {
        run++;
        continue;
      }
      while (run > 15) {
        writeBits(ac.code[0xf0], ac.size[0xf0]);
        run -= 16;
      }
      const s = magnitude(v);
      const sym = (run << 4) | s;
      writeBits(ac.code[sym], ac.size[sym]);
      writeBits(v < 0 ? v + (1 << s) - 1 : v, s);
      run = 0;
    }
    if (run > 0) writeBits(ac.code[0x00], ac.size[0x00]); // fin de bloque
    return coef[0];
  };

  const yBlocks = [new Float32Array(64), new Float32Array(64), new Float32Array(64), new Float32Array(64)];
  const cbBlock = new Float32Array(64);
  const crBlock = new Float32Array(64);
  let dcY = 0, dcCb = 0, dcCr = 0;

  for (let my = 0; my < height; my += 16) {
    for (let mx = 0; mx < width; mx += 16) {
      cbBlock.fill(0);
      crBlock.fill(0);
      for (let yy = 0; yy < 16; yy++) {
        const sy = Math.min(my + yy, height - 1); // bordes: se repite la última fila/columna
        for (let xx = 0; xx < 16; xx++) {
          const sx = Math.min(mx + xx, width - 1);
          const p = (sy * width + sx) * 3;
          const r = rgb[p], g = rgb[p + 1], b = rgb[p + 2];
          yBlocks[((yy >> 3) << 1) | (xx >> 3)][((yy & 7) << 3) | (xx & 7)] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
          const c = ((yy >> 1) << 3) | (xx >> 1);
          cbBlock[c] += 0.25 * (-0.168736 * r - 0.331264 * g + 0.5 * b);
          crBlock[c] += 0.25 * (0.5 * r - 0.418688 * g - 0.081312 * b);
        }
      }
      for (let i = 0; i < 4; i++) dcY = encodeBlock(yBlocks[i], luma.divisors, dcY, DC_LUMA, AC_LUMA);
      dcCb = encodeBlock(cbBlock, chroma.divisors, dcCb, DC_CHROMA, AC_CHROMA);
      dcCr = encodeBlock(crBlock, chroma.divisors, dcCr, DC_CHROMA, AC_CHROMA);
    }
  }

  if (bitCnt > 0) writeBits((1 << (8 - bitCnt)) - 1, 8 - bitCnt); // completar el último byte con unos
  out.word(0xffd9);
  return out.result();
}

/** Cuántos bits ocupa |v| (la "categoría" del valor en JPEG). */
function magnitude(v: number) {
  let a = v < 0 ? -v : v;
  let s = 0;
  while (a) {
    s++;
    a >>= 1;
  }
  return s;
}

// ---------------------------------------------------------------------------
// Franjas lisas (letterbox) en banners
// ---------------------------------------------------------------------------

type Box = { x: number; y: number; w: number; h: number };

/** Fila/columna lisa y casi blanca o casi negra (no un cielo con degradado). */
function lineIsBand(rgb: Uint8Array, start: number, step: number, count: number): boolean {
  let r = 0, g = 0, b = 0, n = 0;
  const every = Math.max(1, Math.floor(count / 128));
  for (let i = 0; i < count; i += every, n++) {
    const o = start + i * step;
    r += rgb[o]; g += rgb[o + 1]; b += rgb[o + 2];
  }
  r /= n; g /= n; b /= n;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum < 236 && lum > 18) return false;
  for (let i = 0; i < count; i += every) {
    const o = start + i * step;
    if (Math.abs(rgb[o] - r) > 14 || Math.abs(rgb[o + 1] - g) > 14 || Math.abs(rgb[o + 2] - b) > 14) return false;
  }
  return true;
}

function findBands(rgb: Uint8Array, w: number, h: number): Box | null {
  const row = (y: number) => lineIsBand(rgb, y * w * 3, 3, w);
  const col = (x: number) => lineIsBand(rgb, x * 3, w * 3, h);
  let top = 0, bottom = h, left = 0, right = w;
  while (top < h * 0.35 && row(top)) top++;
  while (bottom > h * 0.65 && row(bottom - 1)) bottom--;
  while (left < w * 0.35 && col(left)) left++;
  while (right > w * 0.65 && col(right - 1)) right--;
  const cutV = top + (h - bottom);
  const cutH = left + (w - right);
  // Solo si hay franjas de verdad (>= 4 % del alto o ancho); 2 px de margen
  // extra para no dejar la línea de transición clara.
  if (cutV < h * 0.04 && cutH < w * 0.04) return null;
  if (cutV >= h * 0.04) { top = Math.min(top + 2, bottom - 1); bottom = Math.max(bottom - 2, top + 1); } else { top = 0; bottom = h; }
  if (cutH >= w * 0.04) { left = Math.min(left + 2, right - 1); right = Math.max(right - 2, left + 1); } else { left = 0; right = w; }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Recorte al centro con la proporción pedida; null si ya la tiene (±3 %). */
export function centerBox(w: number, h: number, aspect: number): Box | null {
  const now = w / h;
  if (Math.abs(now - aspect) / aspect <= 0.03) return null;
  if (now > aspect) {
    const cw = Math.max(1, Math.round(h * aspect));
    return { x: Math.floor((w - cw) / 2), y: 0, w: cw, h };
  }
  const ch = Math.max(1, Math.round(w / aspect));
  return { x: 0, y: Math.floor((h - ch) / 2), w, h: ch };
}

function cropRgb(rgb: Uint8Array, w: number, box: Box): Uint8Array {
  const out = new Uint8Array(box.w * box.h * 3);
  for (let y = 0; y < box.h; y++) {
    const from = ((box.y + y) * w + box.x) * 3;
    out.set(rgb.subarray(from, from + box.w * 3), y * box.w * 3);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Logo con fondo transparente
// ---------------------------------------------------------------------------

/**
 * Gemini no entrega transparencia: el logo llega con fondo blanco liso y en la
 * tienda se veía un cuadro blanco sobre navbars y pies de color. Aquí se quita
 * el fondo que toca los bordes (relleno por inundación, así el blanco dentro del
 * dibujo se respeta), se suaviza el borde y se recorta al contenido.
 * Nunca lanza: ante cualquier duda devuelve la imagen original.
 */
export async function makeTransparentLogo(bytes: Uint8Array, mimeType: string): Promise<OptimizedImage> {
  const original: OptimizedImage = { bytes, mimeType, ext: extFor(mimeType) };
  try {
    if (!isPng(bytes)) return original;
    const started = performance.now();
    const png = await decodePng(bytes);
    if (!png) return original; // ya trae transparencia (o es enorme)
    const { width: w, height: h, rgb } = png;
    const rgba = logoAlpha(rgb, w, h);
    if (!rgba) return original;
    const box = alphaBox(rgba, w, h);
    if (!box) return original;
    const cropped = new Uint8Array(box.w * box.h * 4);
    for (let y = 0; y < box.h; y++) {
      const from = ((box.y + y) * w + box.x) * 4;
      cropped.set(rgba.subarray(from, from + box.w * 4), y * box.w * 4);
    }
    const out = await encodePngRgba(cropped, box.w, box.h);
    console.log(
      `[makeTransparentLogo] ${w}x${h} ${kb(bytes.length)} -> PNG transparente ${box.w}x${box.h} ${kb(out.length)} en ${Math.round(performance.now() - started)} ms`,
    );
    return { bytes: out, mimeType: 'image/png', ext: 'png' };
  } catch (err) {
    console.warn('[makeTransparentLogo] No se pudo quitar el fondo, se sube el original:', err);
    return original;
  }
}

/** Distancia por canal (la mayor de las tres). */
const dist = (rgb: Uint8Array, o: number, bg: number[]) =>
  Math.max(Math.abs(rgb[o] - bg[0]), Math.abs(rgb[o + 1] - bg[1]), Math.abs(rgb[o + 2] - bg[2]));

const BG_TOLERANCE = 30; // ruido del fondo "blanco" de Gemini
const EDGE_SOFT = 120; // hasta aquí el borde se vuelve semitransparente

function logoAlpha(rgb: Uint8Array, w: number, h: number): Uint8Array | null {
  // Fondo = promedio de las 4 esquinas, solo si son parecidas y claras.
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((p) => p * 3);
  const bg = [0, 1, 2].map((c) => Math.round(corners.reduce((s, o) => s + rgb[o + c], 0) / 4));
  if (corners.some((o) => dist(rgb, o, bg) > 24)) return null;
  // Solo fondo blanco o casi blanco y sin color (lo que se le pide a Gemini).
  if (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2] < 228) return null;
  if (Math.max(...bg) - Math.min(...bg) > 18) return null;

  const n = w * h;
  const isBg = new Uint8Array(n);
  const stack = new Int32Array(n);
  let sp = 0;
  const push = (p: number) => {
    if (!isBg[p] && dist(rgb, p * 3, bg) <= BG_TOLERANCE) { isBg[p] = 1; stack[sp++] = p; }
  };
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

  // Huecos encerrados del color del fondo (el ojo de la "a", "b", "o"...): si
  // son chicos también son fondo. Las zonas blancas grandes (relleno de una
  // figura) se quedan, porque son parte del dibujo.
  const seen = new Uint8Array(n);
  const comp = new Int32Array(n);
  const maxHole = Math.round(n * 0.004);
  for (let start = 0; start < n; start++) {
    if (isBg[start] || seen[start] || dist(rgb, start * 3, bg) > BG_TOLERANCE) continue;
    let size = 0;
    sp = 0;
    seen[start] = 1;
    stack[sp++] = start;
    while (sp > 0) {
      const p = stack[--sp];
      comp[size++] = p;
      const x = p % w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1];
      for (const q of nb) {
        if (q >= 0 && !seen[q] && !isBg[q] && dist(rgb, q * 3, bg) <= BG_TOLERANCE) { seen[q] = 1; stack[sp++] = q; }
      }
    }
    if (size <= maxHole) for (let i = 0; i < size; i++) isBg[comp[i]] = 1;
  }

  let bgCount = 0;
  for (let p = 0; p < n; p++) bgCount += isBg[p];
  if (bgCount < n * 0.05 || bgCount > n * 0.995) return null; // sin fondo claro, o imagen vacía

  const out = new Uint8Array(n * 4);
  for (let p = 0; p < n; p++) {
    const o3 = p * 3, o4 = p * 4;
    if (isBg[p]) continue; // alfa 0
    let a = 255;
    const x = p % w;
    const touchesBg = (x > 0 && isBg[p - 1]) || (x < w - 1 && isBg[p + 1]) || (p >= w && isBg[p - w]) || (p < n - w && isBg[p + w]);
    if (touchesBg) {
      const d = dist(rgb, o3, bg);
      if (d < EDGE_SOFT) a = Math.max(0, Math.min(255, Math.round(((d - BG_TOLERANCE) / (EDGE_SOFT - BG_TOLERANCE)) * 255)));
    }
    if (a === 0) continue;
    const k = a / 255;
    for (let c = 0; c < 3; c++) {
      // Quita la mezcla con el fondo para que el borde no quede con halo blanco.
      out[o4 + c] = a === 255 ? rgb[o3 + c] : Math.max(0, Math.min(255, Math.round(bg[c] + (rgb[o3 + c] - bg[c]) / k)));
    }
    out[o4 + 3] = a;
  }
  return out;
}

/** Caja del contenido visible con un margen del 4 %. */
function alphaBox(rgba: Uint8Array, w: number, h: number): Box | null {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.04);
  const x = Math.max(0, minX - pad), y = Math.max(0, minY - pad);
  return { x, y, w: Math.min(w, maxX + pad + 1) - x, h: Math.min(h, maxY + pad + 1) - y };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(parts: Uint8Array[]): number {
  let c = 0xffffffff;
  for (const part of parts) for (let i = 0; i < part.length; i++) c = CRC_TABLE[(c ^ part[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function deflateZlib(data: Uint8Array): Promise<Uint8Array> {
  // 'deflate' = formato zlib (cabecera + adler32), justo lo que pide IDAT.
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** PNG RGBA de 8 bits con filtro Sub en cada fila. */
async function encodePngRgba(rgba: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const stride = w * 4;
  const raw = new Uint8Array(h * (stride + 1));
  for (let y = 0; y < h; y++) {
    const src = y * stride;
    const dst = y * (stride + 1);
    raw[dst] = 1; // Sub
    for (let i = 0; i < stride; i++) raw[dst + 1 + i] = (rgba[src + i] - (i >= 4 ? rgba[src + i - 4] : 0)) & 0xff;
  }
  const idat = await deflateZlib(raw);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA, deflate, filtro estándar, sin entrelazado
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    const t = new Uint8Array([...type].map((ch) => ch.charCodeAt(0)));
    out.set(t, 4);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32([t, data]));
    return out;
  };
  const parts = [new Uint8Array(PNG_SIGNATURE), chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}

/** Solo para pruebas. */
export const __test = { decodePng, encodeJpeg, resizeRgb, findBands, logoAlpha, encodePngRgba };
