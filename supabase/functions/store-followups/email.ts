// Correo de recordatorio para tiendas inactivas (lo usa store-followups).
// Dice lo que le falta a ESA tienda, igual que Toogi en el panel.

export type FollowupStep = 'product' | 'sales' | 'share';

export interface FollowupData {
  storeName: string;
  host: string;
  step: FollowupStep;
  /** 1, 2 o 3 dentro de la racha sin entrar; el 3 es el último. */
  attempt: number;
  /** Productos de ejemplo que todavía tiene. */
  examples: number;
  viaGoogle: boolean;
  unsubUrl: string;
}

const BLUE = '#2671DE';
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function followupEmail(d: FollowupData): { subject: string; html: string } {
  const name = esc(d.storeName);
  const host = esc(d.host);
  const panel = `https://${d.host}/dashboard`;
  const store = `https://${d.host}`;

  const copy = {
    product: d.examples > 0
      ? {
        subject: `${d.storeName}: cambia los productos de ejemplo por los tuyos`,
        title: 'Tu tienda ya está en línea',
        body: `<strong>${name}</strong> todavía muestra productos de ejemplo. Cámbialos por los tuyos: desde tu panel, mándale a Toogi la foto de un producto y él arma la ficha por ti, con nombre, descripción y precio.`,
        cta: 'Subir mi primer producto',
      }
      : {
        subject: `${d.storeName} solo necesita tu primer producto`,
        title: 'Tu tienda ya está en línea',
        body: `A <strong>${name}</strong> solo le falta tu primer producto. Desde tu panel, mándale a Toogi la foto de lo que vendes y él arma la ficha por ti, con nombre, descripción y precio.`,
        cta: 'Subir mi primer producto',
      },
    sales: {
      subject: `Falta un paso para que ${d.storeName} reciba pedidos`,
      title: 'Ya casi puedes vender',
      body: `<strong>${name}</strong> ya tiene productos. Solo falta elegir cómo te van a pagar: por WhatsApp, y cada pedido te llega a tu teléfono, o con Mercado Pago, para cobrar con tarjeta. Toma un par de minutos.`,
      cta: 'Elegir cómo cobrar',
    },
    share: {
      subject: `${d.storeName} está lista para vender`,
      title: 'Tu tienda está lista',
      body: `<strong>${name}</strong> ya tiene productos y forma de cobrar. Ahora falta que tus clientes la conozcan: comparte tu enlace en tu WhatsApp, en Instagram o en Facebook.`,
      cta: 'Compartir mi tienda',
    },
  }[d.step];

  const intro = d.attempt === 2
    ? 'Hola, te escribimos hace unos días sobre tu tienda.'
    : 'Hola,';
  const last = d.attempt >= 3
    ? `<p style="margin: 0 0 24px; color: #4a5568; font-size: 16px; line-height: 1.6;">Es el último recordatorio que te mandamos. Tu tienda sigue en línea y no se borra nada: cuando quieras retomarla, aquí estará.</p>`
    : '';
  const shareBox = d.step === 'share'
    ? `<div style="margin: 0 0 28px; background-color: #f7fafc; border-radius: 12px; padding: 18px 20px; text-align: center;">
                <div style="color: #718096; font-size: 13px; margin-bottom: 6px;">Tu enlace</div>
                <a href="${store}" style="color: ${BLUE}; font-size: 18px; font-weight: 700; text-decoration: none;">${host}</a>
              </div>`
    : '';
  const login = d.viaGoogle
    ? 'Para entrar a tu panel toca <strong>Continuar con Google</strong> con este mismo correo.'
    : 'Para entrar a tu panel usa tu correo y tu contraseña. Si no la recuerdas, toca <strong>¿Olvidaste tu contraseña?</strong> y te mandamos un enlace para crear una nueva.';
  const p = 'margin: 0 0 20px; color: #4a5568; font-size: 16px; line-height: 1.6;';

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(copy.subject)}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc;">
  <div style="display: none; max-height: 0px; overflow: hidden;">${esc(copy.title)}. ${esc(copy.cta)} desde tu panel.</div>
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
              <h1 style="margin: 0; color: #1a202c; font-size: 26px; font-weight: 800; line-height: 1.25;">${esc(copy.title)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px;">
              <p style="${p}">${intro}</p>
              <p style="margin: 0 0 28px; color: #4a5568; font-size: 16px; line-height: 1.6;">${copy.body}</p>
              ${shareBox}
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="center" style="padding: 0 0 32px;">
                    <a href="${panel}" style="display: inline-block; background-color: ${BLUE}; color: #ffffff; padding: 14px 36px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">${esc(copy.cta)}</a>
                  </td>
                </tr>
              </table>
              ${last}
              <div style="background-color: #eaf2fd; border-left: 4px solid ${BLUE}; border-radius: 8px; padding: 16px 20px; color: #2d3748; font-size: 14px; line-height: 1.6;">
                <div style="margin-bottom: 6px;">Tu panel está en <a href="${panel}" style="color: ${BLUE}; font-weight: 600; text-decoration: none;">${host}/dashboard</a></div>
                ${login}
              </div>
              <p style="margin: 28px 0 0; color: #4a5568; font-size: 16px; line-height: 1.6;">¿Necesitas ayuda? Contesta este correo y te ayudamos.</p>
              <p style="margin: 24px 0 0; color: #4a5568; font-size: 16px; line-height: 1.6;">Un saludo,<br><strong>El equipo de Toogo</strong></p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 40px 40px; text-align: center; border-top: 2px solid #f1f5f9;">
              <p style="margin: 0 0 12px; color: #a0aec0; font-size: 12px;">© ${new Date().getFullYear()} Toogo Store · Creando tiendas increíbles para emprendedores</p>
              <p style="margin: 0; color: #a0aec0; font-size: 11px; line-height: 1.6;">Recibes este correo porque tienes una tienda en Toogo.
                Si no quieres recibir más recordatorios, <a href="${esc(d.unsubUrl)}" style="color: ${BLUE}; text-decoration: underline;">date de baja aquí</a>.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  return { subject: copy.subject, html };
}
