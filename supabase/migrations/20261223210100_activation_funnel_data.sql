-- Datos del embudo (una sola vez, solo producción). Idempotente.

-- Tiendas de prueba del equipo: no cuentan en el embudo.
insert into public.tenant_activation (tenant_id, team_test)
select id, true from public.tenants
 where id in ('ad1e084f-c4f1-4610-8805-ea533c75b6bd',  -- toogoprueba
              '8142575f-b30d-4691-8bd5-1b632efeef35',  -- pruebatoogo
              '0800f46e-20e1-4af4-b606-7835a49c9f9d',  -- beuvrin2
              'b081439a-e786-4732-bd72-ae052beab8fa')  -- vapermex
on conflict (tenant_id) do update set team_test = true, updated_at = now();

-- Cobro y entrega que ya estaban configurados cuando empezó la medición: se
-- anotaron con la hora de la carga inicial, no con la real.
update public.activation_events
   set meta = coalesce(meta, '{}'::jsonb) || '{"hora_desconocida": true}'::jsonb
 where source = 'detected'
   and event in ('sales_method_configured', 'delivery_configured')
   and occurred_at = timestamptz '2026-12-23 22:13:23.58328+00';
