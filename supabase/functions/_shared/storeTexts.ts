// Textos cortos que la IA escribe para la barra de aviso y la cinta de la tienda.
// Deben hablar del producto; nunca de precios, descuentos, envíos, tiempos de
// entrega ni garantías que el vendedor no prometió. El prompt ya lo pide, y aquí
// se quita lo que se cuele.

const PROMISE = /\$|\d\s*%|%\s*\d|\bmxn\b|\bpesos?\b|gratis|free|env[ií]os?|entregas?|descuento|oferta|promo|rebaja|garant|devoluci|reembolso|meses sin|\d\s*x\s*\d|\b24\s*(h|hrs?|horas)\b|24\/7|mismo d[ií]a|compra segura|soporte|precio/i;

const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max).replace(/\s+\S*$/, '').trim() : s);

/** Una frase para la barra de aviso, o null si promete algo que no debe. */
export function cleanAnnouncement(raw: unknown): string | null {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text || PROMISE.test(text)) return null;
  return clip(text, 90);
}

/** Frases de la cinta unidas con « • »; quita las que prometen algo. */
export function cleanTicker(raw: unknown): string | null {
  const parts = String(raw ?? '')
    .split(/\s*(?:•|·|\||◢|—|;|\n)\s*/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p && p.length <= 40 && !PROMISE.test(p));
  const unique = [...new Set(parts)].slice(0, 4);
  return unique.length >= 2 ? unique.join(' • ') : null;
}
