// Correo «¿Qué te pareció tu compra?» al comprador, a nombre de la tienda (lo
// usa review-requests). Sin la marca de Toogo arriba: el comprador conoce la
// tienda, no a Toogo. Pregunta primero cómo lo atendió la tienda y luego por
// cada producto (si queda alguno por calificar). Cada estrella abre la tienda
// con esa calificación ya puesta.

export interface ReviewItem {
  product_id: string;
  title: string;
  image: string | null;
}

export interface ReviewEmailData {
  storeName: string;
  logoUrl: string | null;
  name: string | null;
  items: ReviewItem[];
  /** Liga a la tienda para calificar (sin producto ni estrellas). */
  reviewUrl: string;
  unsubUrl: string;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Solo el primer nombre, para el saludo. */
export const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] ?? '';

/** La liga de una estrella: producto y calificación ya elegidos. */
export const starUrl = (reviewUrl: string, productId: string, stars: number) =>
  `${reviewUrl}&p=${encodeURIComponent(productId)}&e=${stars}`;

/** La liga de una estrella de la tienda. */
export const shopStarUrl = (reviewUrl: string, stars: number) => `${reviewUrl}&s=${stars}`;

const MAX_ROWS = 6;
const STAR = '#f5a524';

export function reviewEmail(d: ReviewEmailData): { subject: string; html: string } {
  const store = esc(d.storeName);
  const subject = `¿Qué te pareció tu compra en ${d.storeName}?`;
  const hi = firstName(d.name);
  const p = 'margin: 0 0 18px; color: #374151; font-size: 16px; line-height: 1.6;';
  const one = d.items.length === 1;
  const none = d.items.length === 0;
  const intro = none
    ? `Gracias por comprar en <strong>${store}</strong>. Toca las estrellas para calificar:`
    : `Gracias por comprar en <strong>${store}</strong>. Son dos preguntas rápidas; toca las estrellas:`;
  const starLinks = (url: (n: number) => string, size: number) => [1, 2, 3, 4, 5].map((n) =>
    `<a href="${esc(url(n))}" title="${n} ${n === 1 ? 'estrella' : 'estrellas'}" style="color: ${STAR}; font-size: ${size}px; line-height: 1; text-decoration: none; padding: 0 2px;">&#9733;</a>`).join('');
  const stars = (pid: string) => starLinks((n) => starUrl(d.reviewUrl, pid, n), 28);
  const shopBox = `
              <div style="background-color: #f8fafc; border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px 18px; margin: 0 0 24px;">
                <p style="margin: 0 0 8px; color: #111827; font-size: 16px; font-weight: 600;">${none ? '' : '1. '}¿Cómo te atendió ${store}?</p>
                <div style="white-space: nowrap;">${starLinks((n) => shopStarUrl(d.reviewUrl, n), 30)}</div>
                <p style="margin: 8px 0 0; color: #6b7280; font-size: 13px;">Entrega, atención y empaque.</p>
              </div>`;
  const itemsTitle = none ? '' : `
              <p style="margin: 0 0 4px; color: #111827; font-size: 16px; font-weight: 600;">2. ${one ? '¿Y tu producto?' : '¿Y tus productos?'}</p>`;
  const rows = d.items.slice(0, MAX_ROWS).map((i) => `
                <tr>
                  <td width="64" style="padding: 14px 14px 14px 0; border-bottom: 1px solid #f1f5f9; vertical-align: middle;">
                    ${i.image
                      ? `<img src="${esc(i.image)}" alt="" width="64" height="64" style="display: block; width: 64px; height: 64px; object-fit: cover; border-radius: 8px; background-color: #f3f4f6;">`
                      : '<div style="width: 64px; height: 64px; border-radius: 8px; background-color: #f3f4f6;"></div>'}
                  </td>
                  <td style="padding: 14px 0; border-bottom: 1px solid #f1f5f9; vertical-align: middle;">
                    <p style="margin: 0 0 6px; color: #111827; font-size: 15px; line-height: 1.4;">${esc(i.title)}</p>
                    <div style="white-space: nowrap;">${stars(i.product_id)}</div>
                  </td>
                </tr>`).join('');
  const more = d.items.length > MAX_ROWS
    ? `<p style="margin: 0 0 18px; color: #6b7280; font-size: 14px;">Y ${d.items.length - MAX_ROWS} ${d.items.length - MAX_ROWS === 1 ? 'producto' : 'productos'} más en la tienda.</p>`
    : '';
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
  <div style="display: none; max-height: 0px; overflow: hidden;">Tu opinión ayuda a otros clientes de ${store}.</div>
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
              <h1 style="margin: 0 0 20px; color: #111827; font-size: 24px; font-weight: 700; line-height: 1.3;">¿Qué te pareció tu compra?</h1>
              <p style="${p}">${hi ? `Hola ${esc(hi)}:` : 'Hola:'}</p>
              <p style="${p}">${intro}</p>${shopBox}${itemsTitle}
              ${none ? '' : `<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin: 0 0 8px;">${rows}
              </table>`}
              ${more}
              <div style="height: 16px;"></div>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="center" style="padding: 0 0 24px;">
                    <a href="${esc(d.reviewUrl)}" style="display: inline-block; background-color: #111827; color: #ffffff; padding: 14px 36px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">Calificar mi compra</a>
                  </td>
                </tr>
              </table>
              <p style="margin: 0; color: #6b7280; font-size: 14px; line-height: 1.6;">Lo que nos cuentes sale en la tienda con tu nombre (nunca con tu correo) cuando ${store} lo revisa. Si todavía no te llega tu pedido, puedes calificar después con esta misma liga.</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 32px 28px; text-align: center; border-top: 1px solid #f1f5f9;">
              <p style="margin: 0 0 8px; color: #9ca3af; font-size: 12px; line-height: 1.6;">Te llegó porque compraste en ${store} con este correo. <a href="${esc(d.unsubUrl)}" style="color: #9ca3af; text-decoration: underline;">No quiero más correos para calificar</a></p>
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
