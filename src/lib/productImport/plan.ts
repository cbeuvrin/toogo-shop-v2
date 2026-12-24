/**
 * Convierte las filas del archivo en un plan: qué productos se crean, cuáles se
 * actualizan y qué falta corregir. No toca la base de datos (se puede probar
 * sola); el guardado está en run.ts.
 *
 * Reglas:
 * - Una fila es un producto. Un producto con variantes ocupa una fila por
 *   variante, todas con el mismo Nombre y con Variable/Valor llenos (los
 *   nombres de las variables basta ponerlos en la primera fila).
 * - Si el producto ya existe (mismo SKU o, si no trae SKU, mismo nombre), se
 *   actualiza: lo que venga vacío se queda como está.
 * - Categorías y variables se buscan por nombre en la tienda; si no existen,
 *   se crean. Nunca se usa «General».
 * - También entiende la exportación de WooCommerce (filas «variable» y
 *   «variation» unidas por «Superior»/«Parent»).
 */
import type { Cell } from './xlsx';
import { mapColumns, readRows, type RawRow } from './columns';
import { isGeneralCategory } from '@/lib/storeCategories';

export const MAX_PHOTOS = 4; // los espacios de foto del editor de producto
export const MAX_ROWS = 5000;
// SKU que el panel pone solo (SKU-1712345678901-AB12C): no lo escribió el vendedor.
const AUTO_SKU = /^SKU-\d{10,}-[A-Z0-9]{4,6}$/i;

export interface ExistingProduct {
  id: string;
  title: string;
  sku: string | null;
  product_type: 'simple' | 'variable' | 'service' | null;
  price_mxn?: number | null;
  is_example?: boolean | null;
  variations?: { sku: string | null }[];
}
export interface ExistingCategory {
  id: string;
  name: string;
  slug: string;
}
export interface ExistingVariable {
  id: string;
  name: string;
  is_active?: boolean | null;
  sort_order?: number | null;
  values: { value: string; sort_order?: number | null }[];
}
export interface ExistingData {
  products: ExistingProduct[];
  categories: ExistingCategory[];
  variables: ExistingVariable[];
}
export interface PlanOptions {
  maxProducts: number;
  canUseVariations: boolean;
  removeExamples: boolean;
}

export interface DraftVariant {
  line: number;
  combination: Record<string, string>;
  price: number;
  stock: number;
  sku: string | null;
}

export interface Draft {
  lines: number[];
  title: string;
  action: 'create' | 'update' | 'skip';
  existingId?: string;
  productType: 'simple' | 'variable' | 'service';
  /** El producto en la tienda ya era de este tipo (solo en actualizaciones). */
  existingType?: ExistingProduct['product_type'];
  description?: string;
  price?: number;
  salePrice?: number;
  stock?: number;
  sku?: string;
  status?: 'active' | 'inactive';
  pricingMode?: 'fixed' | 'quote';
  category?: { name: string; existingId?: string };
  photos?: string[];
  /** Variables del producto, en el orden de la tienda (el que usa el editor). */
  variables?: string[];
  variants?: DraftVariant[];
  /** El archivo trae Tipo para este producto. */
  typeGiven?: boolean;
  errors: string[];
  warnings: string[];
}

export interface Plan {
  drafts: Draft[];
  fileError?: string;
  ignoredColumns: string[];
  newCategories: string[];
  /** Variables nuevas y valores nuevos de variables existentes. */
  variableChanges: { name: string; existingId?: string; reactivate?: boolean; newValues: string[] }[];
  examples: { id: string; title: string }[];
  counts: { create: number; update: number; skip: number };
  notes: string[];
  /** Plan gratis: el archivo trae más productos nuevos de los que caben. */
  planLimit?: { max: number; existing: number; wanted: number; fits: number };
  /** Productos con variantes que el plan no permite. */
  variantsBlocked: number;
}

// ─── Utilidades ─────────────────────────────────────────────────────────────

