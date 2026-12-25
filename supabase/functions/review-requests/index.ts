// Correo «¿Qué te pareció tu compra?» al comprador para calificar lo que
// compró. Lo llama cada hora la tarea review-requests-hourly (pg_cron) con la
// cabecera x-cron-secret.
//
// A quién y cuándo lo decide la base (review_email_batch, migración
// 20261225120000_resenas_productos.sql): tiendas activas con las reseñas y el
// correo encendidos; 5 días después de que el pedido quedó pagado (1 día
// después de marcarlo entregado); solo los productos que aún no calificó;
// nunca a quien se dio de baja. Solo manda de 9 a 21 h (hora de México); fuera
// de ese horario espera a la siguiente vuelta.
// { "dry": true } devuelve lo que mandaría, sin mandar nada.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import { reviewEmail, type ReviewItem } from './email.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MAX_PER_RUN = 50;

interface Due {
  id: string;
  token: string;
  email: string;
  name: string | null;
  items: ReviewItem[];
  tenant_id: string;
  store_name: string;
  host: string;
  logo_url: string | null;
  reply_to: string | null;
}

/** Hora en Ciudad de México (0–23). */
export const mexicoHour = (d = new Date()) =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: 'numeric', hourCycle: 'h23' }).format(d));

/** Nombre de la tienda seguro para el remitente. */
export const senderName = (s: string) => String(s || 'Tienda').replace(/["<>\r\n]/g, '').trim() || 'Tienda';

export const reviewUrl = (host: string, token: string) => `https://${host}/?resena=${token}`;
export const unsubUrl = (token: string) => `https://www.toogo.store/baja?tipo=resena&t=${token}`;

serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    console.warn('[review-requests] rechazado: falta la cabecera secreta');
    return json({ error: 'no' }, 403);
  }
  const body = await req.json().catch(() => ({})) as { dry?: boolean };
  const dry = body?.dry === true;
  const hour = mexicoHour();
  if (!dry && (hour < 9 || hour >= 21)) return json({ modo: 'fuera de horario', hora_mexico: hour });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  try {
    const { data, error } = await admin.rpc('review_email_batch');
    if (error) throw error;
    const list = ((data ?? []) as Due[]).slice(0, MAX_PER_RUN);
    const results: { host: string; items: number; mode: string }[] = [];
    // Una misma dirección recibe un solo correo por vuelta (aunque haya comprado en varias tiendas).
    const seen = new Set<string>();

    for (const r of list) {
      if (seen.has(r.email)) continue;
      seen.add(r.email);
      const mail = reviewEmail({
        storeName: r.store_name, logoUrl: r.logo_url, name: r.name, items: r.items ?? [],
        reviewUrl: reviewUrl(r.host, r.token), unsubUrl: unsubUrl(r.token),
      });
      if (dry) {
        results.push({ host: r.host, items: (r.items ?? []).length, mode: 'prueba' });
        continue;
      }
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `review-${r.id}`,
        },
        body: JSON.stringify({
          from: `"${senderName(r.store_name)}" <pedidos@mail.toogo.store>`,
          to: [r.email],
          ...(r.reply_to ? { reply_to: r.reply_to } : {}),
          subject: mail.subject,
          html: mail.html,
          headers: { 'List-Unsubscribe': `<${unsubUrl(r.token)}>` },
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        const { error: e } = await admin.from('review_requests').update({ sent_at: new Date().toISOString() }).eq('id', r.id);
        if (e) console.error('[review-requests] no se pudo marcar como enviado', r.host, e.message);
      } else {
        // Sin marcar: se reintenta en la siguiente vuelta (la llave evita duplicados).
        console.error('[review-requests] Resend', res.status, r.host, out);
      }
      results.push({ host: r.host, items: (r.items ?? []).length, mode: res.ok ? 'enviado' : 'fallido' });
      await sleep(600);
    }

    return json({
      modo: dry ? 'prueba' : 'encendido',
      hora_mexico: hour,
      pendientes: list.length,
      enviados: results.filter((x) => x.mode === 'enviado').length,
      fallidos: results.filter((x) => x.mode === 'fallido').length,
      resultados: results,
    });
  } catch (e) {
    console.error('[review-requests]', e);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
