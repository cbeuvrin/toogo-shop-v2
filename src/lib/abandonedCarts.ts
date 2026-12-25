// Carritos abandonados (planes Basic y Premium). La base guarda el carrito
// cuando el comprador escribe su correo en el pago (checkout_save), lo regresa
// con el enlace del correo (checkout_restore) y le dice al panel y a Toogi
// quién se fue sin comprar. Ver la migración 20261224230000_carritos_abandonados.sql.
import { supabase } from '@/integrations/supabase/client';
import type { CartItem } from '@/contexts/CartContext';

// Las funciones nuevas aún no están en los tipos generados de Supabase.
type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};
const rpc = supabase as unknown as RpcClient;

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isToken = (t: string | null | undefined): t is string => !!t && UUID_RE.test(t);

// ── En la tienda (comprador sin cuenta) ───────────────────────────────────

/** Dominio de la tienda (en pruebas locales, el de ?host=). */
export const storeHost = () => {
  try {
    const q = new URLSearchParams(window.location.search);
    return (q.get('host') || window.location.hostname).toLowerCase();
  } catch {
    return '';
  }
};
const key = (name: string) => `toogo_${name}_${storeHost().replace(/[^a-z0-9]/gi, '_')}`;
const read = (k: string) => {
  try { return localStorage.getItem(key(k)); } catch { return null; }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(key(k));
    else localStorage.setItem(key(k), v);
  } catch { /* modo privado: no pasa nada */ }
};

/** Después de comprar: la próxima compra empieza otro carrito. */
export const forgetCheckout = () => write('checkout', null);

export interface CheckoutCustomer {
  name: string;
  email: string;
  phone: string;
}

/** Guarda (o actualiza) el carrito de quien está en el pago. No falla nunca. */
export async function saveCheckout(tenantId: string, customer: CheckoutCustomer, items: CartItem[]): Promise<void> {
  const email = customer.email.trim();
  if (!tenantId || !EMAIL_RE.test(email) || items.length === 0) return;
  const token = read('checkout');
  const { data, error } = await rpc.rpc('checkout_save', {
    p_tenant_id: tenantId,
    p_token: isToken(token) ? token : null,
    p_email: email,
    p_name: customer.name,
    p_phone: customer.phone,
    p_items: items.map((i) => ({ product_id: i.id, variation_id: i.variation_id ?? null, quantity: i.quantity })),
    p_host: storeHost(),
  });
  if (error) {
    console.warn('[carrito] checkout_save', error.message);
    return;
  }
  if (typeof data === 'string' && isToken(data)) write('checkout', data);
}

/** ¿La tienda manda recordatorios? (para la nota debajo del correo). */
export async function remindersOn(tenantId: string): Promise<boolean> {
  const { data, error } = await rpc.rpc('checkout_reminders_on', { p_tenant_id: tenantId });
  return !error && data === true;
}

export interface RestoredCart {
  done: boolean;
  items: CartItem[];
  missing: number;
  customer: { name: string | null; email: string | null; phone: string | null };
  coupon: string | null;
}

export async function restoreCheckout(tenantId: string, token: string): Promise<RestoredCart | null> {
  const { data, error } = await rpc.rpc('checkout_restore', { p_tenant_id: tenantId, p_token: token });
  if (error || !data) return null;
  const r = data as Partial<RestoredCart>;
  if (r.done) return { done: true, items: [], missing: 0, customer: { name: null, email: null, phone: null }, coupon: null };
  // El token sigue siendo el de su carrito: lo que cambie en el pago actualiza la misma fila.
  write('checkout', token);
  return {
    done: false,
    items: (r.items ?? []).map((i) => ({ ...i, images: Array.isArray(i.images) ? i.images : [] })),
    missing: r.missing ?? 0,
    customer: r.customer ?? { name: null, email: null, phone: null },
    coupon: r.coupon ?? null,
  };
}

/** Datos para el pago que se abre con el enlace (se usan una vez). */
export interface CheckoutPrefill {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  coupon?: string | null;
}
export const setPrefill = (p: CheckoutPrefill) => write('prefill', JSON.stringify(p));
export const takePrefill = (): CheckoutPrefill | null => {
  const raw = read('prefill');
  if (!raw) return null;
  write('prefill', null);
  try { return JSON.parse(raw) as CheckoutPrefill; } catch { return null; }
};

// ── En el panel (Órdenes) ────────────────────────────────────────────────

export interface AbandonedItem {
  product_id: string;
  variation_id: string | null;
  quantity: number;
  title: string;
  variant: string | null;
  price: number;
  image: string | null;
}

export interface AbandonedCart {
  id: string;
  token: string;
  name: string | null;
  email: string;
  phone: string | null;
  host: string;
  items: AbandonedItem[];
  item_count: number;
  subtotal: number;
  status: 'open' | 'recovered';
  updated_at: string;
  email1_at: string | null;
  email2_at: string | null;
  clicked_at: string | null;
  contacted_at: string | null;
  closed_at: string | null;
  order_total: number | null;
  /** El comprador pidió no recibir más recordatorios. */
  no_email: boolean;
}

export interface CartsCoupon {
  id: string;
  code: string;
  discount_type: string;
  discount_value: number;
  all: boolean;
}

