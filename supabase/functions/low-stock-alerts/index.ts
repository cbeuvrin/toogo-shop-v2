// Avisos de inventario bajo por correo. Lo llama cada hora la tarea
// low-stock-alerts-hourly (pg_cron) con la cabecera x-cron-secret.
//
// Qué se avisa lo decide la base (low_stock_email_batch, migración
// 20261224220000_inventario_bajo.sql): solo tiendas Basic/Premium activas, con
// el correo encendido, productos que acaban de bajar del límite y máximo un
// correo cada 20 horas por tienda. Solo manda de 9 a 21 h (hora de México);
// fuera de ese horario espera a la siguiente vuelta.
// { "dry": true } devuelve lo que mandaría, sin mandar nada.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import { lowStockEmail, type StockItem } from './email.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MAX_PER_RUN = 50;
const PANEL_URL = 'https://www.toogo.store/dashboard?tab=productos';

interface Batch {
  tenant_id: string;
  store_name: string;
  host: string;
  owner_email: string;
  unsub_token: string;
  threshold: number;
  event_ids: number[];
  items: StockItem[];
  still_low: number;
}

/** Hora en Ciudad de México (0–23). */
export const mexicoHour = (d = new Date()) =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: 'numeric', hourCycle: 'h23' }).format(d));

serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    console.warn('[low-stock-alerts] rechazado: falta la cabecera secreta');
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
    const { data, error } = await admin.rpc('low_stock_email_batch');
    if (error) throw error;
    const list = ((data ?? []) as Batch[]).slice(0, MAX_PER_RUN);
    const results: { host: string; items: number; mode: string }[] = [];

    for (const b of list) {
      const unsubUrl = `https://www.toogo.store/baja?tipo=inventario&t=${b.unsub_token}`;
      const mail = lowStockEmail({
        storeName: b.store_name, threshold: b.threshold, items: b.items, stillLow: b.still_low,
        panelUrl: PANEL_URL, unsubUrl,
      });
      if (dry) {
        results.push({ host: b.host, items: b.items.length, mode: 'prueba' });
        continue;
      }
      const ids = [...b.event_ids].sort((x, y) => x - y);
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `low-stock-${b.tenant_id}-${ids[0]}-${ids[ids.length - 1]}-${ids.length}`,
        },
        body: JSON.stringify({
          from: 'Toogo <hola@mail.toogo.store>',
          to: [b.owner_email],
          reply_to: 'soporte@toogo.store',
          subject: mail.subject,
          html: mail.html,
          headers: {
            'List-Unsubscribe': `<${unsubUrl}>, <mailto:soporte@toogo.store?subject=Baja%20de%20avisos%20de%20inventario>`,
          },
          attachments: [
            { path: 'https://www.toogo.store/assets/toogo-logo-email.png', filename: 'toogo-logo-email.png', content_id: 'toogo-logo' },
            { path: 'https://www.toogo.store/assets/toogo-mascot-email.png', filename: 'toogo-mascot-email.png', content_id: 'toogo-mascot' },
          ],
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        const { error: e } = await admin.from('low_stock_events').update({ emailed_at: new Date().toISOString() }).in('id', ids);
        if (e) console.error('[low-stock-alerts] no se pudo marcar como enviado', b.host, e.message);
      } else {
        // Sin marcar: se reintenta en la siguiente vuelta.
        console.error('[low-stock-alerts] Resend', res.status, b.host, out);
      }
      results.push({ host: b.host, items: b.items.length, mode: res.ok ? 'enviado' : 'fallido' });
      await sleep(600);
    }

    return json({
      modo: dry ? 'prueba' : 'encendido',
      hora_mexico: hour,
      tiendas: list.length,
      enviados: results.filter((r) => r.mode === 'enviado').length,
      fallidos: results.filter((r) => r.mode === 'fallido').length,
      resultados: results,
    });
  } catch (e) {
    console.error('[low-stock-alerts]', e);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
