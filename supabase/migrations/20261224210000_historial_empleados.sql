-- Historial de actividad de los empleados de una tienda.
--
-- Qué se anota: lo que hace un EMPLEADO (tenant_members activo) en productos,
-- variantes, categorías, pedidos, cupones, diseño y ajustes, más los cambios
-- de usuarios (invitar, aceptar, cambiar rol, quitar) que anota store-staff.
-- Lo que hace el dueño no se anota (el historial es del equipo).
--
-- Cómo: disparadores en las tablas. El empleado se reconoce por su sesión
-- (auth.uid()). Cuando Toogi hace algo por un empleado usa la llave del
-- servidor y manda el encabezado x-toogo-actor; solo se le cree a la llave del
-- servidor. Anotar nunca hace fallar el cambio (errores → aviso en el log).
-- Varios cambios seguidos a lo mismo se juntan en una sola línea.
-- Se guarda 90 días. Solo el dueño (y superadmin) lo lee.

CREATE TABLE IF NOT EXISTS public.staff_activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid,
  email text NOT NULL,
  role text,
  via text NOT NULL DEFAULT 'panel',
  action text NOT NULL,
  entity_id text,
  title text NOT NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_activity_tenant_idx ON public.staff_activity (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS staff_activity_tenant_user_idx ON public.staff_activity (tenant_id, user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS staff_activity_created_idx ON public.staff_activity (created_at);

ALTER TABLE public.staff_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.staff_activity TO authenticated;
GRANT ALL ON public.staff_activity TO service_role;
DROP POLICY IF EXISTS "Dueño ve la actividad de su tienda" ON public.staff_activity;
CREATE POLICY "Dueño ve la actividad de su tienda" ON public.staff_activity
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = staff_activity.tenant_id AND t.owner_user_id = auth.uid())
         OR public.has_role(auth.uid(), 'superadmin'::public.app_role));

-- Última vez que el empleado entró al panel (lo marca staff_touch).
ALTER TABLE public.tenant_members ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;

CREATE OR REPLACE FUNCTION public.staff_touch(_tenant_id uuid)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
  UPDATE public.tenant_members SET last_seen_at = now()
  WHERE tenant_id = _tenant_id AND user_id = auth.uid() AND status = 'active'
    AND (last_seen_at IS NULL OR last_seen_at < now() - interval '5 minutes')
