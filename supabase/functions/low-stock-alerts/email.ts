// Correo «se están acabando productos» al dueño de la tienda (lo usa low-stock-alerts).
// Mismo estilo que los demás correos de Toogo.

export interface StockItem {
  title: string;
  variant: string | null;
  stock: number;
}

export interface LowStockEmailData {
  storeName: string;
  threshold: number;
  items: StockItem[];
  /** Todo lo que hoy está en el límite o debajo (incluye lo de este correo). */
  stillLow: number;
  panelUrl: string;
  unsubUrl: string;
}

const BLUE = '#2671DE';
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const itemName = (i: StockItem) => (i.variant ? `${i.title} (${i.variant})` : i.title);
const MAX_ROWS = 15;

export function lowStockEmail(d: LowStockEmailData): { subject: string; html: string } {
  const store = esc(d.storeName);
  const n = d.items.length;
  const allOut = d.items.every((i) => i.stock <= 0);
  const subject = n === 1
    ? (allOut ? `Se agotó «${itemName(d.items[0])}» en ${d.storeName}` : `Se está acabando «${itemName(d.items[0])}» en ${d.storeName}`)
    : `Se están acabando ${n} productos en ${d.storeName}`;
  const heading = n === 1 ? (allOut ? 'Se agotó un producto' : 'Se está acabando un producto') : 'Se están acabando productos';
  const p = 'margin: 0 0 20px; color: #4a5568; font-size: 16px; line-height: 1.6;';
  const rows = d.items.slice(0, MAX_ROWS).map((i) => `
                <tr>
                  <td style="padding: 12px 0; border-bottom: 1px solid #edf2f7; color: #1a202c; font-size: 15px; line-height: 1.4;">${esc(itemName(i))}</td>
                  <td style="padding: 12px 0 12px 16px; border-bottom: 1px solid #edf2f7; text-align: right; white-space: nowrap; font-size: 15px; font-weight: 600; color: ${i.stock <= 0 ? '#c53030' : '#1a202c'};">${i.stock <= 0 ? 'Agotado' : i.stock === 1 ? 'Queda 1' : `Quedan ${i.stock}`}</td>
                </tr>`).join('');
  const more = n > MAX_ROWS ? `<p style="${p}">Y ${n - MAX_ROWS} más.</p>` : '';
  const total = d.stillLow > n
    ? `<p style="${p}">En total tienes ${d.stillLow} productos con ${d.threshold} piezas o menos. Los ves todos en tu panel.</p>`
    : '';
  const intro = d.threshold === 0
    ? `Estos productos de <strong>${store}</strong> se agotaron:`
    : `Estos productos de <strong>${store}</strong> ya tienen ${d.threshold} ${d.threshold === 1 ? 'pieza' : 'piezas'} o menos:`;
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(subject)}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc;">
  <div style="display: none; max-height: 0px; overflow: hidden;">${esc(d.items.slice(0, 3).map(itemName).join(', '))}${n > 3 ? ' y más' : ''}. Cambia las existencias cuando te lleguen.</div>
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
    <tr>
      <td style="padding: 40px 20px;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
          <tr>
            <td style="padding: 40px 40px 30px; text-align: center; border-bottom: 2px solid #f1f5f9; border-radius: 12px 12px 0 0;">
              <img src="cid:toogo-logo" alt="Toogo Store" style="height: 50px; width: auto; margin: 0;">
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 40px 28px; text-align: center; background-color: #eaf2fd;">
              <img src="cid:toogo-mascot" alt="Toogi" width="96" style="width: 96px; height: auto; display: inline-block; margin: 0 0 14px;">
              <h1 style="margin: 0; color: #1a202c; font-size: 26px; font-weight: 800; line-height: 1.25;">${heading}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px;">
              <p style="${p}">Hola,</p>
              <p style="${p}">${intro}</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin: 0 0 24px;">${rows}
              </table>
              ${more}${total}
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="center" style="padding: 4px 0 28px;">
                    <a href="${esc(d.panelUrl)}" style="display: inline-block; background-color: ${BLUE}; color: #ffffff; padding: 14px 36px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">Ver mis productos</a>
                  </td>
                </tr>
              </table>
              <p style="${p}">Cuando te lleguen más, cambia las existencias en Productos o díselo a Toogi en tu panel.</p>
              <p style="margin: 24px 0 0; color: #4a5568; font-size: 16px; line-height: 1.6;">Un saludo,<br><strong>El equipo de Toogo</strong></p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 40px 40px; text-align: center; border-top: 2px solid #f1f5f9;">
              <p style="margin: 0 0 10px; color: #a0aec0; font-size: 12px; line-height: 1.6;">Te avisamos cuando a un producto le quedan ${d.threshold} ${d.threshold === 1 ? 'pieza' : 'piezas'} o menos. Ese número lo cambias en tu panel, en Productos. <a href="${esc(d.unsubUrl)}" style="color: #a0aec0; text-decoration: underline;">Dejar de recibir estos avisos</a></p>
              <p style="margin: 0; color: #a0aec0; font-size: 12px;">© ${new Date().getFullYear()} Toogo Store · Creando tiendas increíbles para emprendedores</p>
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
