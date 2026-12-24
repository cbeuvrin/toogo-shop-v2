-- Embudo del Estudio: de la visita a la portada hasta el plan pagado.
--
-- Anónimo: cada navegador tiene un número al azar (session_id, en su
-- localStorage), sin correo, IP ni nombre. Se anota una vez cada paso al que
-- llega: portada → estudio → nombre → estilo → logo → productos → cobros →
-- diseno → cuenta → creando → tienda_creada. El plan pagado no se anota: se ve
-- en la tienda creada (tenants.plan). No se cuentan las pruebas del equipo (el
-- navegador del superadmin no anota nada) ni localhost ni las vistas previas.

create table if not exists public.studio_funnel_events (
  session_id uuid not null,
  event text not null check (event in (
    'portada', 'estudio', 'nombre', 'estilo', 'logo', 'productos', 'cobros',
    'diseno', 'cuenta', 'creando', 'tienda_creada')),
  device text check (device in ('movil', 'pc')),
  tenant_id uuid references public.tenants(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (session_id, event)
);
create index if not exists studio_funnel_events_created_idx on public.studio_funnel_events (created_at);
alter table public.studio_funnel_events enable row level security;
-- Sin políticas: solo se escribe y se lee por las funciones de abajo.

-- Lo llama el navegador (también sin cuenta). Nunca falla: si algo no cuadra,
-- no anota y ya.
create or replace function public.studio_funnel_log(
  p_session uuid, p_event text, p_device text default null, p_tenant uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_session is null or p_event is null or p_event not in (
    'portada', 'estudio', 'nombre', 'estilo', 'logo', 'productos', 'cobros',
    'diseno', 'cuenta', 'creando', 'tienda_creada') then
    return;
  end if;
  -- Freno contra un llenado a lo bruto: más de 600 anotaciones en un minuto
  -- no es tráfico real.
  if (select count(*) from studio_funnel_events where created_at > now() - interval '1 minute') > 600 then
    return;
  end if;
  insert into studio_funnel_events (session_id, event, device, tenant_id)
  values (
    p_session, p_event,
    case when p_device in ('movil', 'pc') then p_device end,
    -- La tienda solo se liga si es de quien la está creando.
    case when p_event = 'tienda_creada' and p_tenant is not null
          and exists (select 1 from tenants t where t.id = p_tenant and t.owner_user_id = auth.uid())
         then p_tenant end
  )
  on conflict (session_id, event) do nothing;
exception when others then
  return;
end;
$$;
revoke all on function public.studio_funnel_log(uuid, text, text, uuid) from public;
grant execute on function public.studio_funnel_log(uuid, text, text, uuid) to anon, authenticated;

-- Para el panel de admin (solo superadmin). Cuenta visitantes cuyo primer paso
-- cayó en el periodo, y a qué pasos llegaron (en cualquier momento después).
create or replace function public.studio_funnel_report(p_since timestamptz default null, p_device text default null)
returns table (event text, sessions bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not (public.has_role(auth.uid(), 'superadmin')
          or nullif(current_setting('request.jwt.claims', true), '') is null) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  with firsts as (
    select e.session_id, min(e.created_at) as first_at, max(e.device) as device
      from studio_funnel_events e
     group by e.session_id
  ), cohort as (
    select f.session_id from firsts f
     where (p_since is null or f.first_at >= p_since)
       and (p_device is null or f.device = p_device)
  )
  select e.event, count(distinct e.session_id)
    from studio_funnel_events e join cohort c on c.session_id = e.session_id
   group by e.event
  union all
  select 'plan_pagado', count(distinct e.session_id)
    from studio_funnel_events e
    join cohort c on c.session_id = e.session_id
    join tenants t on t.id = e.tenant_id
   where e.event = 'tienda_creada' and coalesce(t.plan, 'free') <> 'free';
end;
$$;
revoke all on function public.studio_funnel_report(timestamptz, text) from public, anon;
grant execute on function public.studio_funnel_report(timestamptz, text) to authenticated;