$$;
REVOKE ALL ON FUNCTION public.staff_touch(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_touch(uuid) TO authenticated, service_role;

-- ¿Quién hace el cambio? El empleado con sesión, o el que Toogi dice en el
-- encabezado (solo con la llave del servidor). null si no es empleado activo.
CREATE OR REPLACE FUNCTION public.activity_actor_id(_tenant_id uuid)
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  found_id uuid;
BEGIN
  IF current_setting('toogo.skip_activity', true) = '1' THEN
    RETURN NULL;
  END IF;
  IF uid IS NULL AND auth.role() = 'service_role' THEN
    BEGIN
      uid := (current_setting('request.headers', true)::json ->> 'x-toogo-actor')::uuid;
    EXCEPTION WHEN others THEN
      uid := NULL;
    END;
  END IF;
  IF uid IS NULL OR _tenant_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT m.user_id INTO found_id FROM public.tenant_members m
  WHERE m.tenant_id = _tenant_id AND m.user_id = uid AND m.status = 'active'
  LIMIT 1;
  RETURN found_id;
END;
$$;
REVOKE ALL ON FUNCTION public.activity_actor_id(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activity_actor_id(uuid) TO service_role;

-- ── Textos ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.activity_money(v numeric)
RETURNS text LANGUAGE sql IMMUTABLE
AS $$ SELECT CASE WHEN v IS NULL THEN '—' ELSE '$' || replace(to_char(v, 'FM999,999,990.00'), '.00', '') END $$;

CREATE OR REPLACE FUNCTION public.activity_order_status(s text)
RETURNS text LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE s WHEN 'pending' THEN 'Pendiente' WHEN 'paid' THEN 'Pagado' WHEN 'shipped' THEN 'Enviado'
    WHEN 'delivered' THEN 'Entregado' WHEN 'cancelled' THEN 'Cancelado' ELSE coalesce(s, '—') END
$$;

CREATE OR REPLACE FUNCTION public.activity_product_changes(b jsonb, a jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  parts text[] := '{}';
  bs numeric;
  ns numeric;
BEGIN
  b := coalesce(b, '{}'); a := coalesce(a, '{}');
  IF b ? 'title' AND (b ->> 'title') IS DISTINCT FROM (a ->> 'title') THEN
    parts := parts || format('nombre «%s» → «%s»', b ->> 'title', a ->> 'title');
  END IF;
  IF b ? 'price_mxn' AND (b ->> 'price_mxn')::numeric IS DISTINCT FROM (a ->> 'price_mxn')::numeric THEN
    parts := parts || format('precio %s → %s', public.activity_money((b ->> 'price_mxn')::numeric), public.activity_money((a ->> 'price_mxn')::numeric));
  END IF;
  IF b ? 'sale_price_mxn' THEN
    bs := coalesce((b ->> 'sale_price_mxn')::numeric, 0);
    ns := coalesce((a ->> 'sale_price_mxn')::numeric, 0);
    IF bs <> ns THEN
      parts := parts || CASE
        WHEN ns = 0 THEN 'quitó el precio de oferta'
        WHEN bs = 0 THEN format('precio de oferta %s', public.activity_money(ns))
        ELSE format('precio de oferta %s → %s', public.activity_money(bs), public.activity_money(ns)) END;
    END IF;
  END IF;
  IF b ? 'stock' AND (b ->> 'stock') IS DISTINCT FROM (a ->> 'stock') THEN
    parts := parts || format('existencias %s → %s', coalesce(b ->> 'stock', '—'), coalesce(a ->> 'stock', '—'));
  END IF;
  IF b ? 'status' AND (b ->> 'status') IS DISTINCT FROM (a ->> 'status') THEN
    parts := parts || CASE a ->> 'status' WHEN 'active' THEN 'lo puso visible' WHEN 'inactive' THEN 'lo ocultó'
      ELSE format('estado %s', a ->> 'status') END;
  END IF;
  IF b ? 'description' AND (b -> 'description') IS DISTINCT FROM (a -> 'description') THEN
    parts := parts || 'la descripción'::text;
  END IF;
  IF b ? 'product_type' AND (b ->> 'product_type') IS DISTINCT FROM (a ->> 'product_type') THEN
    parts := parts || 'el tipo de producto'::text;
  END IF;
  IF b ? 'otros' THEN
    parts := parts || 'otros datos'::text;
  END IF;
  RETURN array_to_string(parts, ', ');
END;
$$;

CREATE OR REPLACE FUNCTION public.activity_title(_action text, _name text, b jsonb, a jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  ch text;
BEGIN
  b := coalesce(b, '{}'); a := coalesce(a, '{}');
  CASE _action
    WHEN 'product.create' THEN RETURN format('Creó el producto «%s»', _name);
    WHEN 'product.delete' THEN RETURN format('Borró el producto «%s»', _name);
    WHEN 'product.update' THEN
      ch := public.activity_product_changes(b, a);
      RETURN CASE WHEN ch = '' THEN format('Editó «%s»', _name) ELSE format('Cambió «%s»: %s', _name, ch) END;
    WHEN 'product.variants' THEN RETURN format('Cambió las variantes de «%s»', _name);
    WHEN 'category.create' THEN RETURN format('Creó la categoría «%s»', _name);
    WHEN 'category.update' THEN
      RETURN CASE WHEN b ? 'name' AND (b ->> 'name') IS DISTINCT FROM (a ->> 'name')
        THEN format('Cambió el nombre de la categoría «%s» a «%s»', b ->> 'name', a ->> 'name')
        ELSE format('Editó la categoría «%s»', _name) END;
    WHEN 'category.delete' THEN RETURN format('Borró la categoría «%s»', _name);
    WHEN 'order.create' THEN RETURN format('Creó un pedido de %s', _name);
    WHEN 'order.status' THEN
      RETURN format('Cambió el pedido de %s de %s a %s', _name,
        public.activity_order_status(b ->> 'status'), public.activity_order_status(a ->> 'status'));
    WHEN 'order.delete' THEN RETURN format('Borró el pedido de %s', _name);
    WHEN 'coupon.create' THEN RETURN format('Creó el cupón %s', _name);
    WHEN 'coupon.update' THEN
      RETURN CASE WHEN b ? 'is_active' AND (b ->> 'is_active') IS DISTINCT FROM (a ->> 'is_active')
        THEN CASE WHEN (a ->> 'is_active')::boolean THEN format('Activó el cupón %s', _name) ELSE format('Pausó el cupón %s', _name) END
        ELSE format('Cambió el cupón %s', _name) END;
    WHEN 'coupon.delete' THEN RETURN format('Borró el cupón %s', _name);
    WHEN 'design.update' THEN RETURN 'Cambió el diseño de la tienda';
    WHEN 'settings.shipping' THEN RETURN 'Cambió los envíos';
    WHEN 'settings.share' THEN RETURN 'Cambió cómo se ve la tienda al compartirla';
    WHEN 'settings.other' THEN RETURN 'Cambió los ajustes de la tienda';
    ELSE RETURN coalesce(_name, _action);
  END CASE;
END;
$$;

-- ── Anotar ─────────────────────────────────────────────────────────────────
-- _merge_minutes > 0: si el mismo empleado hizo lo mismo a lo mismo hace menos
-- de esos minutos, se actualiza esa línea (antes = lo más viejo, después = lo
-- más nuevo) en vez de agregar otra.
CREATE OR REPLACE FUNCTION public.log_staff_activity(
  _tenant_id uuid, _action text, _entity_id text, _name text,
  _before jsonb, _after jsonb, _merge_minutes integer)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_role text;
  v_via text := 'panel';
  v_prev_id bigint;
  v_prev_details jsonb;
  b jsonb := _before;
  a jsonb := _after;
BEGIN
  v_uid := public.activity_actor_id(_tenant_id);
  IF v_uid IS NULL THEN
    RETURN;
  END IF;
  SELECT m.email, m.role INTO v_email, v_role FROM public.tenant_members m
  WHERE m.tenant_id = _tenant_id AND m.user_id = v_uid LIMIT 1;
  IF auth.uid() IS NULL THEN
    v_via := coalesce(nullif(current_setting('request.headers', true)::json ->> 'x-toogo-via', ''), 'toogi');
  END IF;

  IF _merge_minutes > 0 THEN
    SELECT s.id, s.details INTO v_prev_id, v_prev_details FROM public.staff_activity s
    WHERE s.tenant_id = _tenant_id AND s.user_id = v_uid AND s.action = _action
      AND s.entity_id IS NOT DISTINCT FROM _entity_id
      AND s.updated_at > now() - make_interval(mins => _merge_minutes)
    ORDER BY s.id DESC LIMIT 1;
    IF v_prev_id IS NOT NULL THEN
      b := coalesce(_before, '{}') || coalesce(v_prev_details -> 'before', '{}');
      a := coalesce(v_prev_details -> 'after', '{}') || coalesce(_after, '{}');
      UPDATE public.staff_activity
      SET title = public.activity_title(_action, _name, b, a),
          details = CASE WHEN b = '{}'::jsonb AND a = '{}'::jsonb THEN NULL ELSE jsonb_build_object('before', b, 'after', a) END,
          via = v_via,
          updated_at = now()
      WHERE id = v_prev_id;
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.staff_activity (tenant_id, user_id, email, role, via, action, entity_id, title, details)
  VALUES (_tenant_id, v_uid, v_email, v_role, v_via, _action, _entity_id,
          public.activity_title(_action, _name, b, a),
          CASE WHEN b IS NULL AND a IS NULL THEN NULL ELSE jsonb_build_object('before', b, 'after', a) END);
EXCEPTION WHEN others THEN
  RAISE WARNING 'staff_activity no se pudo anotar (%): %', _action, SQLERRM;
END;
$$;
REVOKE ALL ON FUNCTION public.log_staff_activity(uuid, text, text, text, jsonb, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_staff_activity(uuid, text, text, text, jsonb, jsonb, integer) TO service_role;

-- Campos que cambiaron (antes/después), entre los que se nombran; 'otros' si
-- cambió algo más (sin contar updated_at).
CREATE OR REPLACE FUNCTION public.activity_diff(o jsonb, n jsonb, fields text[], OUT b jsonb, OUT a jsonb)
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  k text;
BEGIN
  b := '{}'; a := '{}';
  FOREACH k IN ARRAY fields LOOP
    IF (o -> k) IS DISTINCT FROM (n -> k) THEN
      b := b || jsonb_build_object(k, o -> k);
      a := a || jsonb_build_object(k, n -> k);
    END IF;
  END LOOP;
  IF (o - fields - 'updated_at'::text) IS DISTINCT FROM (n - fields - 'updated_at'::text) THEN
    b := b || '{"otros": true}'; a := a || '{"otros": true}';
  END IF;
END;
$$;

-- ── Disparadores ───────────────────────────────────────────────────────────
-- Solo cuentan los cambios directos (pg_trigger_depth = 1): por ejemplo, al
-- guardar un producto otro disparador copia datos al editor visual, y eso no
-- es «cambió el diseño».
CREATE OR REPLACE FUNCTION public.trg_activity_products()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  d record;
BEGIN
  -- Lo que otro disparador cambia por su cuenta no es del empleado.
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;
  IF public.activity_actor_id(coalesce(NEW.tenant_id, OLD.tenant_id)) IS NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_staff_activity(NEW.tenant_id, 'product.create', NEW.id::text, NEW.title, NULL, NULL, 0);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.log_staff_activity(OLD.tenant_id, 'product.delete', OLD.id::text, OLD.title, NULL, NULL, 0);
  ELSE
    SELECT * INTO d FROM public.activity_diff(to_jsonb(OLD), to_jsonb(NEW),
      ARRAY['title', 'price_mxn', 'sale_price_mxn', 'stock', 'status', 'description', 'product_type']);
    IF d.b <> '{}'::jsonb THEN
      PERFORM public.log_staff_activity(NEW.tenant_id, 'product.update', NEW.id::text, NEW.title, d.b, d.a, 3);
    END IF;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'staff_activity products: %', SQLERRM;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_activity_categories()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  d record;
BEGIN
  -- Lo que otro disparador cambia por su cuenta no es del empleado.
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;
  IF public.activity_actor_id(coalesce(NEW.tenant_id, OLD.tenant_id)) IS NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_staff_activity(NEW.tenant_id, 'category.create', NEW.id::text, NEW.name, NULL, NULL, 0);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.log_staff_activity(OLD.tenant_id, 'category.delete', OLD.id::text, OLD.name, NULL, NULL, 0);
  ELSE
    SELECT * INTO d FROM public.activity_diff(to_jsonb(OLD), to_jsonb(NEW), ARRAY['name']);
    IF d.b <> '{}'::jsonb THEN
      PERFORM public.log_staff_activity(NEW.tenant_id, 'category.update', NEW.id::text, NEW.name, d.b, d.a, 3);
    END IF;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'staff_activity categories: %', SQLERRM;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_activity_orders()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  r record;
  who text;
BEGIN
  -- Lo que otro disparador cambia por su cuenta no es del empleado.
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  IF public.activity_actor_id(r.tenant_id) IS NULL THEN
    RETURN NULL;
  END IF;
  who := format('«%s» (%s)', coalesce(nullif(btrim(r.customer_name), ''), 'un cliente'), public.activity_money(r.total_mxn));
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_staff_activity(NEW.tenant_id, 'order.create', NEW.id::text, who, NULL, NULL, 0);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.log_staff_activity(OLD.tenant_id, 'order.delete', OLD.id::text, who, NULL, NULL, 0);
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.log_staff_activity(NEW.tenant_id, 'order.status', NEW.id::text, who,
      jsonb_build_object('status', OLD.status), jsonb_build_object('status', NEW.status), 2);
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'staff_activity orders: %', SQLERRM;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_activity_coupons()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  d record;
BEGIN
  -- Lo que otro disparador cambia por su cuenta no es del empleado.
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;
  IF public.activity_actor_id(coalesce(NEW.tenant_id, OLD.tenant_id)) IS NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_staff_activity(NEW.tenant_id, 'coupon.create', NEW.id::text, NEW.code, NULL, NULL, 0);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.log_staff_activity(OLD.tenant_id, 'coupon.delete', OLD.id::text, OLD.code, NULL, NULL, 0);
  ELSE
    SELECT * INTO d FROM public.activity_diff(to_jsonb(OLD), to_jsonb(NEW) , ARRAY['is_active', 'current_uses']);
    -- Que un cliente use el cupón (current_uses) no es un cambio del empleado.
    d.b := d.b - 'current_uses'; d.a := d.a - 'current_uses';
    IF d.b <> '{}'::jsonb THEN
      PERFORM public.log_staff_activity(NEW.tenant_id, 'coupon.update', NEW.id::text, NEW.code, d.b, d.a, 3);
    END IF;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'staff_activity coupons: %', SQLERRM;
  RETURN NULL;
END;
$$;

-- Diseño (editor visual y banners): una línea cada 15 minutos por empleado.
CREATE OR REPLACE FUNCTION public.trg_activity_design()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  t uuid := coalesce(NEW.tenant_id, OLD.tenant_id);
BEGIN
  -- Lo que otro disparador cambia por su cuenta no es del empleado.
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;
  IF public.activity_actor_id(t) IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM public.log_staff_activity(t, 'design.update', NULL, NULL, NULL, NULL, 15);
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'staff_activity design: %', SQLERRM;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_activity_settings()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  o jsonb;
  n jsonb;
  k text;
  kinds text[] := '{}';
  kind text;
BEGIN
  -- Lo que otro disparador cambia por su cuenta no es del empleado.
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;
  IF public.activity_actor_id(NEW.tenant_id) IS NULL THEN
    RETURN NULL;
  END IF;
  o := to_jsonb(OLD) - 'updated_at';
  n := to_jsonb(NEW) - 'updated_at';
  FOR k IN SELECT jsonb_object_keys(n) LOOP
    IF (o -> k) IS DISTINCT FROM (n -> k) THEN
      kind := CASE
        WHEN k LIKE 'shipping%' THEN 'settings.shipping'
        WHEN k LIKE 'share%' THEN 'settings.share'
        WHEN k IN ('logo_url', 'primary_color', 'secondary_color', 'logo_size', 'logo_size_mobile', 'logo_size_tablet',
                   'logo_position', 'store_background_color', 'product_card_hover_color', 'navbar_bg_color',
                   'product_card_bg_color', 'footer_bg_color', 'header_icon_color', 'header_icon_scale',
                   'footer_icon_color', 'footer_icon_scale', 'template_id') THEN 'design.update'
        ELSE 'settings.other' END;
      IF NOT kind = ANY(kinds) THEN kinds := kinds || kind; END IF;
    END IF;
  END LOOP;
  FOREACH kind IN ARRAY kinds LOOP
    PERFORM public.log_staff_activity(NEW.tenant_id, kind, NULL, NULL, NULL, NULL, 15);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'staff_activity settings: %', SQLERRM;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS activity_products ON public.products;
CREATE TRIGGER activity_products AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.trg_activity_products();
DROP TRIGGER IF EXISTS activity_categories ON public.categories;
CREATE TRIGGER activity_categories AFTER INSERT OR UPDATE OR DELETE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.trg_activity_categories();
DROP TRIGGER IF EXISTS activity_orders ON public.orders;
CREATE TRIGGER activity_orders AFTER INSERT OR UPDATE OR DELETE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_activity_orders();
DROP TRIGGER IF EXISTS activity_coupons ON public.tenant_store_coupons;
CREATE TRIGGER activity_coupons AFTER INSERT OR UPDATE OR DELETE ON public.tenant_store_coupons
  FOR EACH ROW EXECUTE FUNCTION public.trg_activity_coupons();
DROP TRIGGER IF EXISTS activity_design ON public.visual_editor_data;
CREATE TRIGGER activity_design AFTER INSERT OR UPDATE OR DELETE ON public.visual_editor_data
  FOR EACH ROW EXECUTE FUNCTION public.trg_activity_design();
DROP TRIGGER IF EXISTS activity_banners ON public.banners;
CREATE TRIGGER activity_banners AFTER INSERT OR UPDATE OR DELETE ON public.banners
  FOR EACH ROW EXECUTE FUNCTION public.trg_activity_design();
DROP TRIGGER IF EXISTS activity_settings ON public.tenant_settings;
CREATE TRIGGER activity_settings AFTER UPDATE ON public.tenant_settings
  FOR EACH ROW EXECUTE FUNCTION public.trg_activity_settings();

-- Borrar lo de más de 90 días, todos los días.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'staff-activity-cleanup') THEN
    PERFORM cron.unschedule('staff-activity-cleanup');
  END IF;
  PERFORM cron.schedule('staff-activity-cleanup', '30 9 * * *',
    $job$DELETE FROM public.staff_activity WHERE created_at < now() - interval '90 days'$job$);
END;
$$;

-- Variantes: una línea por guardado (no una por variante). Y descontar
-- existencias al cobrar un pedido no es un cambio del empleado al producto.

CREATE OR REPLACE FUNCTION public.upsert_product_variations(p_product_id uuid, p_variations jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_variation JSONB;
  v_existing_ids UUID[];
  v_new_ids UUID[];
  v_variation_id UUID;
  v_combination JSONB;
  v_result JSONB := '{"inserted": 0, "updated": 0, "skipped": 0}'::jsonb;
  v_skipped_count INT := 0;
BEGIN
  -- Solo el dueño, el personal de la tienda o superadmin (las mismas reglas que la
  -- tabla product_variations). Antes cualquiera podía llamarla, sin sesión.
  IF NOT EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = p_product_id
      AND (public.has_role(auth.uid(), 'tenant_admin'::public.app_role, p.tenant_id)
        OR public.has_role(auth.uid(), 'tenant_staff'::public.app_role, p.tenant_id)
        OR public.staff_can(p.tenant_id, 'catalogo')
        OR public.has_role(auth.uid(), 'superadmin'::public.app_role))
  ) THEN
    RAISE EXCEPTION 'No autorizado para cambiar las variantes de este producto'
      USING ERRCODE = '42501';
  END IF;

  -- Obtener IDs de variaciones existentes
  SELECT array_agg(id) INTO v_existing_ids
  FROM product_variations
  WHERE product_id = p_product_id;
  
  v_new_ids := ARRAY[]::UUID[];
  
  -- Procesar cada variación del input
  FOR v_variation IN SELECT * FROM jsonb_array_elements(p_variations)
  LOOP
    -- Extraer combination como JSONB (usando -> no ->>)
    v_combination := v_variation->'combination';
    
    -- Buscar si existe una variación con la misma combinación
    SELECT id INTO v_variation_id
    FROM product_variations
    WHERE product_id = p_product_id
      AND combination::text = v_combination::text
    LIMIT 1;
    
    IF v_variation_id IS NOT NULL THEN
      -- Actualizar variación existente
      UPDATE product_variations
      SET 
        stock = COALESCE((v_variation->>'stock')::integer, 0),
        price_modifier = COALESCE((v_variation->>'price_modifier')::numeric, 0),
        sku = v_variation->>'sku',
        updated_at = now()
      WHERE id = v_variation_id;
      
      v_new_ids := array_append(v_new_ids, v_variation_id);
      v_result := jsonb_set(v_result, '{updated}', to_jsonb((v_result->>'updated')::int + 1));
    ELSE
      -- Insertar nueva variación
      INSERT INTO product_variations (product_id, combination, stock, price_modifier, sku)
      VALUES (
        p_product_id,
        v_combination,
        COALESCE((v_variation->>'stock')::integer, 0),
        COALESCE((v_variation->>'price_modifier')::numeric, 0),
        v_variation->>'sku'
      )
      RETURNING id INTO v_variation_id;
      
      v_new_ids := array_append(v_new_ids, v_variation_id);
      v_result := jsonb_set(v_result, '{inserted}', to_jsonb((v_result->>'inserted')::int + 1));
    END IF;
  END LOOP;
  
  -- Eliminar variaciones que ya no existen Y no tienen órdenes asociadas
  IF v_existing_ids IS NOT NULL THEN
    DELETE FROM product_variations
    WHERE product_id = p_product_id
      AND id = ANY(v_existing_ids)
      AND NOT (id = ANY(v_new_ids))
      AND NOT EXISTS (
        SELECT 1 FROM order_items oi WHERE oi.variation_id = product_variations.id
      );
      
    -- Contar las que se saltaron por tener órdenes
    SELECT COUNT(*) INTO v_skipped_count
    FROM product_variations
    WHERE product_id = p_product_id
      AND id = ANY(v_existing_ids)
      AND NOT (id = ANY(v_new_ids))
      AND EXISTS (
        SELECT 1 FROM order_items oi WHERE oi.variation_id = product_variations.id
      );
    
    v_result := jsonb_set(v_result, '{skipped}', to_jsonb(v_skipped_count));
  END IF;
  
  -- Historial de empleados: una línea por guardado de variantes.
  PERFORM public.log_staff_activity(t.tenant_id, 'product.variants', p_product_id::text, t.title, NULL, NULL, 5)
  FROM public.products t WHERE t.id = p_product_id;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_order_stock(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  o RECORD;
  it RECORD;
BEGIN
  -- FOR UPDATE: dos llamadas simultáneas no descuentan dos veces.
  SELECT id, tenant_id, stock_applied INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'order_not_found');
  END IF;
  IF NOT (
    has_role(auth.uid(), 'tenant_admin'::app_role, o.tenant_id)
    OR has_role(auth.uid(), 'superadmin'::app_role)
    OR public.staff_can(o.tenant_id, 'ventas')
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;
  IF o.stock_applied THEN
    RETURN jsonb_build_object('ok', true, 'already_applied', true);
  END IF;
  -- Descontar existencias por un pedido no va al historial de empleados.
  PERFORM set_config('toogo.skip_activity', '1', true);

  FOR it IN
    SELECT i.product_id, i.variation_id, i.qty, p.product_type
    FROM public.order_items i
    JOIN public.products p ON p.id = i.product_id
    WHERE i.order_id = p_order_id
  LOOP
    -- Nunca por debajo de 0: el pago ya ocurrió, no se rechaza por inventario.
    IF it.product_type = 'variable' AND it.variation_id IS NOT NULL THEN
      UPDATE public.product_variations
      SET stock = GREATEST(stock - it.qty, 0), updated_at = now()
      WHERE id = it.variation_id;
    ELSE
      UPDATE public.products
      SET stock = GREATEST(stock - it.qty, 0), updated_at = now()
      WHERE id = it.product_id AND stock IS NOT NULL;
    END IF;
  END LOOP;

  UPDATE public.orders SET stock_applied = true WHERE id = p_order_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;
