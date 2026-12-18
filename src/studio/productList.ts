import { supabase } from '@/integrations/supabase/client';
import type { SampleProduct, StudioProduct } from './types';

// Paso Productos del Estudio: la lista que el vendedor pega (de sus notas, de
// WhatsApp o de un Excel). Toogi la lee con IA (studio-toogi, kind
// 'productos'); si no contesta, se lee aquí con reglas sencillas para que
// nadie se quede atorado.

/** Productos que caben en el plan Gratis (todas las tiendas nuevas empiezan ahí). */
export const MAX_PRODUCTS_FREE = 20;
/** Lo más que se manda a leer de una lista pegada. */
export const MAX_LIST_TEXT = 6000;

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** «1,200» → 1200 · «250.50» → 250.5 · «$ 89» → 89. Fuera de rango o cero = sin precio. */
export function toPrice(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  let n: number;
  if (typeof raw === 'number') n = raw;
  else {
    let s = raw.replace(/[$\s]/g, '').replace(/(mxn|pesos|mn)\.?$/i, '');
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else s = s.replace(',', '.');
    n = Number(s);
  }
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null;
}

/** Nombres limpios, precios válidos, sin renglones vacíos. */
export function cleanProducts(list: StudioProduct[]): StudioProduct[] {
  return list
    .map((p) => ({
      title: squash(String(p.title ?? '')).slice(0, 100),
      price: toPrice(p.price),
      description: squash(String(p.description ?? '')).slice(0, 300),
    }))
    .filter((p) => /\p{L}/u.test(p.title));
}

const PRICE_CELL = /^\$?\s*\d[\d.,]*\s*(mxn|pesos|mn)?\.?$/i;
const HEADER = /^(nombre|productos?|art[ií]culos?)\b.*\b(precios?|costo)\b/i;
const BULLET = /^\s*(?:[-–•*·]+|\d{1,3}[.)-])\s+/;
// «Playera a $250», «Gorra en 180», «Taza: 120», «Vela - $95»: lo que sobra entre nombre y precio.
const tidyName = (s: string) =>
  s.replace(BULLET, '').replace(/[\s,;:|–-]+$/, '').replace(/\s+(a|en|por|de|precio|costo)$/i, '').replace(/[\s,;:|–-]+$/, '').trim();

function parseLine(line: string): StudioProduct | null {
  // Excel o Google Sheets pegados: columnas separadas por tabulador.
  if (line.includes('\t')) {
    const cells = line.split('\t').map((c) => c.trim()).filter(Boolean);
    const priceCell = [...cells].reverse().find((c) => PRICE_CELL.test(c));
    const words = cells.filter((c) => !PRICE_CELL.test(c));
    if (!words.length) return null;
    return { title: tidyName(words[0]), price: toPrice(priceCell ?? null), description: words.slice(1).join('. ') };
  }
  const withSign = line.match(/\$\s*(\d[\d.,]*)/);
  const trailing = line.match(/(\d[\d.,]*)\s*(mxn|pesos|mn)?\.?\s*$/i);
  const withWord = line.match(/(\d[\d.,]*)\s*(mxn|pesos)\b/i);
  const hit = withSign ?? trailing ?? withWord;
  if (!hit || hit.index == null) return { title: tidyName(line), price: null, description: '' };
  const before = line.slice(0, hit.index);
  const after = line.slice(hit.index + hit[0].length).replace(/^[\s,;:|.–-]+/, '');
  // El precio al inicio («$250 playera blanca»): el nombre es lo de después.
  const title = tidyName(before) || tidyName(after);
  const description = tidyName(before) ? tidyName(after) : '';
  return { title, price: toPrice(hit[1]), description };
}

/** Lectura sin IA: un producto por renglón; de corrido («pulseras 150, collares 200 y aretes 80») también. */
export function parseProductListLocal(text: string): StudioProduct[] {
  const lines = text.replace(/\r\n?/g, '\n').split(/\n|;/).map((l) => l.trim()).filter(Boolean);
  const out: StudioProduct[] = [];
  for (const line of lines) {
    if (HEADER.test(line)) continue;
    const prices = line.match(/\d[\d.,]*/g) ?? [];
    if (!line.includes('\t') && prices.length >= 2) {
      // Varios productos en un renglón: cada nombre va seguido de su precio.
      const pairs = [...line.matchAll(/([^\d$]+?)\s*\$?\s*(\d[\d.,]*)\s*(?:mxn|pesos)?/gi)];
      for (const [, name, price] of pairs) {
        const title = tidyName(name.replace(/^[\s,;.]*(y|e)?\s+/i, ''));
        if (/\p{L}/u.test(title)) out.push({ title, price: toPrice(price), description: '' });
      }
      continue;
    }
    const p = parseLine(line);
    if (p) out.push(p);
  }
  return cleanProducts(out.map((p) => ({ ...p, title: p.title.charAt(0).toUpperCase() + p.title.slice(1) })));
}

/** Toogi lee la lista con IA; si no contesta, se lee aquí. */
export async function readProductList(text: string, idea: string): Promise<StudioProduct[]> {
  const local = () => parseProductListLocal(text);
  try {
    const { data, error } = await supabase.functions.invoke('studio-toogi', {
      body: { kind: 'productos', text: text.slice(0, MAX_LIST_TEXT), idea: idea.slice(0, 160) },
    });
    if (error || !Array.isArray(data?.products)) throw error ?? new Error('sin lista');
    const read = cleanProducts(data.products as StudioProduct[]);
    // Si la IA no vio productos pero las reglas sí encuentran varios con precio, se usan esos.
    if (!read.length) {
      const fallback = local();
      return fallback.filter((p) => p.price != null).length >= 2 ? fallback : [];
    }
    return read;
  } catch (e) {
    console.warn('[Estudio] lista de productos sin IA:', e);
    return local();
  }
}

/** Sus productos como los pinta la vista previa (solo los que tienen precio; sin precio quedan ocultos). */
export const previewProducts = (list: StudioProduct[], categories: string[]): SampleProduct[] =>
  list
    .filter((p): p is StudioProduct & { price: number } => p.price != null)
    .map((p, i) => ({ title: p.title, price: p.price, description: p.description, category: categories[i % Math.max(1, categories.length)] ?? '' }));

/** Para lo que escribe el vendedor en el chat: ¿parece una lista de productos? */
export const looksLikeList = (text: string) =>
  text.trim().split(/\n/).filter((l) => l.trim()).length >= 2 || /\d/.test(text) || (text.match(/,/g) ?? []).length >= 2;
