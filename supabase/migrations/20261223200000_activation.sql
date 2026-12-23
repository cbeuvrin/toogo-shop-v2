-- Activación: del registro a la primera venta.
--
-- Lee el estado real de cada tienda (productos, cobros, WhatsApp, entregas,
-- compartir, pedidos) y dice cuál es el siguiente paso. No cambia precios,
-- planes ni el checkout. Lo nuevo:
--   products.is_example   los productos de muestra que arma la IA
--   tenant_activation     lo que el vendedor eligió, ya vio o no quiso
--   activation_events     un hito por tienda (para la analítica)
--   get_activation_state  el estado y el siguiente paso
--   record_activation     visto, «ahora no», elegir cobro o entrega, compartir, ver la venta
--
-- Cada paso se sugiere UNA vez: cuando se muestra se anota en «shown» y ya no
-- vuelve solo. Si el vendedor lo hace por su cuenta, deja de salir y sale el
-- siguiente. «Ahora no» lo descarta. Si pregunta qué le falta, «current» dice
-- el paso pendiente aunque ya lo haya visto o descartado.
--   activation_funnel     embudo para el superadmin

-- 1. Productos de muestra ---------------------------------------------------

alter table public.products
  add column if not exists is_example boolean not null default false;

-- Un producto de muestra deja de serlo en cuanto el vendedor lo hace suyo:
-- cambia nombre, descripción o precio, o le sube una foto propia. Así cuenta
-- cualquier camino (panel, Toogi, WhatsApp) sin tocar cada pantalla.
create or replace function public.products_example_edited()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.is_example and new.is_example
     and (new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.price_mxn is distinct from old.price_mxn
       or new.sale_price_mxn is distinct from old.sale_price_mxn) then
    new.is_example := false;
  end if;
  return new;
end;
$$;

drop trigger if exists products_example_edited on public.products;
create trigger products_example_edited
  before update on public.products
  for each row execute function public.products_example_edited();

create or replace function public.is_demo_product_photo(p_url text)
returns boolean
language sql
immutable
as $$
  -- Las fotos de muestra las sube ai-quick-setup a ai-generated/<tienda>/product_N_…
  select coalesce(p_url like '%/ai-generated/%/product\_%', false);
$$;

create or replace function public.product_images_own_photo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_demo_product_photo(new.url) then
    update public.products set is_example = false
     where id = new.product_id and is_example;
  end if;
  return new;
end;
$$;

drop trigger if exists product_images_own_photo on public.product_images;
create trigger product_images_own_photo
  after insert or update of url on public.product_images
  for each row execute function public.product_images_own_photo();

-- 2. Preferencias y pasos vistos o descartados -----------------------------

create table if not exists public.tenant_activation (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  sales_pref text check (sales_pref in ('whatsapp', 'mercadopago', 'ambos')),
  delivery_pref text check (delivery_pref in ('domicilio', 'acordar', 'servicio')),
  -- { "<paso>": "<cuándo se mostró por primera vez>" }
  shown jsonb not null default '{}'::jsonb,
  -- { "<paso>": "<cuándo dijo «ahora no»>" }
  dismissed jsonb not null default '{}'::jsonb,
  first_sale_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tenant_activation enable row level security;

drop policy if exists "Members read activation" on public.tenant_activation;
create policy "Members read activation" on public.tenant_activation
  for select using (
    public.has_role(auth.uid(), 'tenant_admin', tenant_id)
    or public.has_role(auth.uid(), 'tenant_staff', tenant_id)
    or public.has_role(auth.uid(), 'superadmin')
  );
-- Sin políticas de escritura: solo se escribe con record_activation.

-- 3. Hitos (analítica) ------------------------------------------------------

create table if not exists public.activation_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  event text not null check (event in (
    'store_created', 'first_real_product', 'sales_method_configured',
    'whatsapp_connected', 'whatsapp_first_message', 'delivery_configured',
    'store_shared', 'first_order'
  )),
  occurred_at timestamptz not null default now(),
  -- 'detected': lo vio get_activation_state; 'user': lo hizo el vendedor
  source text not null default 'detected',
  meta jsonb not null default '{}'::jsonb,
  unique (tenant_id, event)
);

create index if not exists activation_events_event_idx
  on public.activation_events (event, occurred_at);

alter table public.activation_events enable row level security;

drop policy if exists "Members read activation events" on public.activation_events;
create policy "Members read activation events" on public.activation_events
  for select using (
    public.has_role(auth.uid(), 'tenant_admin', tenant_id)
    or public.has_role(auth.uid(), 'tenant_staff', tenant_id)
    or public.has_role(auth.uid(), 'superadmin')
  );

