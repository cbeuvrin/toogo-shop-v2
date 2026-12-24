/**
 * Archivo de ejemplo (para llenar) y exportación de los productos de la tienda,
 * con las mismas columnas, para que exportar → editar → importar funcione.
 */
import { TOOGO_COLUMNS, type FieldKey } from './columns';
import type { Cell, WriteSheet } from './xlsx';

type RowData = Partial<Record<FieldKey, Cell>>;

const toRow = (data: RowData): Cell[] => TOOGO_COLUMNS.map((c) => data[c.key] ?? null);
const header = () => TOOGO_COLUMNS.map((c) => c.header);
const widths = () => TOOGO_COLUMNS.map((c) => c.width);

const FOTO = (name: string) => `https://www.toogo.store/assets/templates/demos/${name}.webp`;

const EXAMPLE_ROWS: RowData[] = [
  // Producto con dos variables: una fila por combinación.
  {
    name: 'Chamarra de mezclilla',
    price: 890,
    stock: 4,
    sku: 'CHAM-AZ-CH',
    category: 'Chamarras',
    var1: 'Talla',
    val1: 'CH',
    var2: 'Color',
    val2: 'Azul',
    description: 'Chamarra de mezclilla con botones metálicos y dos bolsas al frente.',
    photos: FOTO('bazar-chaqueta'),
    status: 'Activo',
    type: 'Producto',
  },
  { name: 'Chamarra de mezclilla', price: 890, stock: 6, sku: 'CHAM-AZ-M', val1: 'M', val2: 'Azul' },
  { name: 'Chamarra de mezclilla', price: 920, stock: 2, sku: 'CHAM-AZ-G', val1: 'G', val2: 'Azul' },
  { name: 'Chamarra de mezclilla', price: 890, stock: 3, sku: 'CHAM-NE-CH', val1: 'CH', val2: 'Negro' },
  { name: 'Chamarra de mezclilla', price: 890, stock: 0, sku: 'CHAM-NE-M', val1: 'M', val2: 'Negro' },
  // Producto con una variable.
  {
    name: 'Jeans rectos',
    price: 650,
    stock: 5,
    sku: 'JEAN-28',
    category: 'Pantalones',
    var1: 'Talla',
    val1: '28',
    description: 'Corte recto, tiro medio. Mezclilla 100 % algodón.',
    photos: FOTO('bazar-jeans'),
  },
  { name: 'Jeans rectos', price: 650, stock: 8, sku: 'JEAN-30', val1: '30' },
  { name: 'Jeans rectos', price: 650, stock: 4, sku: 'JEAN-32', val1: '32' },
  // Productos sin variantes: una sola fila.
  {
    name: 'Suéter tejido',
    price: 720,
    salePrice: 590,
    stock: 10,
    sku: 'SUE-001',
    category: 'Suéteres',
    description: 'Suéter tejido a mano, cálido y ligero.',
    photos: FOTO('bazar-sueter'),
  },
  {
    name: 'Lentes de sol',
    price: 450,
    stock: 15,
    sku: 'LEN-001',
    category: 'Accesorios',
    description: 'Armazón ligero con protección UV400.',
    photos: FOTO('bazar-lentes'),
  },
  {
    name: 'Cuaderno de notas',
    price: 180,
    stock: 30,
    category: 'Papelería',
    photos: FOTO('glow-cuadernos'),
    status: 'Oculto',
  },
  // Servicios: sin existencias. Sin precio = «A cotizar».
  {
    name: 'Ajuste de prendas',
    price: 150,
    category: 'Servicios',
    description: 'Ajustamos el largo o el ancho de tu prenda en 48 horas.',
    type: 'Servicio',
  },
  { name: 'Diseño de uniforme', category: 'Servicios', description: 'Cotizamos según cantidad y bordado.', type: 'Servicio' },
];

