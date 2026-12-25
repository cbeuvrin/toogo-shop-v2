// Correo «tu carrito te está esperando» al comprador, a nombre de la tienda
// (lo usa abandoned-carts). Sin la marca de Toogo arriba: el comprador conoce
// la tienda, no a Toogo.

export interface CartItem {
  title: string;
  variant: string | null;
  quantity: number;
  price: number;
  image: string | null;
}

export interface Coupon {
  code: string;
  discount_type: 'percentage' | 'fixed_amount' | string;
  discount_value: number;
  max_discount: number | null;
}

export interface CartEmailData {
  stage: 1 | 2;
  storeName: string;
  logoUrl: string | null;
  name: string | null;
  items: CartItem[];
  subtotal: number;
  coupon: Coupon | null;
  cartUrl: string;
  unsubUrl: string;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** $1,940 o $1,940.50 */
export const money = (n: number) => {
  const v = Math.round(Number(n || 0) * 100) / 100;
  return `$${v.toLocaleString('es-MX', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
};

/** «10% de descuento» · «$100 de descuento» */
export const discountLabel = (c: Coupon) =>
  c.discount_type === 'percentage'
    ? `${Number(c.discount_value)}% de descuento${c.max_discount ? ` (hasta ${money(c.max_discount)})` : ''}`
    : `${money(c.discount_value)} de descuento`;

/** Solo el primer nombre, para el saludo. */
export const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] ?? '';

const itemName = (i: CartItem) => (i.variant ? `${i.title} (${i.variant})` : i.title);
const MAX_ROWS = 8;

export function cartEmail(d: CartEmailData): { subject: string; html: string } {
  const store = esc(d.storeName);
  const subject = d.stage === 1
    ? `Tu carrito en ${d.storeName} te está esperando`
    : d.coupon
      ? `${discountLabel(d.coupon).replace(/ \(hasta .*\)$/, '')} para terminar tu compra en ${d.storeName}`
      : `Tu carrito en ${d.storeName} sigue guardado`;
  const heading = d.stage === 1 ? 'Tu carrito te está esperando' : d.coupon ? 'Un descuento para terminar tu compra' : 'Tu carrito sigue guardado';
  const hi = firstName(d.name);
  const p = 'margin: 0 0 18px; color: #374151; font-size: 16px; line-height: 1.6;';
  const intro = d.stage === 1
    ? `Dejaste estos productos en tu carrito de <strong>${store}</strong>. Los guardamos para que termines tu compra cuando quieras:`
    : `Tus productos de <strong>${store}</strong> siguen en tu carrito:`;
  const rows = d.items.slice(0, MAX_ROWS).map((i) => `
                <tr>
                  <td width="64" style="padding: 12px 14px 12px 0; border-bottom: 1px solid #f1f5f9; vertical-align: middle;">
                    ${i.image
                      ? `<img src="${esc(i.image)}" alt="" width="64" height="64" style="display: block; width: 64px; height: 64px; object-fit: cover; border-radius: 8px; background-color: #f3f4f6;">`
                      : '<div style="width: 64px; height: 64px; border-radius: 8px; background-color: #f3f4f6;"></div>'}
                  </td>
                  <td style="padding: 12px 0; border-bottom: 1px solid #f1f5f9; vertical-align: middle; color: #111827; font-size: 15px; line-height: 1.4;">
                    ${esc(i.title)}${i.variant ? `<br><span style="color: #6b7280; font-size: 13px;">${esc(i.variant)}</span>` : ''}
                    ${i.quantity > 1 ? `<br><span style="color: #6b7280; font-size: 13px;">${i.quantity} piezas</span>` : ''}
                  </td>
                  <td style="padding: 12px 0 12px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; text-align: right; white-space: nowrap; color: #111827; font-size: 15px;">${money(i.price * i.quantity)}</td>
                </tr>`).join('');
  const more = d.items.length > MAX_ROWS
    ? `<p style="margin: 0 0 18px; color: #6b7280; font-size: 14px;">Y ${d.items.length - MAX_ROWS} ${d.items.length - MAX_ROWS === 1 ? 'producto' : 'productos'} más.</p>`
    : '';
  const coupon = d.coupon ? `
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin: 0 0 24px;">
                <tr>
                  <td style="padding: 18px 20px; background-color: #f9fafb; border: 1px dashed #d1d5db; border-radius: 10px; text-align: center;">
                    <p style="margin: 0 0 6px; color: #374151; font-size: 15px;">Usa el cupón</p>
                    <p style="margin: 0 0 6px; color: #111827; font-size: 22px; font-weight: 700; letter-spacing: 1px;">${esc(d.coupon.code)}</p>
                    <p style="margin: 0; color: #374151; font-size: 15px;">y obtén ${esc(discountLabel(d.coupon))}. Ya va puesto en tu carrito.</p>
                  </td>
                </tr>
              </table>` : '';
  const logo = d.logoUrl
    ? `<img src="${esc(d.logoUrl)}" alt="${store}" style="max-height: 56px; max-width: 220px; width: auto; height: auto; margin: 0;">`
    : `<p style="margin: 0; color: #111827; font-size: 22px; font-weight: 700;">${store}</p>`;
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(subject)}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc;">
  <div style="display: none; max-height: 0px; overflow: hidden;">${esc(d.items.slice(0, 3).map(itemName).join(', '))}${d.items.length > 3 ? ' y más' : ''}.</div>
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
    <tr>
      <td style="padding: 32px 16px;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);">
          <tr>
            <td style="padding: 32px 32px 24px; text-align: center; border-bottom: 1px solid #f1f5f9;">
              ${logo}
            </td>
          </tr>
          <tr>
            <td style="padding: 32px;">
              <h1 style="margin: 0 0 20px; color: #111827; font-size: 24px; font-weight: 700; line-height: 1.3;">${heading}</h1>
              <p style="${p}">${hi ? `Hola ${esc(hi)}:` : 'Hola:'}</p>
              <p style="${p}">${intro}</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin: 0 0 8px;">${rows}
                <tr>
                  <td></td>
                  <td style="padding: 14px 0 0; color: #374151; font-size: 15px;">Subtotal</td>
                  <td style="padding: 14px 0 0 12px; text-align: right; white-space: nowrap; color: #111827; font-size: 16px; font-weight: 700;">${money(d.subtotal)}</td>
                </tr>
              </table>
              ${more}
              <div style="height: 16px;"></div>
              ${coupon}
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="center" style="padding: 0 0 24px;">
                    <a href="${esc(d.cartUrl)}" style="display: inline-block; background-color: #111827; color: #ffffff; padding: 14px 36px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">Terminar mi compra</a>
                  </td>
                </tr>
              </table>
              <p style="margin: 0; color: #6b7280; font-size: 14px; line-height: 1.6;">Los precios y las existencias pueden cambiar. Si tienes una duda, responde a este correo y te contesta ${store}.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px 28px; text-align: center; border-top: 1px solid #f1f5f9;">
              <p style="margin: 0 0 8px; color: #9ca3af; font-size: 12px; line-height: 1.6;">Te llegó porque empezaste una compra en ${store} con este correo. <a href="${esc(d.unsubUrl)}" style="color: #9ca3af; text-decoration: underline;">No quiero más recordatorios</a></p>
              <p style="margin: 0; color: #9ca3af; font-size: 12px;">Tienda hecha con Toogo</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  return { subject, html };
}