-- 4. Quién puede leer o cambiar la activación de una tienda -----------------

create or replace function public.activation_allowed(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.role(), '') = 'service_role'
      -- conexión directa a la base (migraciones, consola): sin JWT
      or nullif(current_setting('request.jwt.claims', true), '') is null
      or public.has_role(auth.uid(), 'tenant_admin', p_tenant_id)
      or public.has_role(auth.uid(), 'tenant_staff', p_tenant_id)
      or public.has_role(auth.uid(), 'superadmin');
$$;

-- 5. Estado y siguiente paso ------------------------------------------------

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

-- 6. Lo que hace el vendedor ------------------------------------------------

create or replace function public.record_activation(p_tenant_id uuid, p_action text, p_value text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.activation_allowed(p_tenant_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from tenants where id = p_tenant_id) then
    raise exception 'tenant not found';
  end if;

  insert into tenant_activation (tenant_id) values (p_tenant_id)
  on conflict (tenant_id) do nothing;

  if p_action = 'shown' then
    if p_value not in ('product', 'sales', 'whatsapp', 'delivery', 'share', 'first_sale') then
      raise exception 'invalid step';
    end if;
    -- Se anota la primera vez; las siguientes no cambian nada.
    update tenant_activation
       set shown = coalesce(shown, '{}'::jsonb) || jsonb_build_object(p_value, now()),
           updated_at = now()
     where tenant_id = p_tenant_id and not (coalesce(shown, '{}'::jsonb) ? p_value);
  elsif p_action = 'dismiss' then
    if p_value not in ('product', 'sales', 'whatsapp', 'delivery', 'share') then
      raise exception 'invalid step';
    end if;
    -- «Ahora no»: ya no se sugiere solo (si pregunta, Toogi se lo dice).
    update tenant_activation
       set dismissed = coalesce(dismissed, '{}'::jsonb) || jsonb_build_object(p_value, now()),
           shown = coalesce(shown, '{}'::jsonb) || jsonb_build_object(p_value, coalesce(shown->>p_value, now()::text)),
           updated_at = now()
     where tenant_id = p_tenant_id;
  elsif p_action = 'sales_pref' then
    if p_value not in ('whatsapp', 'mercadopago', 'ambos') then
      raise exception 'invalid sales_pref';
    end if;
    update tenant_activation set sales_pref = p_value, updated_at = now()
     where tenant_id = p_tenant_id;
  elsif p_action = 'delivery_pref' then
    if p_value not in ('domicilio', 'acordar', 'servicio') then
      raise exception 'invalid delivery_pref';
    end if;
    update tenant_activation set delivery_pref = p_value, updated_at = now()
     where tenant_id = p_tenant_id;
  elsif p_action = 'shared' then
    insert into activation_events (tenant_id, event, source, meta)
    values (p_tenant_id, 'store_shared', 'user',
            jsonb_build_object('channel', left(coalesce(p_value, 'link'), 30)))
    on conflict (tenant_id, event) do nothing;
  elsif p_action = 'first_sale_seen' then
    update tenant_activation set first_sale_seen_at = coalesce(first_sale_seen_at, now()), updated_at = now()
     where tenant_id = p_tenant_id;
  else
    raise exception 'invalid action';
  end if;

  return public.get_activation_state(p_tenant_id);
end;
$$;

-- 7. Embudo (solo superadmin) -----------------------------------------------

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
  )
  select e.event,
         count(distinct e.tenant_id),
         round((percentile_cont(0.5) within group (
           order by extract(epoch from (e.occurred_at - b.created_at)) / 3600.0))::numeric, 1)
    from activation_events e
    join base b on b.id = e.tenant_id
   group by e.event
   order by count(distinct e.tenant_id) desc;
end;
$$;

-- 8. Permisos ---------------------------------------------------------------

revoke all on function public.activation_allowed(uuid) from public, anon;
revoke all on function public.get_activation_state(uuid) from public, anon;
revoke all on function public.record_activation(uuid, text, text) from public, anon;
revoke all on function public.activation_funnel(timestamptz) from public, anon;
grant execute on function public.activation_allowed(uuid) to authenticated, service_role;
grant execute on function public.get_activation_state(uuid) to authenticated, service_role;
grant execute on function public.record_activation(uuid, text, text) to authenticated, service_role;
grant execute on function public.activation_funnel(timestamptz) to authenticated, service_role;
