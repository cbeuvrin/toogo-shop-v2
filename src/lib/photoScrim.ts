import { useEffect, useState } from 'react';

// Texto blanco sobre foto: el diseño trae un velo fijo (Nature 10%, Mediterráneo
// 30%) pensado para fotos oscuras. Con una foto clara (rosa pastel, escritorio
// iluminado) el título y el subtítulo no se leían. Aquí se mide qué tan clara es
// la foto en la zona donde va el texto y se calcula cuánto oscurecer de más para
// que el blanco se lea (≈ 5:1). Con fotos oscuras no se agrega nada.

/** Zona de la foto, en fracciones de su ancho y alto (0 a 1). */
export type PhotoRegion = { x: number; y: number; w: number; h: number };

const cache = new Map<string, Promise<number | null>>();

const toLinear = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** Luminancia de la zona (0 negro, 1 blanco), cargada hacia lo más claro: el texto cruza también esas partes. */
function measureTone(url: string, r: PhotoRegion): Promise<number | null> {
  const key = `${url}|${r.x},${r.y},${r.w},${r.h}`;
  let p = cache.get(key);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        try {
          const W = 32;
          const H = 24;
          const canvas = document.createElement('canvas');
          canvas.width = W;
          canvas.height = H;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          const iw = img.naturalWidth || img.width;
          const ih = img.naturalHeight || img.height;
          if (!ctx || !iw || !ih) return resolve(null);
          ctx.drawImage(img, r.x * iw, r.y * ih, r.w * iw, r.h * ih, 0, 0, W, H);
          const d = ctx.getImageData(0, 0, W, H).data;
          const lum: number[] = [];
          for (let i = 0; i < d.length; i += 4) lum.push(0.2126 * toLinear(d[i]) + 0.7152 * toLinear(d[i + 1]) + 0.0722 * toLinear(d[i + 2]));
          lum.sort((a, b) => a - b);
          const mean = lum.reduce((s, v) => s + v, 0) / lum.length;
          const p90 = lum[Math.floor(lum.length * 0.9)];
          resolve(0.35 * mean + 0.65 * p90);
        } catch {
          resolve(null); // imagen que no se deja leer: se queda el velo del diseño
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    cache.set(key, p);
  }
  return p;
}

/** Qué tan clara es la foto en esa zona; null mientras se mide o si no se pudo. */
export function usePhotoTone(url: string | null | undefined, region: PhotoRegion): number | null {
  const [tone, setTone] = useState<number | null>(null);
  const { x, y, w, h } = region;
  useEffect(() => {
    setTone(null);
    if (!url) return;
    let alive = true;
    measureTone(url, { x, y, w, h }).then((t) => { if (alive) setTone(t); });
    return () => { alive = false; };
  }, [url, x, y, w, h]);
  return tone;
}

// Luminancia máxima detrás de texto blanco para ≈ 5:1 (el subtítulo es chico).
const MAX_BG_LUM = 0.16;

/**
 * Negro extra (0 a 0.6) que hay que poner sobre una zona con esa luminancia,
 * contando el velo que el diseño ya trae (`base`, p. ej. 0.1).
 */
export function scrimFor(tone: number | null, base = 0): number {
  if (tone == null || tone <= MAX_BG_LUM) return 0;
  const need = Math.min(0.62, 1 - Math.pow(MAX_BG_LUM / tone, 1 / 2.2));
  const extra = 1 - (1 - need) / (1 - base);
  return Math.round(Math.max(0, Math.min(0.6, extra)) * 100) / 100;
}
