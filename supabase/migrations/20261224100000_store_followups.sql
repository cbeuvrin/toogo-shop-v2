-- Seguimiento automático de tiendas inactivas: recordatorios por correo.
--
-- La función store-followups corre a diario (pg_cron) y pregunta aquí a quién le
-- toca un recordatorio. Mientras el secreto FOLLOWUP_LIVE no diga 'si', no manda
-- nada: solo anota en store_followups (mode = 'prueba') a quién le mandaría qué.
--
-- Reglas:
--   - Solo tiendas activas a las que les falta algo para vender, en este orden:
--     primer producto real → cómo cobrar → compartir. A quien ya tuvo su primer
--     pedido, o solo le falta conectar WhatsApp, no se le manda nada.
--   - «Racha»: tiempo desde su última actividad (último inicio de sesión, o la
--     creación de la tienda). Máximo 3 recordatorios por racha; si vuelve a
--     entrar, empieza una racha nueva.
--       1.º: 3 días sin entrar y ningún correo nuestro en los últimos 10 días
--       2.º: 10 días sin entrar y 7 días después del 1.º
--       3.º: 30 días sin entrar y 20 días después del 2.º
--   - Nunca a tiendas de prueba del equipo, dueños superadmin, correos sin
--     confirmar ni a quien se dio de baja.

-- 1. Preferencias de correo por persona ---------------------------------------
create table if not exists public.email_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- va en el enlace de baja; no se puede adivinar
  unsub_token uuid not null unique default gen_random_uuid(),
  followups_opt_out_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.email_preferences enable row level security;
-- Sin políticas: solo las funciones (service_role) y las RPC de abajo la tocan.

-- 2. Recordatorios ----------------------------------------------------------
create table if not exists public.store_followups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  -- recordatorio: de esta función; campana: correo masivo anterior (cuenta para
  -- no escribirle dos veces seguidas, pero no como recordatorio)
  kind text not null check (kind in ('recordatorio', 'campana')),
  -- prueba: se habría mandado (modo de prueba); enviado: salió de verdad;
  -- fallido: Resend lo rechazó (no cuenta: se reintenta al día siguiente)
  mode text not null check (mode in ('prueba', 'enviado', 'fallido')),
  step text check (step in ('product', 'sales', 'share')),
  attempt int check (attempt between 1 and 3),
  -- última actividad de la tienda cuando se decidió (inicio de la racha)
  streak_start timestamptz,
  run_date date not null default (now() at time zone 'America/Mexico_City')::date,
  resend_id text,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists store_followups_tenant_idx on public.store_followups (tenant_id, created_at desc);
-- Un mismo recordatorio no sale dos veces en la misma racha…
create unique index if not exists store_followups_once
  on public.store_followups (tenant_id, streak_start, attempt)
  where kind = 'recordatorio' and mode = 'enviado';
-- …y en modo de prueba se anota una vez por tienda y día.
create unique index if not exists store_followups_prueba_dia
  on public.store_followups (tenant_id, run_date)
  where kind = 'recordatorio' and mode = 'prueba';
alter table public.store_followups enable row level security;