const INSTRUCTIONS: Cell[][] = [
  ['Cómo llenar el archivo de productos'],
  [''],
  ['Columna', '¿Es obligatoria?', 'Qué poner'],
  ['Nombre', 'Sí', 'El nombre del producto como lo verán tus clientes.'],
  ['Precio', 'Sí (menos en servicios)', 'Solo el número, en pesos: 250 o 1250.50. En un servicio, déjalo vacío para que diga «A cotizar».'],
  ['Precio de oferta', 'No', 'Si lo llenas, la tienda muestra el precio normal tachado. Debe ser menor que el Precio.'],
  ['Existencias', 'No', 'Cuántas piezas tienes. Si queda vacío o en 0, el producto se verá «Agotado».'],
  ['SKU', 'No', 'Tu código del producto. Sirve para actualizarlo después sin duplicarlo.'],
  ['Categoría', 'No', 'Por ejemplo «Playeras». Si todavía no existe en tu tienda, se crea sola.'],
  ['Variable 1 y Valor 1', 'Solo si tiene variantes', 'Por ejemplo Variable 1 = Talla y Valor 1 = M. Hay hasta 3 variables (Talla, Color, Material…).'],
  ['Descripción', 'No', 'El texto que verá tu cliente al abrir el producto.'],
  ['Fotos', 'No', 'Enlaces a las fotos (empiezan con https://), separados por coma. Hasta 4 por producto. Sirven enlaces de Google Drive o Dropbox compartidos con «cualquiera con el enlace».'],
  ['Estado', 'No', '«Activo» se ve en la tienda; «Oculto» queda guardado pero no se ve. Si lo dejas vacío, queda activo.'],
  ['Tipo', 'No', '«Producto» o «Servicio». Un servicio no lleva existencias y el botón abre WhatsApp.'],
  [''],
  ['Productos con variantes (talla, color…)'],
  ['', '', 'Usa una fila por cada combinación, todas con el mismo Nombre. Cada fila lleva su Precio, Existencias y SKU.'],
  ['', '', 'Los nombres de las variables (Talla, Color) basta escribirlos en la primera fila del producto.'],
  ['', '', 'La descripción, la categoría y las fotos también van solo en la primera fila.'],
  [''],
  ['Para actualizar productos que ya tienes'],
  ['', '', 'Descarga tus productos desde el panel, cambia lo que quieras y vuelve a subir el archivo.'],
  ['', '', 'Si el producto ya existe (mismo SKU, o mismo nombre si no tiene SKU), se actualiza en lugar de duplicarse.'],
  ['', '', 'Una celda vacía no borra nada: deja el dato como estaba.'],
  ['', '', 'En un producto con variantes, las variantes quedan como vienen en el archivo.'],
  [''],
  ['Antes de guardar, el panel te muestra qué se va a crear y qué se va a actualizar, y te marca lo que falte corregir.'],
];

export function exampleSheets(): WriteSheet[] {
  return [
    { name: 'Productos', rows: [header(), ...EXAMPLE_ROWS.map(toRow)], widths: widths(), header: true },
    { name: 'Instrucciones', rows: INSTRUCTIONS, widths: [22, 24, 110], wrap: true },
  ];
}

export function exampleCsvRows(): Cell[][] {
  return [header(), ...EXAMPLE_ROWS.map(toRow)];
}

// ─── Exportar ───────────────────────────────────────────────────────────────

export interface ExportProduct {
  title: string;
  description: string | null;
  price_mxn: number | null;
  sale_price_mxn: number | null;
  stock: number | null;
  sku: string | null;
  status: string | null;
  product_type: string | null;
  category: string | null;
  images: string[];
  /** Nombres de las variables en el orden del producto. */
  variableNames: string[];
  variations: { combination: Record<string, string>; price_modifier: number | null; stock: number | null; sku: string | null }[];
}

export function exportRows(products: ExportProduct[]): Cell[][] {
  const rows: Cell[][] = [header()];
  for (const p of products) {
    const common: RowData = {
      name: p.title,
      category: p.category,
      description: p.description || null,
      photos: p.images.length ? p.images.join(', ') : null,
      status: p.status === 'active' ? 'Activo' : 'Oculto',
      type: p.product_type === 'service' ? 'Servicio' : 'Producto',
    };
    if (p.product_type === 'variable' && p.variations.length) {
      const names = p.variableNames.length
        ? p.variableNames.filter((n) => p.variations.some((v) => n in (v.combination ?? {})))
        : [];
      // Variables que aparecen en las combinaciones pero no en la lista (renombradas).
      for (const v of p.variations) for (const k of Object.keys(v.combination ?? {})) if (!names.includes(k)) names.push(k);
      const vars = names.slice(0, 3);
      p.variations.forEach((v, i) => {
        const data: RowData = i === 0 ? { ...common } : { name: p.title };
        vars.forEach((n, j) => {
          if (i === 0) data[`var${j + 1}` as FieldKey] = n;
          data[`val${j + 1}` as FieldKey] = v.combination?.[n] ?? null;
        });
        const price = v.price_modifier && v.price_modifier > 0 ? v.price_modifier : p.price_mxn;
        data.price = price && price > 0 ? price : null;
        data.stock = v.stock ?? 0;
        data.sku = v.sku || null;
        rows.push(toRow(data));
      });
    } else {
      const isQuote = p.product_type === 'service' && !p.price_mxn;
      rows.push(
        toRow({
          ...common,
          price: isQuote ? null : p.price_mxn,
          salePrice: p.sale_price_mxn && p.sale_price_mxn > 0 ? p.sale_price_mxn : null,
          stock: p.product_type === 'service' ? null : p.stock ?? 0,
          sku: p.sku || null,
        }),
      );
    }
  }
  return rows;
}

export function exportSheets(products: ExportProduct[]): WriteSheet[] {
  return [
    { name: 'Productos', rows: exportRows(products), widths: widths(), header: true },
    { name: 'Instrucciones', rows: INSTRUCTIONS, widths: [22, 24, 110], wrap: true },
  ];
}
