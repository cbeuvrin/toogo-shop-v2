// Compra de solo el dominio (tiendas con plan de pago), desde «Mis dominios».
//
// El pedido vive en platform_orders (order_type 'domain'). Con el pago aprobado
// se registra el dominio UNA sola vez: el primero que pasa el pedido de
// 'pending' a 'paid' es el único que llama a Openprovider. Lo usan
// domain-purchase (pago con tarjeta en el panel) y mercadopago-webhook (por si
// Mercado Pago aprueba el pago después, cuando quedó en revisión).
//
// A propósito NO importa nada: recibe el cliente de Supabase (llave del
// servidor) y se prueba sin red.

/** Terminaciones que registra Openprovider (validTlds en openprovider-domains). */
export const DOMAIN_TLDS = ['com.mx', 'com', 'mx', 'store', 'net', 'info', 'online', 'xyz', 'site', 'shop'];

/** «https://www.MiTienda.com/algo» -> «mitienda.com»; null si no es un dominio válido. */
export function cleanDomain(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const d = raw.trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '');
  const tld = DOMAIN_TLDS.find((t) => d.endsWith(`.${t}`));
  if (!tld) return null;
  const name = d.slice(0, -(tld.length + 1));
  // Un solo nombre (sin subdominios): letras, números y guiones, no al inicio ni al final.
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name)) return null;
  return `${name}.${tld}`;
}

export type FulfillResult = { ok: boolean; already?: boolean; message: string };

/**
 * Pago aprobado -> registrar el dominio del pedido (una sola vez).
 * Revisa que el pago sea de esa tienda, por el monto del pedido y en pesos.
 */
export async function fulfillDomainOrder(
  supabase: any,
  orderId: string,
  payment: { id: string | number; amount: number; currency?: string | null; tenantId?: string | null },
): Promise<FulfillResult> {
  const { data: order } = await supabase
    .from('platform_orders')
    .select('id, tenant_id, order_type, total_mxn, status, metadata')
    .eq('id', orderId)
    .maybeSingle();
  if (!order || order.order_type !== 'domain') return { ok: false, message: 'Pedido de dominio no encontrado' };
  if (payment.tenantId && payment.tenantId !== order.tenant_id) return { ok: false, message: 'El pago no es de esta tienda' };
  if (payment.currency && payment.currency !== 'MXN') return { ok: false, message: 'El pago no es en pesos' };
  if (!(Number(payment.amount) + 0.009 >= Number(order.total_mxn))) return { ok: false, message: 'El monto pagado no coincide con el pedido' };
  const domain = order.metadata?.domain;
  if (!domain) return { ok: false, message: 'El pedido no tiene dominio' };

  const now = new Date().toISOString();
  const paidMeta = { ...(order.metadata || {}), paid_at: now };
  // Solo uno gana: de pendiente a pagado. Si ya estaba pagado, no se registra otra vez.
  const { data: won } = await supabase
    .from('platform_orders')
    .update({ status: 'paid', payment_ref: String(payment.id), metadata: paidMeta, updated_at: now })
    .eq('id', orderId)
    .eq('status', 'pending')
    .select('id');
  if (!won || won.length === 0) return { ok: true, already: true, message: 'Este pedido ya estaba pagado' };

  let ok = false;
  let message = '';
  try {
    const { data, error } = await supabase.functions.invoke('openprovider-domains', {
      body: { action: 'purchase', domain, tenantId: order.tenant_id },
    });
    ok = !error && data?.status === 'success';
    message = ok ? 'Dominio registrado' : (data?.message || error?.message || 'No se pudo registrar');
  } catch (e) {
    message = (e as Error)?.message || 'No se pudo registrar';
  }
  await supabase
    .from('platform_orders')
    .update({
      metadata: { ...paidMeta, registration: ok ? 'ok' : 'error', registration_message: String(message).slice(0, 300) },
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId);
  if (!ok) console.error(`[domainOrder] Pago ${payment.id} cobrado pero el registro de ${domain} falló: ${message}`);
  return { ok, message };
}