-- 3. ¿A quién le toca hoy? ---------------------------------------------------
create or replace function public.followup_candidates(p_now timestamptz default now())
returns table (
  tenant_id uuid, user_id uuid, email text, store_name text, host text,
  step text, attempt int, streak_start timestamptz, days_inactive int,
  examples int, via_google boolean, unsub_token uuid
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  r record;
  s jsonb;
  v_step text;
  v_last timestamptz;
  v_sent int;
  v_last_mail timestamptz;
  v_days numeric;
  v_gap numeric;
  v_token uuid;
begin
  -- Solo la función diaria (service_role) o la consola.
  if not (coalesce(auth.role(), '') = 'service_role'
          or nullif(current_setting('request.jwt.claims', true), '') is null) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  for r in
    select t.id, t.name, t.primary_host, t.extra_hosts, t.created_at, t.owner_user_id,
           u.email, u.last_sign_in_at, u.raw_app_meta_data
      from tenants t
      join auth.users u on u.id = t.owner_user_id
     where t.status = 'active'
       and u.email is not null and u.email_confirmed_at is not null
       and not exists (select 1 from tenant_activation a where a.tenant_id = t.id and a.team_test)
       and not exists (select 1 from user_roles x where x.user_id = t.owner_user_id and x.role = 'superadmin')
       and not exists (select 1 from email_preferences p
                        where p.user_id = t.owner_user_id and p.followups_opt_out_at is not null)
  loop
    s := public.get_activation_state(r.id);
    continue when s is null or coalesce((s->>'activated')::boolean, false);
    v_step := case
      when not (s->'done'->>'product')::boolean then 'product'
      when not (s->'done'->>'sales')::boolean then 'sales'
      when not (s->'done'->>'share')::boolean then 'share'
    end;
    continue when v_step is null;

    v_last := greatest(r.created_at, coalesce(r.last_sign_in_at, r.created_at));
    v_days := extract(epoch from (p_now - v_last)) / 86400.0;

    select count(*) into v_sent
      from store_followups f
     where f.tenant_id = r.id and f.kind = 'recordatorio' and f.mode = 'enviado'
       and f.created_at > v_last;
    continue when v_sent >= 3;

    select max(f.created_at) into v_last_mail
      from store_followups f
     where f.tenant_id = r.id and f.mode = 'enviado';
    v_gap := case when v_last_mail is null then null
                  else extract(epoch from (p_now - v_last_mail)) / 86400.0 end;

    if v_sent = 0 then
      continue when v_days < 3 or (v_gap is not null and v_gap < 10);
    elsif v_sent = 1 then
      continue when v_days < 10 or v_gap < 7;
    else
      continue when v_days < 30 or v_gap < 20;
    end if;

    insert into email_preferences (user_id) values (r.owner_user_id) on conflict (user_id) do nothing;
    select p.unsub_token into v_token from email_preferences p where p.user_id = r.owner_user_id;

    tenant_id := r.id;
    user_id := r.owner_user_id;
    email := lower(r.email);
    store_name := r.name;
    -- La dirección .toogo.store funciona siempre (también con dominio propio).
    host := coalesce(
      case when r.primary_host like '%.toogo.store' then r.primary_host end,
      (select h from unnest(coalesce(r.extra_hosts, '{}'::text[])) h where h like '%.toogo.store' limit 1),
      r.primary_host);
    step := v_step;
    attempt := v_sent + 1;
    streak_start := v_last;
    days_inactive := floor(v_days)::int;
    examples := coalesce((s->'product'->>'examples')::int, 0);
    via_google := coalesce(r.raw_app_meta_data->'providers' ? 'google', false)
                  and not coalesce(r.raw_app_meta_data->'providers' ? 'email', false);
    unsub_token := v_token;
    return next;
  end loop;
end;
$$;
revoke all on function public.followup_candidates(timestamptz) from public, anon, authenticated;

-- 4. Baja desde el enlace del correo (página toogo.store/baja) ---------------
create or replace function public.followup_unsubscribe(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_found boolean;
begin
  update email_preferences
     set followups_opt_out_at = coalesce(followups_opt_out_at, now())
   where unsub_token = p_token
  returning true into v_found;
  return coalesce(v_found, false);
end;
$$;
revoke all on function public.followup_unsubscribe(uuid) from public;
grant execute on function public.followup_unsubscribe(uuid) to anon, authenticated;

-- 5. Resumen para el panel de administrador (solo superadmin) ----------------
create or replace function public.followup_report(p_days int default 30)
returns table (
  run_date date, mode text, kind text, tenant_id uuid, store_name text, host text,
  step text, attempt int, created_at timestamptz, returned boolean
)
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
  select f.run_date, f.mode, f.kind, f.tenant_id, t.name, t.primary_host, f.step, f.attempt, f.created_at,
         -- ¿volvió a entrar a su panel después del correo?
         f.mode = 'enviado' and coalesce(u.last_sign_in_at > f.created_at, false)
    from store_followups f
    join tenants t on t.id = f.tenant_id
    left join auth.users u on u.id = t.owner_user_id
   where f.created_at >= now() - make_interval(days => greatest(p_days, 1))
     and f.kind = 'recordatorio'
   order by f.created_at desc;
end;
$$;
revoke all on function public.followup_report(int) from public, anon;
grant execute on function public.followup_report(int) to authenticated;
