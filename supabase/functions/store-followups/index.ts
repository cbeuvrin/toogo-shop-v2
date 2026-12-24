// Seguimiento de tiendas inactivas. Lo llama a diario la tarea programada
// store-followups-daily (pg_cron, 10:00 de México) con la cabecera x-cron-secret.
//
// MODO DE PRUEBA mientras el secreto FOLLOWUP_LIVE no diga 'si': no manda ningún
// correo, solo anota en store_followups (mode = 'prueba') a quién le mandaría qué.
// Encendido: manda por Resend y anota 'enviado' (o 'fallido', que se reintenta).
// Quién recibe qué lo decide la base: followup_candidates (ver la migración
// 20261224100000_store_followups.sql).
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import { followupEmail } from './email.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Tope por día: si hubiera más, siguen mañana.
const MAX_PER_RUN = 60;

serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    console.warn('[store-followups] rechazado: falta la cabecera secreta');
    return json({ error: 'no' }, 403);
  }
  const live = Deno.env.get('FOLLOWUP_LIVE') === 'si';
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  try {
    const { data, error } = await admin.rpc('followup_candidates');
    if (error) throw error;
    // Un correo por persona y día, aunque tenga varias tiendas a medias.
    const seen = new Set<string>();
    const list = ((data ?? []) as any[]).filter((c) => !seen.has(c.user_id) && seen.add(c.user_id));
    const results: { host: string; step: string; attempt: number; mode: string }[] = [];

    for (const c of list.slice(0, MAX_PER_RUN)) {
      const row = { tenant_id: c.tenant_id, kind: 'recordatorio', step: c.step, attempt: c.attempt, streak_start: c.streak_start };
      if (!live) {
        const { error: e } = await admin.from('store_followups').insert({ ...row, mode: 'prueba' });
        // 23505: ya se anotó hoy (la tarea corrió dos veces)
        if (e && e.code !== '23505') console.error('[store-followups] no se pudo anotar', c.host, e.message);
        results.push({ host: c.host, step: c.step, attempt: c.attempt, mode: 'prueba' });
        continue;
      }

      const unsubUrl = `https://www.toogo.store/baja?t=${c.unsub_token}`;
      const mail = followupEmail({
        storeName: c.store_name, host: c.host, step: c.step, attempt: c.attempt,
        examples: c.examples, viaGoogle: c.via_google, unsubUrl,
      });
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `followup-${c.tenant_id}-${c.attempt}-${Date.parse(c.streak_start)}`,
        },
        body: JSON.stringify({
          from: 'Toogo <hola@mail.toogo.store>',
          to: [c.email],
          reply_to: 'soporte@toogo.store',
          subject: mail.subject,
          html: mail.html,
          headers: { 'List-Unsubscribe': `<${unsubUrl}>, <mailto:soporte@toogo.store?subject=Baja%20de%20recordatorios>` },
          attachments: [
            { path: 'https://www.toogo.store/assets/toogo-logo-email.png', filename: 'toogo-logo-email.png', content_id: 'toogo-logo' },
            { path: 'https://www.toogo.store/assets/toogo-mascot-email.png', filename: 'toogo-mascot-email.png', content_id: 'toogo-mascot' },
          ],
        }),
      });
      const out = await res.json().catch(() => ({}));
      const mode = res.ok ? 'enviado' : 'fallido';
      const { error: e } = await admin.from('store_followups').insert({
        ...row, mode, resend_id: out?.id ?? null, error: res.ok ? null : JSON.stringify(out).slice(0, 500),
      });
      if (e) console.error('[store-followups] no se pudo anotar el envío', c.host, e.message);
      if (!res.ok) console.error('[store-followups] Resend', res.status, c.host, out);
      results.push({ host: c.host, step: c.step, attempt: c.attempt, mode });
      await sleep(600);
    }

    return json({
      modo: live ? 'encendido' : 'prueba',
      candidatos: list.length,
      procesados: results.length,
      enviados: results.filter((r) => r.mode === 'enviado').length,
      fallidos: results.filter((r) => r.mode === 'fallido').length,
      resultados: results,
    });
  } catch (e) {
    console.error('[store-followups]', e);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
