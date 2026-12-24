// Correo de invitación a ser empleado de una tienda (lo usa store-staff).
// Mismo estilo que los demás correos de Toogo.

export interface InviteEmailData {
  storeName: string;
  roleLabel: string;
  roleDescription: string;
  link: string;
  days: number;
}

const BLUE = '#2671DE';
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function inviteEmail(d: InviteEmailData): { subject: string; html: string } {
  const name = esc(d.storeName);
  const subject = `${d.storeName} te invitó a su panel de Toogo`;
  const p = 'margin: 0 0 20px; color: #4a5568; font-size: 16px; line-height: 1.6;';
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(subject)}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc;">
  <div style="display: none; max-height: 0px; overflow: hidden;">Te invitaron a ayudar en ${name} como ${esc(d.roleLabel)}.</div>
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
              <h1 style="margin: 0; color: #1a202c; font-size: 26px; font-weight: 800; line-height: 1.25;">Te invitaron a ${name}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px;">
              <p style="${p}">Hola,</p>
              <p style="${p}"><strong>${name}</strong> te invitó a ayudar en su tienda de Toogo como <strong>${esc(d.roleLabel)}</strong>.</p>
              <div style="margin: 0 0 28px; background-color: #f7fafc; border-radius: 12px; padding: 16px 20px; color: #2d3748; font-size: 15px; line-height: 1.6;">
                <div style="font-weight: 700; margin-bottom: 4px;">${esc(d.roleLabel)}</div>
                ${esc(d.roleDescription)}
              </div>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="center" style="padding: 0 0 28px;">
                    <a href="${esc(d.link)}" style="display: inline-block; background-color: ${BLUE}; color: #ffffff; padding: 14px 36px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">Aceptar invitación</a>
                  </td>
                </tr>
              </table>
              <p style="${p}">Si todavía no tienes cuenta en Toogo, ahí mismo creas tu contraseña. La invitación vence en ${d.days} días.</p>
              <p style="margin: 0; color: #718096; font-size: 14px; line-height: 1.6;">Si no esperabas este correo, ignóralo: nadie tendrá acceso con tu correo si no aceptas.</p>
              <p style="margin: 24px 0 0; color: #4a5568; font-size: 16px; line-height: 1.6;">Un saludo,<br><strong>El equipo de Toogo</strong></p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 40px 40px; text-align: center; border-top: 2px solid #f1f5f9;">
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
