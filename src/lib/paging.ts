// Páginas de 10 para las listas del panel (Inventario y Reseñas).
export const PAGE_SIZE = 10;

/** Páginas a mostrar: todas si son pocas; si no, 1 … 4 5 6 … 20. */
export function pageList(page: number, pages: number): (number | "…")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const from = Math.max(2, Math.min(page - 1, pages - 4));
  const to = Math.min(pages - 1, Math.max(page + 1, 5));
  if (from > 2) out.push(from === 3 ? 2 : "…"); // «…» solo si esconde más de una
  for (let n = from; n <= to; n++) out.push(n);
  if (to < pages - 1) out.push(to === pages - 2 ? pages - 1 : "…");
  out.push(pages);
  return out;
}

/** Lo que toca mostrar en la página, y la página corregida si la lista se encogió. */
export function pageSlice<T>(list: T[], page: number): { items: T[]; page: number } {
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const p = Math.min(Math.max(1, page), pages);
  return { items: list.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), page: p };
}
