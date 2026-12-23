-- Activación: ajustes después de la primera versión (20261223200000).
--  1. «Compartir» no se sugiere hasta que la tienda tenga producto real y forma
--     de cobrar (antes podía salir si el vendedor había dicho «ahora no» a esos pasos).
--  2. El embudo deja fuera las tiendas de prueba del equipo (tenant_activation.team_test)
--     y no usa, para el tiempo típico, los hitos cuya hora no se conoce
--     (meta.hora_desconocida: pasos que ya estaban hechos cuando empezó la medición).
-- Idempotente.

-- 1. Tiendas de prueba del equipo -------------------------------------------

alter table public.tenant_activation
  add column if not exists team_test boolean not null default false;

-- 2. Estado y siguiente paso ------------------------------------------------

create or replace function public.get_activation_state(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant record;
  v_settings record;
  v_act record;
  v_real int := 0;
  v_real_demo_photo int := 0;
  v_examples int := 0;
  v_first_real timestamptz;
  v_has_whatsapp boolean := false;
  v_has_mp boolean := false;
  v_mp_connected timestamptz;
  v_has_paypal boolean := false;
  v_bot_verified boolean := false;
  v_bot_pending boolean := false;
  v_bot_at timestamptz;
  v_first_inbound timestamptz;
  v_shared boolean := false;
  v_orders int := 0;
  v_first_order_id uuid;
  v_first_order_at timestamptz;
  v_done jsonb;
  v_order text[];
  v_next text := null;
  v_current text := null;
  v_step text;
begin
  if not public.activation_allowed(p_tenant_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select id, name, primary_host, created_at, owner_user_id
    into v_tenant from tenants where id = p_tenant_id;
  if not found then
    return null;
  end if;

  select whatsapp_number, mercadopago_public_key, paypal_client_id, shipping_enabled
    into v_settings from tenant_settings where tenant_id = p_tenant_id limit 1;

  select * into v_act from tenant_activation where tenant_id = p_tenant_id;

  -- Productos: reales = activos y no de muestra. Si todas sus fotos son de
  -- muestra (productos del vendedor con foto hecha por IA), aún falta la foto real.
  select count(*) filter (where not p.is_example),
         count(*) filter (where not p.is_example and exists (
           select 1 from product_images i where i.product_id = p.id)
           and not exists (
           select 1 from product_images i where i.product_id = p.id
              and not public.is_demo_product_photo(i.url))),
         count(*) filter (where p.is_example),
         min(p.created_at) filter (where not p.is_example)
    into v_real, v_real_demo_photo, v_examples, v_first_real
    from products p
   where p.tenant_id = p_tenant_id and p.status = 'active';

  -- Cobros: WhatsApp, Mercado Pago (conectado o con llaves) o PayPal.
  v_has_whatsapp := coalesce(nullif(trim(v_settings.whatsapp_number), ''), '') <> '';
  select min(connected_at) into v_mp_connected
    from tenant_payment_integrations
   where tenant_id = p_tenant_id and provider = 'mercadopago' and status = 'active';
  v_has_mp := exists (select 1 from tenant_payment_integrations
                where tenant_id = p_tenant_id and provider = 'mercadopago' and status = 'active')
    or (coalesce(nullif(trim(v_settings.mercadopago_public_key), ''), '') <> ''
        and exists (select 1 from tenant_payment_secrets s
                     where s.tenant_id = p_tenant_id
                       and coalesce(nullif(trim(s.mercadopago_access_token), ''), '') <> ''));
  v_has_paypal := coalesce(nullif(trim(v_settings.paypal_client_id), ''), '') <> '';

  -- Bot de WhatsApp para administrar la tienda.
  select bool_or(is_verified and is_active),
         bool_or(not coalesce(is_verified, false) and coalesce(is_active, true)),
         min(updated_at) filter (where is_verified and is_active)
    into v_bot_verified, v_bot_pending, v_bot_at
    from whatsapp_users where tenant_id = p_tenant_id;
  v_bot_verified := coalesce(v_bot_verified, false);
  v_bot_pending := coalesce(v_bot_pending, false) and not v_bot_verified;

  select min(m.created_at) into v_first_inbound
    from whatsapp_messages m
    join whatsapp_conversations c on c.id = m.conversation_id
   where c.tenant_id = p_tenant_id and m.direction = 'inbound';

  -- Pedidos reales: no cancelados y no hechos por el dueño ni su equipo.
  with members as (
    select v_tenant.owner_user_id as user_id
    union select user_id from user_roles where tenant_id = p_tenant_id
  ), member_emails as (
    select lower(u.email) as email
      from auth.users u join members m on m.user_id = u.id
     where u.email is not null
  ), real_orders as (
    select o.id, o.created_at
      from orders o
     where o.tenant_id = p_tenant_id
       and o.status::text <> 'cancelled'
       and (o.user_id is null
            or o.user_id not in (select user_id from members where user_id is not null))
       and (o.customer_email is null
            or lower(o.customer_email) not in (select email from member_emails))
  )
  select count(*)::int,
         (array_agg(id order by created_at))[1],
         min(created_at)
    into v_orders, v_first_order_id, v_first_order_at
    from real_orders;

  v_shared := v_orders > 0 or exists (
    select 1 from activation_events where tenant_id = p_tenant_id and event = 'store_shared');

  v_done := jsonb_build_object(
    'product', v_real > v_real_demo_photo,
    'sales', v_has_whatsapp or v_has_mp or v_has_paypal,
    'whatsapp', v_bot_verified,
    -- «Envío a domicilio» cuenta hasta que activa los envíos; acordar o servicio, al elegirlo.
    'delivery', coalesce(v_settings.shipping_enabled, false) or coalesce(v_act.delivery_pref in ('acordar', 'servicio'), false),
    'share', v_shared,
    'first_sale', v_orders > 0
  );

  -- Hitos: una vez por tienda, con la hora real cuando se conoce.
  insert into activation_events (tenant_id, event, occurred_at)
  values (p_tenant_id, 'store_created', v_tenant.created_at)
  on conflict (tenant_id, event) do nothing;
  if v_real > 0 then
    insert into activation_events (tenant_id, event, occurred_at)
    values (p_tenant_id, 'first_real_product', greatest(coalesce(v_first_real, now()), v_tenant.created_at))
    on conflict (tenant_id, event) do nothing;
  end if;
  if (v_done->>'sales')::boolean then
    insert into activation_events (tenant_id, event, occurred_at, meta)
    values (p_tenant_id, 'sales_method_configured', coalesce(v_mp_connected, now()),
            jsonb_build_object('whatsapp', v_has_whatsapp, 'mercadopago', v_has_mp, 'paypal', v_has_paypal))
    on conflict (tenant_id, event) do nothing;
  end if;
  if v_bot_verified then
    insert into activation_events (tenant_id, event, occurred_at)
    values (p_tenant_id, 'whatsapp_connected', coalesce(v_bot_at, now()))
    on conflict (tenant_id, event) do nothing;
  end if;
  if v_first_inbound is not null then
    insert into activation_events (tenant_id, event, occurred_at)
    values (p_tenant_id, 'whatsapp_first_message', v_first_inbound)
    on conflict (tenant_id, event) do nothing;
  end if;
  if (v_done->>'delivery')::boolean then
    insert into activation_events (tenant_id, event, occurred_at, meta)
    values (p_tenant_id, 'delivery_configured', now(),
            jsonb_build_object('shipping', coalesce(v_settings.shipping_enabled, false), 'pref', v_act.delivery_pref))
    on conflict (tenant_id, event) do nothing;
  end if;
  if v_first_order_id is not null then
    insert into activation_events (tenant_id, event, occurred_at, meta)
    values (p_tenant_id, 'first_order', v_first_order_at, jsonb_build_object('order_id', v_first_order_id))
    on conflict (tenant_id, event) do nothing;
  end if;

  -- Siguiente paso. Con la primera venta real la tienda ya está activada: se
  -- celebra una vez y ya no se sugieren pasos. Antes, en orden: «current» es el
  -- primero sin hacer; «next», el primero sin hacer que no descartó.
  if v_orders > 0 then
    v_next := case when v_act.first_sale_seen_at is null then 'first_sale' end;
    v_current := v_next;
  else
    if v_act.sales_pref = 'mercadopago' then
      v_order := array['product', 'sales', 'delivery', 'share', 'whatsapp'];
    else
      v_order := array['product', 'sales', 'whatsapp', 'delivery', 'share'];
    end if;
    foreach v_step in array v_order loop
      continue when (v_done->>v_step)::boolean;
      v_current := coalesce(v_current, v_step);
      continue when coalesce(v_act.dismissed, '{}'::jsonb) ? v_step;
      -- Compartir solo se sugiere con producto real y forma de cobrar, aunque
      -- haya dicho «ahora no» a esos pasos: no se comparte una tienda vacía.
      continue when v_step = 'share'
        and not ((v_done->>'product')::boolean and (v_done->>'sales')::boolean);
      v_next := v_step;
      exit;
    end loop;
  end if;

  return jsonb_build_object(
    'tenant_id', p_tenant_id,
    'store_name', v_tenant.name,
    'store_url', case when v_tenant.primary_host is not null then 'https://' || v_tenant.primary_host end,
    'next', v_next,
    -- ¿Ya se le mostró? Entonces no vuelve a salir solo.
    'next_shown', v_next is not null and coalesce(v_act.shown, '{}'::jsonb) ? v_next,
    'current', v_current,
    -- ¿Quien mira es el dueño o su equipo? (si es soporte, Toogi no gasta la única vez)
    'viewer_member', auth.uid() is not null and (auth.uid() = v_tenant.owner_user_id
      or exists (select 1 from user_roles r where r.user_id = auth.uid() and r.tenant_id = p_tenant_id)),
    'done', v_done,
    'activated', v_orders > 0,
    'dismissed', coalesce(v_act.dismissed, '{}'::jsonb),
    'prefs', jsonb_build_object('sales', v_act.sales_pref, 'delivery', v_act.delivery_pref),
    'product', jsonb_build_object(
      'real', v_real, 'needs_photo', v_real_demo_photo, 'examples', v_examples,
      'variant', case when v_real > 0 then 'photo' else 'new' end),
    'sales', jsonb_build_object('whatsapp', v_has_whatsapp, 'mercadopago', v_has_mp, 'paypal', v_has_paypal),
    'whatsapp', jsonb_build_object('verified', v_bot_verified, 'pending', v_bot_pending,
                                   'first_message', v_first_inbound is not null),
    'orders', jsonb_build_object('real', v_orders, 'first_id', v_first_order_id)
  );
end;
$$;

-- 3. Embudo (solo superadmin) -----------------------------------------------

create or replace function public.activation_funnel(p_since timestamptz default null)
returns table (event text, tenants bigint, median_hours numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.has_role(auth.uid(), 'superadmin')
          or nullif(current_setting('request.jwt.claims', true), '') is null) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  with base as (
    select t.id, t.created_at
      from tenants t
     where (p_since is null or t.created_at >= p_since)
       -- fuera las tiendas de prueba del equipo
       and not exists (select 1 from user_roles r
                        where r.user_id = t.owner_user_id and r.role = 'superadmin')
       and not exists (select 1 from tenant_activation a
                        where a.tenant_id = t.id and a.team_test)
  )
  select e.event,
         count(distinct e.tenant_id),
         -- la mitad de las tiendas lo hizo en menos de estas horas (sin las de hora desconocida)
         round((percentile_cont(0.5) within group (
           order by case when coalesce(e.meta->>'hora_desconocida', '') <> 'true'
                         then extract(epoch from (e.occurred_at - b.created_at)) / 3600.0 end))::numeric, 1)
    from activation_events e
    join base b on b.id = e.tenant_id
   group by e.event
   order by count(distinct e.tenant_id) desc;
end;
$$;
