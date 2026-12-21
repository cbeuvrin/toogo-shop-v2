// Correo de bienvenida al crear una tienda en el Estudio (/crear).
//
// Lo pide el navegador del vendedor justo después de crear su tienda. Solo
// se manda si quien llama es el dueño y la tienda se creó hace menos de 6
// horas (para que no sirva para mandar correos a tiendas viejas). Resend no
// repite el envío: la llave de idempotencia es el id de la tienda (24 h).
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_AGE_MS = 6 * 60 * 60 * 1000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Mismo formato que los demás correos de Toogo (verificación, renovación):
// tarjeta blanca con el logo, Toogi, azul de marca y el mismo pie.
const BLUE = '#2671DE';
const BLUE_DARK = '#1B4FA0';

export function welcomeEmailHtml({ storeName, host, viaGoogle }: { storeName: string; host: string; viaGoogle: boolean }): string {
  const name = escapeHtml(storeName);
  const storeUrl = `https://${host}`;
  const panelUrl = `https://${host}/dashboard`;
  const loginTip = viaGoogle
    ? 'Para entrar a tu panel usa el botón <strong>Continuar con Google</strong>, con la misma cuenta con la que te registraste.'
    : 'Para entrar a tu panel usa tu correo y la contraseña que elegiste al registrarte.';
  const step = (n: number, title: string, text: string) => `
                <tr>
                  <td style="padding: 0 14px 18px 0; vertical-align: top; width: 28px;">
                    <div style="width: 28px; height: 28px; border-radius: 14px; background-color: ${BLUE}; color: #ffffff; font-size: 14px; font-weight: 700; line-height: 28px; text-align: center;">${n}</div>
                  </td>
                  <td style="padding: 0 0 18px; vertical-align: top;">
                    <div style="color: #1a202c; font-size: 16px; font-weight: 600; line-height: 1.4;">${title}</div>
                    <div style="color: #4a5568; font-size: 14px; line-height: 1.6;">${text}</div>
                  </td>
                </tr>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tu tienda ya está en línea</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc;">
  <div style="display: none; max-height: 0px; overflow: hidden;">
    ${name} ya está en línea en ${host}. Estos son tus primeros pasos.
  </div>

  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
    <tr>
      <td style="padding: 40px 20px;">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">

          <!-- Header: Logo Toogo -->
          <tr>
            <td style="padding: 40px 40px 30px; text-align: center; background-color: #ffffff; border-bottom: 2px solid #f1f5f9; border-radius: 12px 12px 0 0;">
              <img src="cid:toogo-logo" alt="Toogo Store" style="height: 50px; width: auto; margin: 0;">
            </td>
          </tr>

          <!-- Banda azul con Toogi -->
          <tr>
            <td style="padding: 32px 40px; background-color: ${BLUE}; background-image: linear-gradient(135deg, ${BLUE} 0%, ${BLUE_DARK} 100%);">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td style="width: 96px; padding-right: 20px; vertical-align: middle;">
                    <!-- Círculo blanco: Toogi es azul y sin él se pierde en la banda -->
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td align="center" valign="middle" style="width: 96px; height: 96px; background-color: #ffffff; border-radius: 48px; text-align: center; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);">
                          <img src="cid:toogo-mascot" alt="Toogi" style="width: 66px; height: auto; display: inline-block; vertical-align: middle;">
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td style="vertical-align: middle;">
                    <h1 style="margin: 0 0 8px; color: #ffffff; font-size: 26px; font-weight: 700; line-height: 1.25;">🎉 ¡Tu tienda ya está en línea!</h1>
                    <p style="margin: 0; color: #e6efff; font-size: 16px; line-height: 1.5;">${name}</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 20px; color: #4a5568; font-size: 16px; line-height: 1.6;">
                Hola,
              </p>
              <p style="margin: 0 0 28px; color: #4a5568; font-size: 16px; line-height: 1.6;">
                Toogi ya terminó de armar <strong>${name}</strong> y cualquiera puede visitarla en:
              </p>

              <!-- Dirección de la tienda -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="center" style="padding: 0 0 28px;">
                    <div style="background-color: #f7fafc; border: 2px solid #e2e8f0; border-radius: 12px; padding: 16px 24px; display: inline-block;">
                      <a href="${storeUrl}" style="font-size: 20px; font-weight: 700; color: #2d3748; font-family: 'Monaco', 'Menlo', monospace; text-decoration: none; word-break: break-all;">${host}</a>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Botones -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="center" style="padding: 0 0 12px;">
                    <a href="${panelUrl}" style="display: inline-block; background-color: ${BLUE}; color: #ffffff; padding: 14px 36px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">Ir a mi panel</a>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding: 0 0 36px;">
                    <a href="${storeUrl}" style="color: ${BLUE}; font-size: 15px; font-weight: 600; text-decoration: none;">Ver mi tienda →</a>
                  </td>
                </tr>
              </table>

              <!-- Primeros pasos -->
              <div style="background-color: #f7fafc; border-radius: 12px; padding: 24px 24px 6px;">
                <h2 style="margin: 0 0 18px; color: #1a202c; font-size: 18px; font-weight: 600;">Tus primeros pasos</h2>
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">${step(1, 'Revisa tus productos', 'Cambia fotos, precios y descripciones por los de tu negocio.')}${step(2, 'Elige cómo te pagan', 'Conecta Mercado Pago o recibe los pedidos por WhatsApp.')}${step(3, 'Comparte tu tienda', `Pon ${host} en tus redes, en tu WhatsApp y en tu perfil de Instagram.`)}
                </table>
              </div>

              <!-- Cómo entrar -->
              <div style="margin-top: 20px; background-color: #eaf2fd; border-left: 4px solid ${BLUE}; border-radius: 8px; padding: 16px 20px; color: #2d3748; font-size: 14px; line-height: 1.6;">
                ${loginTip}
              </div>

              <p style="margin: 32px 0 0; color: #718096; font-size: 14px; line-height: 1.6; text-align: center;">
                ¿Dudas? Contesta este correo o escríbenos a
                <a href="mailto:soporte@toogo.store" style="color: ${BLUE}; text-decoration: none;">soporte@toogo.store</a>.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 40px 40px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0 0 12px; color: #a0aec0; font-size: 12px;">
                © ${new Date().getFullYear()} Toogo Store · Creando tiendas increíbles para emprendedores
              </p>
              <p style="margin: 0; color: #a0aec0; font-size: 11px;">
                <a href="https://www.toogo.store" style="color: ${BLUE}; text-decoration: none;">Visitar Toogo Store</a>
                &nbsp;·&nbsp;
                <a href="mailto:soporte@toogo.store" style="color: ${BLUE}; text-decoration: none;">Soporte</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Sin sesión' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await anonClient.auth.getUser();
    if (!user?.email) return json({ error: 'Sin sesión' }, 401);

    const { tenantId } = await req.json().catch(() => ({}));
    if (!tenantId || typeof tenantId !== 'string') return json({ error: 'Falta la tienda' }, 400);

    const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: tenant } = await admin
      .from('tenants')
      .select('id, name, primary_host, owner_user_id, created_at')
      .eq('id', tenantId)
      .maybeSingle();
    if (!tenant || tenant.owner_user_id !== user.id) return json({ error: 'No es tu tienda' }, 403);
    if (Date.now() - new Date(tenant.created_at).getTime() > MAX_AGE_MS) {
      return json({ success: false, skipped: 'La tienda no es nueva' });
    }

    const providers: string[] = (user.app_metadata?.providers as string[]) ?? [user.app_metadata?.provider].filter(Boolean);
    const viaGoogle = providers.includes('google') && !providers.includes('email');

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `welcome-${tenant.id}`,
      },
      body: JSON.stringify({
        from: 'Toogo <bienvenida@mail.toogo.store>',
        to: [user.email],
        reply_to: 'soporte@toogo.store',
        subject: `¡${tenant.name} ya está en línea!`,
        html: welcomeEmailHtml({ storeName: tenant.name, host: tenant.primary_host, viaGoogle }),
        attachments: [
          { path: 'https://www.toogo.store/assets/toogo-logo-email.png', filename: 'toogo-logo-email.png', content_id: 'toogo-logo' },
          { path: 'https://www.toogo.store/assets/toogo-mascot-email.png', filename: 'toogo-mascot-email.png', content_id: 'toogo-mascot' },
        ],
      }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('Resend error:', res.status, out);
      return json({ success: false, error: 'No se pudo mandar el correo' }, 502);
    }
    console.log(`Bienvenida enviada para la tienda ${tenant.id}`);
    return json({ success: true, id: out?.id ?? null });
  } catch (e) {
    console.error('send-welcome-email:', e);
    return json({ success: false, error: 'Error inesperado' }, 500);
  }
});
