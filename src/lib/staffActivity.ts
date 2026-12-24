// Cómo se agrupa el historial del equipo para mostrarlo.
import type { ActivityEntry } from "@/lib/staff";

/** Varias acciones iguales y seguidas (p. ej. importar productos) se muestran juntas. */
const BULK: Record<string, (n: number) => string> = {
  "product.create": (n) => `Creó ${n} productos`,
  "product.update": (n) => `Cambió ${n} productos`,
  "product.delete": (n) => `Borró ${n} productos`,
  "product.variants": (n) => `Cambió las variantes de ${n} productos`,
  "category.create": (n) => `Creó ${n} categorías`,
  "category.delete": (n) => `Borró ${n} categorías`,
};
const BULK_MIN = 3;
const BULK_GAP_MS = 30 * 60_000;

export type ActivityItem =
  | { kind: "one"; entry: ActivityEntry }
  | { kind: "group"; key: string; title: string; entries: ActivityEntry[] };

/** Junta 3 o más acciones iguales y seguidas de la misma persona (con menos de 30 min entre una y otra). */
export function groupActivity(entries: ActivityEntry[]): ActivityItem[] {
  const items: ActivityItem[] = [];
  let run: ActivityEntry[] = [];
  const flush = () => {
    if (run.length >= BULK_MIN) {
      items.push({ kind: "group", key: `g${run[0].id}`, title: BULK[run[0].action](run.length), entries: run });
    } else {
      run.forEach((entry) => items.push({ kind: "one", entry }));
    }
    run = [];
  };
  for (const e of entries) {
    const prev = run[run.length - 1];
    const joins = prev && BULK[e.action] && e.action === prev.action && e.email === prev.email
      && e.via === prev.via
      && Math.abs(Date.parse(prev.updated_at) - Date.parse(e.updated_at)) <= BULK_GAP_MS;
    if (!joins) flush();
    if (BULK[e.action]) run.push(e);
    else items.push({ kind: "one", entry: e });
  }
  flush();
  return items;
}

/** Dentro de un grupo ya se sabe qué se hizo: «Creó el producto «Gorra»» → «Gorra». */
const PREFIX: Record<string, string> = {
  "product.create": "Creó el producto ",
  "product.update": "Cambió ",
  "product.delete": "Borró el producto ",
  "product.variants": "Cambió las variantes de ",
  "category.create": "Creó la categoría ",
  "category.delete": "Borró la categoría ",
};
export const shortTitle = (e: ActivityEntry) => {
  const p = PREFIX[e.action];
  return p && e.title.startsWith(p) ? e.title.slice(p.length) : e.title;
};
