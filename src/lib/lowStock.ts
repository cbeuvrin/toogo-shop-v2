// Alertas de inventario bajo (planes Basic y Premium). La base decide qué está
// bajo (low_stock_overview), guarda el límite (low_stock_save) y le dice a
// Toogi qué se empezó a acabar (low_stock_toogi). Ver la migración
// 20261224220000_inventario_bajo.sql.
import { supabase } from '@/integrations/supabase/client';

export interface LowStockItem {
  product_id: string;
  variation_id: string | null;
  title: string;
  variant: string | null;
  stock: number;
  image: string | null;
}

export interface LowStockOverview {
  /** Plan Basic o Premium (en gratis no hay lista, solo cuántos). */
  paid: boolean;
  threshold: number;
  /** Correo al dueño encendido. */
  email: boolean;
  /** Quien mira puede cambiar el correo (el dueño o soporte). */
  can_email: boolean;
  count: number;
  /** Cuántos están en 0. */
  out: number;
  items: LowStockItem[];
}

export interface ToogiStock {
  count: number;
  threshold: number;
  items: { title: string; variant: string | null; stock: number; is_variant: boolean }[];
}

// Las funciones nuevas aún no están en los tipos generados de Supabase.
type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};
const rpc = supabase as unknown as RpcClient;

export async function loadLowStock(tenantId: string): Promise<LowStockOverview | null> {
  const { data, error } = await rpc.rpc('low_stock_overview', { _tenant_id: tenantId });
  if (error) {
    // Antes de publicar la base, la función no existe: no se muestra nada.
    console.warn('[inventario] low_stock_overview', error.message);
    return null;
  }
  return (data as LowStockOverview | null) ?? null;
}

export async function saveLowStock(tenantId: string, threshold: number, email?: boolean): Promise<LowStockOverview> {
  const { data, error } = await rpc.rpc('low_stock_save', { _tenant_id: tenantId, _threshold: threshold, _email: email ?? null });
  if (error) throw new Error(error.message);
  return data as LowStockOverview;
}

/** Lo que Toogi tiene que decir (una sola vez); null si no hay nada nuevo. */
export async function toogiLowStock(tenantId: string): Promise<ToogiStock | null> {
  const { data, error } = await rpc.rpc('low_stock_toogi', { _tenant_id: tenantId });
  if (error) return null;
  return (data as ToogiStock | null) ?? null;
}

export const stockLabel = (stock: number) => (stock <= 0 ? 'Agotado' : stock === 1 ? 'Queda 1' : `Quedan ${stock}`);
export const itemName = (i: { title: string; variant: string | null }) => (i.variant ? `${i.title} (${i.variant})` : i.title);

/** Lo que dice Toogi en el chat: corto, con los primeros tres. */
export function toogiStockMessage(s: ToogiStock): string {
  const shown = s.items.slice(0, 3).map((i) => `«${itemName(i)}» (${i.stock <= 0 ? 'agotado' : i.stock === 1 ? 'queda 1' : `quedan ${i.stock}`})`);
  const rest = s.count - shown.length;
  const list = shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')}${rest > 0 ? ', ' : ' y '}${shown[shown.length - 1]}${rest > 0 ? ` y ${rest} más` : ''}`;
  const one = s.items[0];
  const first = s.count === 1
    ? (one.stock <= 0 ? `Se agotó «${itemName(one)}».` : `Se está acabando «${itemName(one)}»: ${one.stock === 1 ? 'queda 1' : `quedan ${one.stock}`}.`)
    : `Se están acabando ${s.count} productos: ${list}.`;
  const anyVariant = s.items.some((i) => i.is_variant);
  const help = anyVariant
    ? 'Cuando te lleguen, dime cuántas y yo cambio las existencias de los productos sin variantes; las de variantes se cambian en Productos.'
    : 'Cuando te lleguen, dime cuántas y yo cambio las existencias.';
  return `${first} ${help}`;
}