export interface CartsOverview {
  paid: boolean;
  store: string;
  /** Recordatorios por correo encendidos. */
  email: boolean;
  coupon_id: string | null;
  /** Quien mira puede cambiar los ajustes (dueño, soporte o Administrador). */
  can_edit: boolean;
  week: { count: number; total: number };
  recovered: { count: number; total: number };
  items: AbandonedCart[];
  coupons: CartsCoupon[];
}

export async function loadCarts(tenantId: string): Promise<CartsOverview | null> {
  const { data, error } = await rpc.rpc('checkout_overview', { _tenant_id: tenantId });
  if (error) {
    // Antes de publicar la base, la función no existe: no se muestra nada.
    console.warn('[carritos] checkout_overview', error.message);
    return null;
  }
  return (data as CartsOverview | null) ?? null;
}

export async function saveCartSettings(tenantId: string, email: boolean, couponId: string | null): Promise<CartsOverview> {
  const { data, error } = await rpc.rpc('checkout_settings_save', { _tenant_id: tenantId, _email: email, _coupon_id: couponId });
  if (error) throw new Error(error.message);
  return data as CartsOverview;
}

export async function markContacted(id: string): Promise<void> {
  await rpc.rpc('checkout_contacted', { _id: id });
}

export async function dismissCart(id: string): Promise<boolean> {
  const { data, error } = await rpc.rpc('checkout_dismiss', { _id: id });
  return !error && data === true;
}

/** $1,940 o $1,940.50 */
export const money = (n: number) => {
  const v = Math.round(Number(n || 0) * 100) / 100;
  return `$${v.toLocaleString('es-MX', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
};

export const firstName = (c: { name: string | null; email: string }) =>
  (c.name ?? '').trim().split(/\s+/)[0] || c.email.split('@')[0];

const itemName = (i: { title: string; variant: string | null }) => (i.variant ? `${i.title} (${i.variant})` : i.title);

/** «Peluche ×2, Suéter (M) y 1 más» */
export function itemsSummary(items: AbandonedItem[], max = 2): string {
  const shown = items.slice(0, max).map((i) => `${itemName(i)}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`);
  const rest = items.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} y ${rest} más`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} y ${shown[shown.length - 1]}` : shown[0] ?? '';
}

export const cartLink = (c: Pick<AbandonedCart, 'host' | 'token'>) => `https://${c.host}/?carrito=${c.token}`;

/** Número para wa.me: 10 dígitos de México llevan 52 adelante. */
export function phoneForWhatsApp(phone: string | null): string | null {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.length === 10) return `52${d}`;
  if (d.length >= 11 && d.length <= 15) return d;
  return null;
}

/** Mensaje que el vendedor le manda por WhatsApp al comprador. */
export function whatsappLink(c: AbandonedCart, store: string): string | null {
  const to = phoneForWhatsApp(c.phone);
  if (!to) return null;
  const what = c.items.length === 1 ? `«${itemName(c.items[0])}»` : 'tus productos';
  const text = `Hola ${firstName(c)}, te escribo de ${store}. Vi que dejaste ${what} en tu carrito. `
    + `Te lo guardé por si quieres terminar tu compra: ${cartLink(c)}\n¿Te ayudo con algo?`;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/** Qué pasó con el carrito, en una línea. */
export function cartStatus(c: AbandonedCart, emailOn: boolean): string {
  if (c.status === 'recovered') return `Recuperado: compró ${money(c.order_total ?? c.subtotal)}`;
  const parts: string[] = [];
  if (c.email2_at) parts.push('2 recordatorios enviados');
  else if (c.email1_at) parts.push('Recordatorio enviado');
  else if (c.no_email) parts.push('No quiere correos');
  else if (emailOn) parts.push('Recordatorio en camino');
  if (c.clicked_at) parts.push('abrió el enlace');
  if (c.contacted_at) parts.push('le escribieron por WhatsApp');
  const s = parts.join(' · ');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

// ── Toogi ────────────────────────────────────────────────────────────────

export interface ToogiCarts {
  count: number;
  total: number;
  names: string[];
  email: boolean;
}

/** Lo que Toogi tiene que decir (una sola vez); null si no hay nada nuevo. */
export async function toogiCarts(tenantId: string): Promise<ToogiCarts | null> {
  const { data, error } = await rpc.rpc('checkout_toogi', { _tenant_id: tenantId });
  if (error) return null;
  return (data as ToogiCarts | null) ?? null;
}

export function toogiCartsMessage(t: ToogiCarts): string {
  if (t.count === 1) {
    const who = t.names[0] || 'Alguien';
    return `${who} dejó su carrito de ${money(t.total)} sin terminar la compra. `
      + (t.email
        ? 'Le mando un recordatorio por correo; si quieres, también puedes escribirle por WhatsApp desde Órdenes.'
        : 'Puedes escribirle por WhatsApp desde Órdenes.');
  }
  const names = [...new Set(t.names.filter(Boolean))];
  const shown = names.slice(0, 2);
  const rest = t.count - shown.length;
  const list = shown.length === 0 ? '' : rest > 0 ? `: ${shown.join(', ')} y ${rest} más` : `: ${shown.join(' y ')}`;
  return `${t.count} personas dejaron su carrito sin terminar la compra, por ${money(t.total)} en total${list}. `
    + (t.email
      ? 'Les mando un recordatorio por correo; si quieres, también puedes escribirles por WhatsApp desde Órdenes.'
      : 'Puedes escribirles por WhatsApp desde Órdenes.');
}
