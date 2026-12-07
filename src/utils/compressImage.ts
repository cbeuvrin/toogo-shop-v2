/**
 * Reduce una foto de producto antes de subirla a Storage.
 *
 * Las fotos salen del celular a 3000-4000 px y 2-5 MB, y en la tienda se ven a
 * 300-800 px. Supabase no las transforma al servirlas (Image Transformations
 * está apagado en el proyecto), así que se reducen aquí, una sola vez, al subir.
 *
 * - Lado mayor a 1200 px como máximo: el modal la muestra a ~430 px, ~860 en retina.
 * - Sale en JPEG, no WebP: el bot de WhatsApp manda estas URLs como imagen y
 *   WhatsApp solo acepta JPEG/PNG (un WebP lo trata como sticker).
 * - Un PNG con transparencia se queda en PNG, para no ponerle fondo.
 * - Fotos ya ligeras (menos de 150 KB y dentro del tamaño, como las que
 *   WhatsApp ya comprimió) no se tocan, y si al recomprimir no se ahorra al
 *   menos 15 %, se queda la original.
 * - Si algo falla (un formato que el navegador no decodifica, como HEIC en
 *   Chrome), se devuelve el archivo original: nunca bloquea una subida.
 *
 * Las fotos subidas antes de esto se redujeron con el script local
 * scripts/optimize-product-images.mjs (scripts/ no va al repo), con las mismas
 * reglas: si cambias una, conviene cambiar la otra.
 */

export const MAX_IMAGE_DIMENSION = 1200;
const JPEG_QUALITY = 0.78;
const SKIP_BELOW_BYTES = 150 * 1024;
const MIN_SAVINGS = 0.15;

type Decoded = {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
};

const decode = async (file: Blob): Promise<Decoded> => {
  if (typeof createImageBitmap === 'function') {
    try {
      // from-image: respeta la orientación EXIF (fotos de celular giradas).
      // Navegadores viejos no conocen ese valor y lanzan error: caen al <img>.
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch {
      /* se intenta con <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
};

const hasTransparency = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  const data = ctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true;
  }
  return false;
};

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export async function compressImage(file: File): Promise<File> {
  try {
    if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') {
      return file;
    }

    const img = await decode(file);
    try {
      const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(img.width, img.height));
      if (scale === 1 && file.size <= SKIP_BELOW_BYTES) return file;

      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img.source, 0, 0, w, h);

      const keepPng = file.type === 'image/png' && hasTransparency(ctx, w, h);
      let blob: Blob | null;
      if (keepPng) {
        blob = await toBlob(canvas, 'image/png');
      } else {
        // JPEG no tiene canal alfa: fondo blanco por debajo de lo ya dibujado.
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        blob = await toBlob(canvas, 'image/jpeg', JPEG_QUALITY);
      }

      if (!blob || blob.size > file.size * (1 - MIN_SAVINGS)) return file;

      const base = (file.name || 'foto').replace(/\.[^.]+$/, '');
      return new File([blob], `${base}.${keepPng ? 'png' : 'jpg'}`, {
        type: blob.type,
        lastModified: Date.now(),
      });
    } finally {
      img.release();
    }
  } catch (err) {
    console.warn('[compressImage] No se pudo reducir la imagen, se sube la original:', err);
    return file;
  }
}