export const normName = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const cleanText = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Dinero: 250 · "$1,250.50" · "1.250,50" · "99,90" · "250 MXN". */
export function parseMoney(cell: Cell): number | null | 'invalid' {
  if (cell === null || cell === undefined) return null;
  if (typeof cell === 'number') return cell < 0 || !Number.isFinite(cell) ? 'invalid' : Math.round(cell * 100) / 100;
  let s = String(cell).replace(/\u00a0/g, ' ').trim();
  if (!s) return null;
  s = s.replace(/^(mxn|mx\$|\$|usd)\s*/i, '').replace(/\s*(mxn|pesos|usd)$/i, '').replace(/[\s$]/g, '');
  if (!s) return null;
  if (s.startsWith('-')) return 'invalid';
  let n: number;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) n = Number(s.replace(/,/g, ''));
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) n = Number(s.replace(/\./g, '').replace(',', '.'));
  else if (/^\d+,\d{1,2}$/.test(s)) n = Number(s.replace(',', '.'));
  else if (/^\d+(\.\d+)?$/.test(s)) n = Number(s);
  else return 'invalid';
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 'invalid';
}

export function parseStock(cell: Cell): number | null | 'invalid' {
  if (cell === null || cell === undefined) return null;
  const s = typeof cell === 'number' ? String(cell) : String(cell).replace(/[\s,]/g, '').trim();
  if (!s) return null;
  if (!/^\d+(\.0+)?$/.test(s)) return 'invalid';
  const n = Math.round(Number(s));
  return n > 1_000_000 ? 'invalid' : n;
}

const ACTIVE = new Set(['activo', 'activa', 'active', 'visible', 'publicado', 'publicada', 'published', 'si', 'yes', 'true', 'verdadero', '1', 'mostrar', 'disponible']);
const INACTIVE = new Set(['oculto', 'oculta', 'inactivo', 'inactiva', 'inactive', 'hidden', 'borrador', 'draft', 'no', 'false', 'falso', '0', '-1', 'privado', 'private', 'pausado', 'archivado']);

type RowKind = 'simple' | 'service' | 'variable' | 'parent' | 'variation' | 'unsupported' | null;
const kindOf = (raw: string): { kind: RowKind; unknown?: boolean } => {
  const t = normName(raw);
  if (!t) return { kind: null };
  if (['servicio', 'service', 'por pedido', 'a cotizar', 'cotizacion'].includes(t)) return { kind: 'service' };
  if (['producto', 'simple', 'fisico', 'product', 'normal', 'articulo'].includes(t)) return { kind: 'simple' };
  if (['variable', 'con variantes', 'producto variable'].includes(t)) return { kind: 'variable' };
  if (['variation', 'variacion', 'variante'].includes(t)) return { kind: 'variation' };
  if (['grouped', 'agrupado', 'external', 'externo', 'externo afiliado'].includes(t)) return { kind: 'unsupported' };
  return { kind: null, unknown: true };
};

