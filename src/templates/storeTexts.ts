// Texto de la cinta (ticker) de las plantillas. Si la tienda no escribió el suyo
// no se inventa nada (precios, envíos, garantías): se muestran sus categorías.
// Sin categorías, devuelve '' y la plantilla no pinta la cinta.
export function tickerTextFor(ticker: any, categories?: any[], extra?: string): string {
  const own = String(ticker?.text ?? '').trim() || String(extra ?? '').trim();
  if (own) return own;
  const names = (categories ?? [])
    .filter((c: any) => c && !c.parent_id && c.show_on_home !== false)
    .map((c: any) => String(c.name ?? '').trim())
    .filter((n: string) => n && !/^general$/i.test(n));
  return [...new Set(names)].slice(0, 5).join(' • ');
}
