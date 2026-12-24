/**
 * Columnas del archivo de productos: los encabezados de Toogo y los nombres con
 * que llegan de otros lados (WooCommerce en español o inglés, Shopify y hojas
 * hechas a mano), para que el vendedor no tenga que renombrar nada.
 */
import type { Cell } from './xlsx';

export type FieldKey =
  | 'name'
  | 'price'
  | 'salePrice'
  | 'stock'
  | 'sku'
  | 'category'
  | 'var1'
  | 'val1'
  | 'var2'
  | 'val2'
  | 'var3'
  | 'val3'
  | 'description'
  | 'shortDescription'
  | 'photos'
  | 'status'
  | 'type'
  | 'parent'
  | 'id';

/** Encabezados que escribe Toogo (ejemplo y exportación), en este orden. */
export const TOOGO_COLUMNS: { key: FieldKey; header: string; width: number }[] = [
  { key: 'name', header: 'Nombre', width: 30 },
  { key: 'price', header: 'Precio', width: 10 },
  { key: 'salePrice', header: 'Precio de oferta', width: 16 },
  { key: 'stock', header: 'Existencias', width: 12 },
  { key: 'sku', header: 'SKU', width: 16 },
  { key: 'category', header: 'Categoría', width: 18 },
  { key: 'var1', header: 'Variable 1', width: 12 },
  { key: 'val1', header: 'Valor 1', width: 10 },
  { key: 'var2', header: 'Variable 2', width: 12 },
  { key: 'val2', header: 'Valor 2', width: 10 },
  { key: 'var3', header: 'Variable 3', width: 12 },
  { key: 'val3', header: 'Valor 3', width: 10 },
  { key: 'description', header: 'Descripción', width: 40 },
  { key: 'photos', header: 'Fotos', width: 50 },
  { key: 'status', header: 'Estado', width: 10 },
  { key: 'type', header: 'Tipo', width: 12 },
];

export const normHeader = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const varAliases = (n: number) => [
  `variable ${n}`,
  `opcion ${n}`,
  `nombre de la opcion ${n}`,
  `nombre de la variable ${n}`,
  `option${n} name`,
  `option ${n} name`,
  `nombre del atributo ${n}`,
  `attribute ${n} name`,
  `atributo ${n}`,
];
const valAliases = (n: number) => [
  `valor ${n}`,
  `valor de la opcion ${n}`,
  `valor de la variable ${n}`,
  `option${n} value`,
  `option ${n} value`,
  `valor es del atributo ${n}`,
  `valores del atributo ${n}`,
  `valor del atributo ${n}`,
  `attribute ${n} value s`,
  `attribute ${n} values`,
  `attribute ${n} value`,
];

/** Nombres aceptados por campo, ya normalizados. El primero gana si hay dos. */
export const ALIASES: Record<FieldKey, string[]> = {
  name: ['nombre', 'nombre del producto', 'nombre producto', 'producto', 'titulo', 'title', 'name', 'product name'],
  price: [
    'precio',
    'precio normal',
    'precio regular',
    'regular price',
    'price',
    'precio mxn',
    'precio de venta',
    'variant price',
    'precio unitario',
  ],
  salePrice: [
    'precio de oferta',
    'precio oferta',
    'oferta',
    'precio rebajado',
    'sale price',
    'precio con descuento',
    'precio de promocion',
  ],
  stock: [
    'existencias',
    'stock',
    'inventario',
    'cantidad',
    'cantidad en stock',
    'inventory',
    'variant inventory qty',
    'unidades',
    'piezas',
  ],
  sku: ['sku', 'codigo', 'clave', 'variant sku', 'referencia', 'codigo sku'],
  category: ['categoria', 'categorias', 'category', 'categories', 'coleccion', 'departamento'],
  var1: varAliases(1),
  val1: valAliases(1),
  var2: varAliases(2),
  val2: valAliases(2),
  var3: varAliases(3),
  val3: valAliases(3),
  description: ['descripcion', 'description', 'body html', 'body', 'detalle', 'descripcion larga'],
  shortDescription: ['descripcion corta', 'short description'],
  photos: [
    'fotos',
    'foto',
    'imagenes',
    'imagen',
    'images',
    'image',
    'image src',
    'url de imagen',
    'url imagen',
    'fotos url',
    'urls de fotos',
    'foto url',
  ],
  status: ['estado', 'status', 'publicado', 'published', 'visible'],
  type: ['tipo', 'type', 'tipo de producto'],
  parent: ['superior', 'parent', 'padre', 'producto principal'],
  id: ['id'],
};

const LOOKUP = new Map<string, { key: FieldKey; rank: number }>();
for (const [key, list] of Object.entries(ALIASES) as [FieldKey, string[]][]) {
  list.forEach((alias, rank) => {
    if (!LOOKUP.has(alias)) LOOKUP.set(alias, { key, rank });
  });
}

export interface ColumnMap {
  headerRow: number; // índice (0) de la fila de encabezados
  /** Por campo, columnas que lo traen, de la preferida a la menos. */
  fields: Partial<Record<FieldKey, number[]>>;
  ignored: string[];
}

export function mapColumns(rows: Cell[][]): ColumnMap | null {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const row = rows[r] ?? [];
    const found: { key: FieldKey; rank: number; col: number }[] = [];
    const ignored: string[] = [];
    row.forEach((cell, col) => {
      const raw = String(cell ?? '').trim();
      if (!raw) return;
      // "Precio (MXN) *" → "precio"; se prueba completo y sin lo de paréntesis.
      const hit = LOOKUP.get(normHeader(raw)) ?? LOOKUP.get(normHeader(raw.replace(/\(.*?\)|\*/g, '')));
      if (hit) found.push({ ...hit, col });
      else ignored.push(raw);
    });
    if (found.some((f) => f.key === 'name') && new Set(found.map((f) => f.key)).size >= 2) {
      const fields: ColumnMap['fields'] = {};
      for (const f of found.sort((a, b) => a.rank - b.rank)) (fields[f.key] ??= []).push(f.col);
      return { headerRow: r, fields, ignored };
    }
  }
  return null;
}

/** Texto de una celda: números sin ".0" ni errores de punto flotante. */
export const cellText = (cell: Cell | undefined): string => {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number') return String(Math.round(cell * 1e8) / 1e8);
  return String(cell).replace(/\u00a0/g, ' ').trim();
};

export interface RawRow {
  /** Número de fila como lo ve el vendedor en Excel (1 = encabezados). */
  line: number;
  get: (key: FieldKey) => string;
  getCell: (key: FieldKey) => Cell;
}

export function readRows(rows: Cell[][], map: ColumnMap): RawRow[] {
  const out: RawRow[] = [];
  for (let r = map.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const pick = (key: FieldKey): Cell => {
      for (const col of map.fields[key] ?? []) {
        const v = row[col];
        if (v !== null && v !== undefined && cellText(v) !== '') return v;
      }
      return null;
    };
    const used = Object.values(map.fields).flat();
    if (!used.some((col) => cellText(row[col as number]) !== '')) continue; // fila vacía
    out.push({ line: r + 1, get: (k) => cellText(pick(k)), getCell: pick });
  }
  return out;
}