/** Woo/HTML → texto: respeta párrafos y saltos de línea. */
export function htmlToText(s: string): string {
  if (!/<\/?[a-z][^>]*>/i.test(s)) return s.trim();
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Enlaces de foto: separa, quita lo que no es enlace y arregla Drive/Dropbox. */
export function parsePhotos(raw: string): { urls: string[]; bad: string[] } {
  const parts = raw
    .split(/\s*[\n;|]\s*|,\s+|,(?=https?:\/\/)|\s+(?=https?:\/\/)/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const urls: string[] = [];
  const bad: string[] = [];
  for (const p of parts) {
    let u: URL;
    try {
      u = new URL(p);
    } catch {
      bad.push(p);
      continue;
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      bad.push(p);
      continue;
    }
    const drive =
      u.hostname === 'drive.google.com'
        ? u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get('id')
        : null;
    if (drive) {
      urls.push(`https://drive.google.com/thumbnail?id=${drive}&sz=w1600`);
      continue;
    }
    if (/(^|\.)dropbox\.com$/.test(u.hostname)) {
      u.searchParams.delete('dl');
      u.searchParams.set('raw', '1');
    }
    if (!urls.includes(u.toString())) urls.push(u.toString());
  }
  return { urls, bad };
}

/** Woo: "Ropa > Playeras, Ofertas" → "Playeras" (la primera, la más específica). */
const pickCategory = (raw: string) => {
  const first = raw.split(/\s*,\s*/)[0] ?? '';
  const parts = first.split(/\s*>\s*/).filter(Boolean);
  return cleanText(parts[parts.length - 1] ?? '');
};

// ─── Plan ───────────────────────────────────────────────────────────────────

export function buildPlan(sheetRows: Cell[][], existing: ExistingData, opts: PlanOptions): Plan {
  const plan: Plan = {
    drafts: [],
    ignoredColumns: [],
    newCategories: [],
    variableChanges: [],
    examples: existing.products.filter((p) => p.is_example).map((p) => ({ id: p.id, title: p.title })),
    counts: { create: 0, update: 0, skip: 0 },
    notes: [],
    variantsBlocked: 0,
  };
  const map = mapColumns(sheetRows);
  if (!map) {
    plan.fileError =
      'No encontré la fila de encabezados. La primera fila debe tener al menos «Nombre» y «Precio» (descarga el ejemplo para ver cómo).';
    return plan;
  }
  plan.ignoredColumns = map.ignored;
  const rows = readRows(sheetRows, map);
  if (rows.length === 0) {
    plan.fileError = 'El archivo no tiene productos debajo de los encabezados.';
    return plan;
  }
  if (rows.length > MAX_ROWS) {
    plan.fileError = `El archivo tiene ${rows.length} filas; el máximo por archivo es ${MAX_ROWS}. Divídelo en varios.`;
    return plan;
  }

  // 1. Agrupar filas en productos.
  type Group = { key: string; rows: RawRow[]; parentRow?: RawRow };
  const groups = new Map<string, Group>();
  const order: string[] = [];
  const add = (key: string, row: RawRow) => {
    if (!groups.has(key)) {
      groups.set(key, { key, rows: [] });
      order.push(key);
    }
    groups.get(key)!.rows.push(row);
  };
  const hasValues = (r: RawRow) => !!(r.get('val1') || r.get('val2') || r.get('val3'));
  const byWooId = new Map<string, string>();
  const bySku = new Map<string, string>();
  const pendingParent: RawRow[] = [];
  const loose: Draft[] = []; // filas con error que no forman producto
  let simpleSeq = 0;

  for (const row of rows) {
    if (row.get('parent')) {
      pendingParent.push(row);
      continue;
    }
    const name = cleanText(row.get('name'));
    if (!name) {
      loose.push(errorDraft(row, '(sin nombre)', 'Falta el nombre del producto.'));
      continue;
    }
    const kind = kindOf(row.get('type')).kind;
    // Las filas con variantes (o la fila «variable» de Woo) se juntan por nombre;
    // una fila sin variantes es un producto por sí sola, salvo que otra fila con
    // el mismo nombre tenga variantes (entonces es la fila con los datos generales).
    const key = `n:${normName(name)}`;
    const k = hasValues(row) || kind === 'variable' ? key : `${key}#${simpleSeq++}`;
    add(k, row);
    if (row.get('id')) byWooId.set(row.get('id'), k);
    if (row.get('sku')) bySku.set(normName(row.get('sku')), k);
  }
  // Une las filas sin variantes con su grupo de variantes, si lo hay.
  for (const key of [...order]) {
    const m = key.match(/^(n:.*)#\d+$/);
    if (m && groups.has(m[1])) {
      groups.get(m[1])!.rows.unshift(...groups.get(key)!.rows);
      groups.delete(key);
      order.splice(order.indexOf(key), 1);
    }
  }
  // Variaciones de Woo: se unen a su producto principal por ID («id:123») o SKU.
  for (const row of pendingParent) {
    const ref = row.get('parent').trim();
    const idRef = ref.match(/^id:\s*(\S+)$/i)?.[1];
    const key = idRef ? byWooId.get(idRef) : bySku.get(normName(ref));
    if (!key || !groups.has(key)) {
      loose.push(errorDraft(row, cleanText(row.get('name')) || ref, `No encontré en el archivo el producto principal «${ref}» de esta variante.`));
      continue;
    }
    groups.get(key)!.rows.push(row);
  }

  // 2. Índices de la tienda.
  const removing = new Set(opts.removeExamples ? plan.examples.map((e) => e.id) : []);
  const live = existing.products.filter((p) => !removing.has(p.id));
  const productBySku = new Map<string, ExistingProduct>();
  const productByVariantSku = new Map<string, ExistingProduct>();
  const productsByTitle = new Map<string, ExistingProduct[]>();
  for (const p of live) {
    if (p.sku) productBySku.set(normName(p.sku), p);
    for (const v of p.variations ?? []) if (v.sku) productByVariantSku.set(normName(v.sku), p);
    const t = normName(p.title);
    productsByTitle.set(t, [...(productsByTitle.get(t) ?? []), p]);
  }
  const existingPrice = new Map(existing.products.map((p) => [p.id, Number(p.price_mxn ?? 0)]));
  const categoryByName = new Map(existing.categories.map((c) => [normName(c.name), c]));
  const variableByName = new Map(existing.variables.map((v) => [normName(v.name), v]));
  const newCategories = new Map<string, string>(); // norm → nombre como viene
  const newVarSpelling = new Map<string, string>(); // variable nueva → primera ortografía
  const valueSpelling = new Map<string, string>(); // "variable=valor" nuevo → primera ortografía
  const usedSkus = new Map<string, number>(); // SKU → fila, para repetidos en el archivo
  const matched = new Map<string, number>(); // producto existente → fila

  // 3. Cada grupo → borrador.
  for (const key of order) {
    const g = groups.get(key);
    if (!g) continue;
    plan.drafts.push(buildDraft(g.rows));
  }
  plan.drafts.push(...loose);
  plan.drafts.sort((a, b) => a.lines[0] - b.lines[0]);

  function buildDraft(groupRows: RawRow[]): Draft {
    const first = (k: Parameters<RawRow['get']>[0]) => groupRows.map((r) => r.get(k)).find(Boolean) ?? '';
    const firstCell = (k: Parameters<RawRow['get']>[0]) => groupRows.map((r) => r.getCell(k)).find((c) => c !== null) ?? null;
    const title = cleanText(first('name'));
    const d: Draft = {
      lines: groupRows.map((r) => r.line),
      title,
      action: 'create',
      productType: 'simple',
      errors: [],
      warnings: [],
    };
    const kinds = groupRows.map((r) => kindOf(r.get('type')));
    const unknownType = kinds.find((k) => k.unknown);
    if (unknownType) d.warnings.push(`No entendí el Tipo «${first('type')}»; se toma como producto.`);
    if (kinds.some((k) => k.kind === 'unsupported')) d.errors.push(`Los productos de tipo «${first('type')}» no se pueden importar.`);

    const variantRows = groupRows.filter((r, i) => kinds[i].kind !== 'variable' && (hasValues(r) || kinds[i].kind === 'variation'));
    const isService = kinds.some((k) => k.kind === 'service');
    d.typeGiven = kinds.some((k) => k.kind);
    if (variantRows.length || kinds.some((k) => k.kind === 'variable')) d.productType = 'variable';
    else if (isService) d.productType = 'service';

    // Datos generales (de la primera fila que los traiga).
    const description = htmlToText(first('description') || first('shortDescription'));
    if (description) d.description = description;
    const statusRaw = normName(first('status'));
    if (statusRaw) {
      if (ACTIVE.has(statusRaw)) d.status = 'active';
      else if (INACTIVE.has(statusRaw)) d.status = 'inactive';
      else d.warnings.push(`No entendí el Estado «${first('status')}»; se deja activo.`);
    }
    const categoryName = pickCategory(first('category'));
    if (categoryName && isGeneralCategory({ name: categoryName })) {
      d.warnings.push('La categoría «General» no se usa: el comprador ya ve «Todos». El producto queda sin categoría.');
    } else if (categoryName) {
      const hit = categoryByName.get(normName(categoryName));
      d.category = { name: hit?.name ?? newCategories.get(normName(categoryName)) ?? categoryName, existingId: hit?.id };
    }
    const photosRaw = groupRows.map((r) => r.get('photos')).filter(Boolean).join('\n');
    if (photosRaw) {
      const { urls, bad } = parsePhotos(photosRaw);
      if (bad.length) d.warnings.push(`No es un enlace de foto y se ignora: ${bad.slice(0, 2).map((b) => `«${b.slice(0, 40)}»`).join(', ')}${bad.length > 2 ? '…' : ''} (debe empezar con https://).`);
      if (urls.length > MAX_PHOTOS) d.warnings.push(`Trae ${urls.length} fotos; solo se usan las primeras ${MAX_PHOTOS}.`);
      if (urls.length) d.photos = urls.slice(0, MAX_PHOTOS);
    }

    // Precio, oferta y existencias de la fila general (o la única fila).
    const infoRows = groupRows.filter((r) => !variantRows.includes(r));
    const priceCell = (infoRows.map((r) => r.getCell('price')).find((c) => c !== null) ?? (variantRows.length ? null : firstCell('price')));
    const price = parseMoney(priceCell);
    if (price === 'invalid') d.errors.push(`El Precio «${String(priceCell)}» no es un número.`);

    if (d.productType === 'variable') {
      if (isService) d.errors.push('Un servicio no puede tener variantes. Quita el Tipo «Servicio» o las variables.');
      if (variantRows.length) buildVariants(d, groupRows, variantRows, typeof price === 'number' ? price : null);
      const offer = firstCell('salePrice');
      if (offer !== null && parseMoney(offer) !== null) d.warnings.push('Los productos con variantes no usan Precio de oferta: cada variante tiene su precio.');
    } else {
      if (groupRows.length > 1) {
        d.errors.push(`El nombre «${title}» aparece en varias filas (${d.lines.join(', ')}). Si son variantes, llena Variable 1 y Valor 1; si son productos distintos, ponles nombres distintos.`);
      }
      if (typeof price === 'number') d.price = price;
      const offerCell = firstCell('salePrice');
      const offer = parseMoney(offerCell);
      if (offer === 'invalid') d.errors.push(`El Precio de oferta «${String(offerCell)}» no es un número.`);
      else if (offer === 0) d.salePrice = 0; // un 0 quita la oferta
      else if (typeof offer === 'number') {
        if (typeof price === 'number' && offer >= price) d.warnings.push(`El Precio de oferta ($${offer}) no es menor que el Precio ($${price}); no se usa.`);
        else d.salePrice = offer;
      }
      if (d.productType === 'simple') {
        const stockCell = firstCell('stock');
        const stock = parseStock(stockCell);
        if (stock === 'invalid') d.errors.push(`Las Existencias «${String(stockCell)}» deben ser un número entero (0, 1, 2…).`);
        else if (stock !== null) d.stock = stock;
      }
      const sku = cleanText(first('sku'));
      if (sku) d.sku = sku;
    }

    if (!title) d.errors.push('Falta el nombre del producto.');
    matchExisting(d);
    finishDraft(d);
    return d;
  }

  function buildVariants(d: Draft, groupRows: RawRow[], variantRows: RawRow[], basePrice: number | null) {
    // Los nombres de las variables pueden venir solo en la primera fila.
    const names = ([1, 2, 3] as const).map((n) =>
      cleanText(groupRows.map((r) => r.get(`var${n}`)).find(Boolean) ?? ''),
    );
    const slots = ([1, 2, 3] as const).filter((n) => variantRows.some((r) => r.get(`val${n}`)));
    for (const n of [1, 2, 3] as const) {
      if (names[n - 1] && !slots.includes(n)) d.warnings.push(`La Variable ${n} «${names[n - 1]}» no tiene ningún valor; no se usa.`);
    }
    for (const n of slots) {
      if (!names[n - 1]) d.errors.push(`Falta el nombre de la Variable ${n} (por ejemplo «Talla» o «Color»).`);
    }
    const chosen = slots.map((n) => names[n - 1]).filter(Boolean);
    if (new Set(chosen.map(normName)).size !== chosen.length) d.errors.push('Hay dos variables con el mismo nombre.');
    if (d.errors.length) return;

    // Nombres y valores como ya existen en la tienda (o nuevos).
    const varNames = chosen.map((name) => {
      const ex = variableByName.get(normName(name));
      if (ex) return ex.name;
      if (!newVarSpelling.has(normName(name))) newVarSpelling.set(normName(name), name);
      return newVarSpelling.get(normName(name))!;
    });
    // Orden de la tienda: el editor arma las combinaciones en ese orden.
    const rank = (name: string) => {
      const ex = variableByName.get(normName(name));
      return ex ? (ex.sort_order ?? 0) * 1000 + existing.variables.indexOf(ex) : 1e9 + chosen.indexOf(name);
    };
    const orderIdx = varNames.map((_n, i) => i).sort((a, b) => rank(varNames[a]) - rank(varNames[b]));
    d.variables = orderIdx.map((i) => varNames[i]);

    const seen = new Map<string, number>();
    const noPrice: string[] = [];
    d.variants = [];
    for (const row of variantRows) {
      const values = slots.map((n) => cleanText(row.get(`val${n}`)));
      const missing = values.findIndex((v) => !v);
      if (missing >= 0) {
        d.errors.push(`Fila ${row.line}: falta el valor de «${varNames[missing]}».`);
        continue;
      }
      const combination: Record<string, string> = {};
      for (const i of orderIdx) {
        const ex = variableByName.get(normName(varNames[i]));
        const known = ex?.values.find((v) => normName(v.value) === normName(values[i]))?.value;
        const spellKey = `${normName(varNames[i])}=${normName(values[i])}`;
        if (!known && !valueSpelling.has(spellKey)) valueSpelling.set(spellKey, values[i]);
        combination[varNames[i]] = known ?? valueSpelling.get(spellKey)!;
      }
      const comboKey = orderIdx.map((i) => normName(combination[varNames[i]])).join('|');
      if (seen.has(comboKey)) {
        d.errors.push(`Fila ${row.line}: la variante ${label(combination)} ya está en la fila ${seen.get(comboKey)}.`);
        continue;
      }
      seen.set(comboKey, row.line);

      const priceCell = row.getCell('price');
      const p = parseMoney(priceCell);
      if (p === 'invalid') {
        d.errors.push(`Fila ${row.line}: el Precio «${String(priceCell)}» no es un número.`);
        continue;
      }
      const stockCell = row.getCell('stock');
      const s = parseStock(stockCell);
      if (s === 'invalid') {
        d.errors.push(`Fila ${row.line}: las Existencias «${String(stockCell)}» deben ser un número entero.`);
        continue;
      }
      let price = p ?? basePrice ?? 0;
      if (price <= 0) {
        // Sin precio y sin existencias es una combinación que no se vende (el
        // editor las crea así); con existencias se vendería en $0: eso no.
        if (s) {
          d.errors.push(`Fila ${row.line}: falta el Precio de la variante ${label(combination)}.`);
          continue;
        }
        price = 0;
        noPrice.push(label(combination));
      }
      d.variants.push({ line: row.line, combination, price, stock: s ?? 0, sku: cleanText(row.get('sku')) || null });
    }
    if (noPrice.length) {
      d.warnings.push(`Sin precio ni existencias (no se podrá comprar): ${noPrice.slice(0, 3).join(', ')}${noPrice.length > 3 ? ` y ${noPrice.length - 3} más` : ''}.`);
    }
    if (d.variants.length && d.variants.every((v) => v.price <= 0) && !d.errors.length) {
      d.errors.push('Ninguna variante tiene precio.');
    }
    if (!d.variants.length && !d.errors.length) d.errors.push('No tiene ninguna variante válida.');
  }

  function matchExisting(d: Draft) {
    const skus = d.productType === 'variable' ? (d.variants ?? []).map((v) => v.sku).filter(Boolean) as string[] : d.sku ? [d.sku] : [];
    // SKUs repetidos dentro del archivo.
    for (const sku of skus) {
      const prev = usedSkus.get(normName(sku));
      if (prev !== undefined) d.errors.push(`El SKU «${sku}» ya se usó en la fila ${prev}.`);
      else usedSkus.set(normName(sku), d.lines[0]);
    }
    let hit: ExistingProduct | undefined;
    for (const sku of skus) {
      const bySimple = productBySku.get(normName(sku));
      const byVariant = productByVariantSku.get(normName(sku));
      const found = bySimple ?? byVariant;
      if (!found) continue;
      if (hit && hit.id !== found.id) {
        d.errors.push(`Los SKU de este producto son de productos distintos de tu tienda («${hit.title}» y «${found.title}»).`);
        return;
      }
      hit = found;
    }
    if (!hit && d.title) {
      const same = productsByTitle.get(normName(d.title)) ?? [];
      if (same.length === 1) {
        const p = same[0];
        // Si el archivo trae un SKU distinto al del producto, es otro producto.
        const ownSkus = [p.sku, ...(p.variations ?? []).map((v) => v.sku)]
          .filter((s): s is string => !!s && !AUTO_SKU.test(s))
          .map(normName);
        if (!skus.length || !ownSkus.length || skus.some((s) => ownSkus.includes(normName(s)))) hit = p;
        else d.warnings.push(`Ya tienes un producto llamado «${p.title}» con otro SKU; se crea uno nuevo.`);
      } else if (same.length > 1 && !skus.length) {
        d.errors.push(`Tienes ${same.length} productos llamados «${d.title}». Pon su SKU para saber cuál cambiar.`);
        return;
      }
    }
    if (!hit) return;
    const prevLine = matched.get(hit.id);
    if (prevLine !== undefined) {
      d.errors.push(`Este producto de tu tienda ya se cambia en la fila ${prevLine}.`);
      return;
    }
    matched.set(hit.id, d.lines[0]);
    d.action = 'update';
    d.existingId = hit.id;
    d.existingType = hit.product_type ?? 'simple';
    if (d.productType !== 'variable' && !d.typeGiven && d.existingType !== 'variable') {
      // Sin Tipo en el archivo: se queda el que ya tenía (producto o servicio).
      d.productType = d.existingType === 'service' ? 'service' : 'simple';
    }
    if (d.existingType === 'variable' && d.productType !== 'variable') {
      d.productType = 'variable';
      d.variants = undefined;
      d.variables = undefined;
      if (d.price !== undefined || d.stock !== undefined || d.salePrice !== undefined || d.sku) {
        d.warnings.push('En tu tienda este producto tiene variantes: el precio y las existencias se cambian por variante (pon Variable y Valor). Aquí solo se actualiza lo demás.');
      }
      d.price = d.stock = d.salePrice = undefined;
      d.sku = undefined;
    }
  }

  function finishDraft(d: Draft) {
    const creating = d.action === 'create';
    if (d.productType === 'simple' && d.existingType !== 'variable') {
      if (creating && (d.price === undefined || d.price <= 0) && !d.errors.some((e) => e.startsWith('El Precio'))) {
        d.errors.push('Falta el Precio (debe ser mayor a 0).');
      }
      if (d.existingType === 'service' && d.price === undefined && !(existingPrice.get(d.existingId!) ?? 0)) {
        d.errors.push('Para cambiar este servicio a producto, pon su Precio.');
      }
      if (!creating && d.price !== undefined && d.price <= 0) d.errors.push('El Precio debe ser mayor a 0.');
      if (creating && !d.stock && !d.errors.length) d.warnings.push('Sin existencias: en la tienda se verá «Agotado». Pon un número en Existencias.');
    }
    if (d.productType === 'service') {
      d.stock = undefined;
      if (d.price === undefined || d.price === 0) {
        if (creating) d.pricingMode = 'quote';
      } else d.pricingMode = 'fixed';
    }
    if (d.productType === 'variable' && !d.variants?.length && d.existingType !== 'variable' && !d.errors.length) {
      d.errors.push('Es un producto con variantes, pero el archivo no trae sus variantes (filas con Variable 1 y Valor 1).');
    }
    if (creating && !d.photos?.length && !d.errors.length) d.warnings.push('Sin foto: en la tienda se verá un recuadro vacío.');
    if (d.productType === 'variable' && d.variants?.length && !opts.canUseVariations) {
      d.errors.push('Las variantes son del plan Basic. Este producto no se importa en el plan gratis.');
    }
    if (!d.errors.length && d.category && !d.category.existingId) {
      const nk = normName(d.category.name);
      if (!newCategories.has(nk)) newCategories.set(nk, d.category.name);
    }
  }

  // Dos productos nuevos con el mismo nombre y sin SKU: casi siempre es un error.
  const newByTitle = new Map<string, number>();
  for (const d of plan.drafts) {
    if (d.errors.length || d.action !== 'create' || d.productType === 'variable' || d.sku) continue;
    const t = normName(d.title);
    if (newByTitle.has(t)) {
      d.errors.push(`El nombre «${d.title}» ya está en la fila ${newByTitle.get(t)}. Si son variantes, llena Variable 1 y Valor 1; si son productos distintos, ponles otro nombre o un SKU distinto.`);
    } else newByTitle.set(t, d.lines[0]);
  }

  // 4. Límite del plan: los productos nuevos que no caben se saltan.
  const existingCount = live.length;
  const startRoom = opts.maxProducts === Infinity ? Infinity : Math.max(0, opts.maxProducts - existingCount);
  let room = startRoom;
  let wanted = 0;
  for (const d of plan.drafts) {
    if (d.errors.length) d.action = 'skip';
    else if (d.action === 'create') {
      wanted++;
      if (room <= 0) {
        d.action = 'skip';
        d.errors.push(`No cabe en tu plan: el plan gratis permite hasta ${opts.maxProducts} productos.`);
      } else room--;
    }
  }
  if (wanted > startRoom) {
    plan.planLimit = { max: opts.maxProducts, existing: existingCount, wanted, fits: startRoom };
  }
  plan.variantsBlocked = plan.drafts.filter((d) => d.errors.some((e) => e.startsWith('Las variantes son del plan'))).length;

  // Variables, valores y categorías que hay que crear: solo los de productos que sí se importan.
  const changes = new Map<string, Plan['variableChanges'][number]>();
  for (const d of plan.drafts) {
    if (d.action === 'skip') continue;
    for (const v of d.variants ?? []) {
      for (const name of d.variables ?? []) {
        const nk = normName(name);
        const ex = variableByName.get(nk);
        const value = v.combination[name];
        const exists = !!ex?.values.some((x) => normName(x.value) === normName(value));
        if (ex && exists && ex.is_active !== false) continue;
        let change = changes.get(nk);
        if (!change) {
          change = { name, existingId: ex?.id, reactivate: ex?.is_active === false, newValues: [] };
          changes.set(nk, change);
        }
        if (!exists && !change.newValues.some((x) => normName(x) === normName(value))) change.newValues.push(value);
      }
    }
  }
  plan.variableChanges = [...changes.values()];
  const usedCats = new Set(plan.drafts.filter((d) => d.action !== 'skip' && d.category && !d.category.existingId).map((d) => normName(d.category!.name)));
  plan.newCategories = [...newCategories.entries()].filter(([k]) => usedCats.has(k)).map(([, v]) => v);

  for (const d of plan.drafts) plan.counts[d.action]++;
  const noStock = plan.drafts.filter((d) => d.action === 'create' && d.productType === 'simple' && !d.stock).length;
  if (noStock) plan.notes.push(`${noStock} producto${noStock === 1 ? '' : 's'} sin existencias: se verán «Agotado» hasta que les pongas cantidad.`);
  return plan;
}

const label = (c: Record<string, string>) => `«${Object.values(c).join(' / ')}»`;

function errorDraft(row: RawRow, title: string, message: string): Draft {
  return { lines: [row.line], title, action: 'skip', productType: 'simple', errors: [message], warnings: [] };
}
