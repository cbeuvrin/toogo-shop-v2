// Recordatorios de carrito abandonado al comprador. Lo llama cada 15 minutos
// la tarea abandoned-carts-15min (pg_cron) con la cabecera x-cron-secret.
//
// A quién y cuándo lo decide la base (checkout_email_batch, migración
// 20261224230000_carritos_abandonados.sql): solo tiendas Basic/Premium activas
// con los recordatorios encendidos; el 1.º a la hora de irse y el 2.º al día
// siguiente (con el cupón que eligió el vendedor, si sirve para ese carrito);
// nunca a quien ya compró o se dio de baja. Solo manda de 8 a 22 h (hora de
// México); fuera de ese horario espera a la siguiente vuelta.
// { "dry": true } devuelve lo que mandaría, sin mandar nada.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import { cartEmail, type CartItem, type Coupon } from './email.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MAX_PER_RUN = 50;

interface Due {
  id: string;
  token: string;
  stage: 1 | 2;
  email: string;
  name: string | null;
  items: CartItem[];
  subtotal: number;
  tenant_id: string;
  store_name: string;
  host: string;
  logo_url: string | null;
  reply_to: string | null;
  coupon: Coupon | null;
}

/** Hora en Ciudad de México (0–23). */
export const mexicoHour = (d = new Date()) =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: 'numeric', hourCycle: 'h23' }).format(d));

/** Nombre de la tienda seguro para el remitente. */
export const senderName = (s: string) => String(s || 'Tienda').replace(/["<>\r\n]/g, '').trim() || 'Tienda';

export const cartUrl = (host: string, token: string) => `https://${host}/?carrito=${token}`;
export const unsubUrl = (token: string) => `https://www.toogo.store/baja?tipo=carrito&t=${token}`;

serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    console.warn('[abandoned-carts] rechazado: falta la cabecera secreta');
    return json({ error: 'no' }, 403);
  }
  const body = await req.json().catch(() => ({})) as { dry?: boolean };
  const dry = body?.dry === true;
  const hour = mexicoHour();
  if (!dry && (hour < 8 || hour >= 22)) return json({ modo: 'fuera de horario', hora_mexico: hour });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  try {
    const { data, error } = await admin.rpc('checkout_email_batch');
    if (error) throw error;
    const list = ((data ?? []) as Due[]).slice(0, MAX_PER_RUN);
    const results: { host: string; stage: number; coupon: boolean; mode: string }[] = [];
    // Una misma dirección recibe un solo correo por vuelta (aunque tenga carritos en varias tiendas).
    const seen = new Set<string>();

    for (const c of list) {
      if (seen.has(c.email)) continue;
      seen.add(c.email);
      const coupon = c.stage === 2 ? c.coupon : null;
      const mail = cartEmail({
        stage: c.stage, storeName: c.store_name, logoUrl: c.logo_url, name: c.name,
        items: c.items ?? [], subtotal: Number(c.subtotal) || 0, coupon,
        cartUrl: cartUrl(c.host, c.token), unsubUrl: unsubUrl(c.token),
      });
      if (dry) {
        results.push({ host: c.host, stage: c.stage, coupon: !!coupon, mode: 'prueba' });
        continue;
      }
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `cart-${c.id}-${c.stage}`,
        },
        body: JSON.stringify({
          from: `"${senderName(c.store_name)}" <pedidos@mail.toogo.store>`,
          to: [c.email],
          ...(c.reply_to ? { reply_to: c.reply_to } : {}),
          subject: mail.subject,
          html: mail.html,
          headers: { 'List-Unsubscribe': `<${unsubUrl(c.token)}>` },
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        const now = new Date().toISOString();
        const patch = c.stage === 1 ? { email1_at: now } : { email2_at: now, coupon_code: coupon?.code ?? null };
        const { error: e } = await admin.from('abandoned_checkouts').update(patch).eq('id', c.id);
        if (e) console.error('[abandoned-carts] no se pudo marcar como enviado', c.host, e.message);
      } else {
        // Sin marcar: se reintenta en la siguiente vuelta (la llave evita duplicados).
        console.error('[abandoned-carts] Resend', res.status, c.host, out);
      }
      results.push({ host: c.host, stage: c.stage, coupon: !!coupon, mode: res.ok ? 'enviado' : 'fallido' });
      await sleep(600);
    }

    return json({
      modo: dry ? 'prueba' : 'encendido',
      hora_mexico: hour,
      pendientes: list.length,
      enviados: results.filter((r) => r.mode === 'enviado').length,
      fallidos: results.filter((r) => r.mode === 'fallido').length,
      resultados: results,
    });
  } catch (e) {
    console.error('[abandoned-carts]', e);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
