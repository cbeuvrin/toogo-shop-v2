-- Alertas de inventario bajo (planes Basic y Premium) y descuento automático
-- de existencias al venderse un pedido.
--
-- 1) Cada tienda tiene un límite (5 piezas por defecto): cuando un producto
--    simple o una variante baja de más del límite a ese número o menos, se abre
--    un «aviso» (low_stock_events). Se cierra solo cuando vuelve a subir.
--    Con el aviso: el correo al dueño (low-stock-alerts, máximo uno al día) y
--    Toogi en el chat del panel (una vez). La lista del panel se calcula en
--    vivo (low_stock_overview).
-- 2) Antes las existencias solo bajaban cuando el dueño marcaba el pedido como
--    pagado en el panel; los pagos en línea (Mercado Pago) y Toogi no las
--    tocaban. Ahora bajan solas cuando el pedido pasa a Pagado, Enviado o
--    Entregado, una sola vez (stock_applied). Si algo falla al descontar, el
--    cambio del pedido (el pago) se guarda igual.

-- ── Ajustes por tienda ─────────────────────────────────────────────────────
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS low_stock_threshold integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS low_stock_email boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS low_stock_unsub_token uuid NOT NULL DEFAULT gen_random_uuid();
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenant_settings_low_stock_threshold_check') THEN
    ALTER TABLE public.tenant_settings
      ADD CONSTRAINT tenant_settings_low_stock_threshold_check CHECK (low_stock_threshold BETWEEN 0 AND 999);
  END IF;
END;
$$;
CREATE UNIQUE INDEX IF NOT EXISTS tenant_settings_low_stock_unsub_token_idx ON public.tenant_settings (low_stock_unsub_token);

-- El correo es del dueño: su equipo no lo apaga ni ve el enlace de baja.
CREATE OR REPLACE FUNCTION public.tenant_settings_staff_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  is_boss boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  is_boss := EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = OLD.tenant_id AND t.owner_user_id = auth.uid())
    OR public.has_role(auth.uid(), 'superadmin'::public.app_role)
    OR public.has_role(auth.uid(), 'tenant_admin'::public.app_role, OLD.tenant_id);
  IF is_boss THEN
    RETURN NEW;
  END IF;
  IF NEW.mercadopago_public_key IS DISTINCT FROM OLD.mercadopago_public_key
     OR NEW.paypal_client_id IS DISTINCT FROM OLD.paypal_client_id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'Solo el dueño de la tienda puede cambiar los datos de cobro'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.low_stock_email IS DISTINCT FROM OLD.low_stock_email
     OR NEW.low_stock_unsub_token IS DISTINCT FROM OLD.low_stock_unsub_token THEN
    RAISE EXCEPTION 'Solo el dueño de la tienda puede cambiar sus avisos por correo'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

-- ── Avisos ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.low_stock_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variation_id uuid REFERENCES public.product_variations(id) ON DELETE CASCADE,
  stock integer NOT NULL,
  threshold integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  emailed_at timestamptz,
  toogi_at timestamptz,
  resolved_at timestamptz
);
-- Un solo aviso abierto por producto o variante.
CREATE UNIQUE INDEX IF NOT EXISTS low_stock_events_open_idx ON public.low_stock_events
  (product_id, coalesce(variation_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS low_stock_events_tenant_idx ON public.low_stock_events (tenant_id, created_at DESC);
ALTER TABLE public.low_stock_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.low_stock_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.low_stock_events TO service_role;

-- Cuando cambian las existencias: abre el aviso al cruzar el límite hacia
-- abajo y lo cierra al volver a subir. Nunca hace fallar el cambio.
CREATE OR REPLACE FUNCTION public.trg_low_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid;
  v_product uuid;
  v_var uuid;
  v_status text;
  v_type text;
  v_example boolean;
  t integer;
  nil constant uuid := '00000000-0000-0000-0000-000000000000';
BEGIN
  IF NEW.stock IS NOT DISTINCT FROM OLD.stock THEN
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME = 'products' THEN
    IF coalesce(NEW.product_type, 'simple') <> 'simple' THEN
      RETURN NULL;
    END IF;
    v_tenant := NEW.tenant_id; v_product := NEW.id; v_var := NULL;
    v_status := NEW.status; v_example := coalesce(NEW.is_example, false);
  ELSE
    SELECT p.tenant_id, p.status, p.product_type, coalesce(p.is_example, false)
      INTO v_tenant, v_status, v_type, v_example
    FROM public.products p WHERE p.id = NEW.product_id;
    IF v_tenant IS NULL OR v_type IS DISTINCT FROM 'variable' THEN
      RETURN NULL;
    END IF;
    v_product := NEW.product_id; v_var := NEW.id;
  END IF;

  SELECT s.low_stock_threshold INTO t FROM public.tenant_settings s WHERE s.tenant_id = v_tenant LIMIT 1;
  t := coalesce(t, 5);

  IF NEW.stock IS NOT NULL AND NEW.stock <= t THEN
    IF v_status = 'active' AND NOT v_example AND (OLD.stock IS NULL OR OLD.stock > t) THEN
      INSERT INTO public.low_stock_events (tenant_id, product_id, variation_id, stock, threshold)
      VALUES (v_tenant, v_product, v_var, NEW.stock, t)
      ON CONFLICT DO NOTHING;
    END IF;
    UPDATE public.low_stock_events SET stock = NEW.stock, updated_at = now()
    WHERE product_id = v_product AND coalesce(variation_id, nil) = coalesce(v_var, nil) AND resolved_at IS NULL;
  ELSE
    UPDATE public.low_stock_events SET stock = coalesce(NEW.stock, 0), resolved_at = now(), updated_at = now()
    WHERE product_id = v_product AND coalesce(variation_id, nil) = coalesce(v_var, nil) AND resolved_at IS NULL;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'low_stock: %', SQLERRM;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS low_stock_products ON public.products;
CREATE TRIGGER low_stock_products AFTER UPDATE OF stock ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.trg_low_stock();
DROP TRIGGER IF EXISTS low_stock_variations ON public.product_variations;
CREATE TRIGGER low_stock_variations AFTER UPDATE OF stock ON public.product_variations
  FOR EACH ROW EXECUTE FUNCTION public.trg_low_stock();

-- Nombre de la variante: «M / Negro».
CREATE OR REPLACE FUNCTION public.variation_label(_combination jsonb)
RETURNS text LANGUAGE sql IMMUTABLE
AS $$ SELECT string_agg(btrim(e.value), ' / ' ORDER BY e.key) FROM jsonb_each_text(coalesce(_combination, '{}'::jsonb)) e $$;

-- Lo que hoy está en el límite o debajo (para el panel).
CREATE OR REPLACE FUNCTION public.low_stock_list(_tenant_id uuid, _threshold integer)
RETURNS TABLE (product_id uuid, variation_id uuid, title text, variant text, stock integer, image text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT x.product_id, x.variation_id, x.title, x.variant, x.stock,
         (SELECT i.url FROM public.product_images i WHERE i.product_id = x.product_id ORDER BY i.sort NULLS LAST, i.created_at LIMIT 1)
  FROM (
    SELECT p.id AS product_id, NULL::uuid AS variation_id, p.title, NULL::text AS variant, p.stock
    FROM public.products p
    WHERE p.tenant_id = _tenant_id AND p.status = 'active' AND coalesce(p.product_type, 'simple') = 'simple'
      AND NOT coalesce(p.is_example, false) AND p.stock IS NOT NULL AND p.stock <= _threshold
    UNION ALL
    SELECT p.id, v.id, p.title, public.variation_label(v.combination), v.stock
    FROM public.product_variations v JOIN public.products p ON p.id = v.product_id
    WHERE p.tenant_id = _tenant_id AND p.status = 'active' AND p.product_type = 'variable'
      AND NOT coalesce(p.is_example, false) AND v.stock <= _threshold
  ) x
  ORDER BY x.stock, x.title, x.variant
  LIMIT 300
$$;
REVOKE ALL ON FUNCTION public.low_stock_list(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.low_stock_list(uuid, integer) TO service_role;

-- Panel → Productos. Dueño, soporte o su equipo de catálogo/administración.
-- En gratis solo dice cuántos van por acabarse (sin la lista).
CREATE OR REPLACE FUNCTION public.low_stock_overview(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
  is_boss boolean;
  v_paid boolean;
  t integer;
  v_email boolean;
  v_items jsonb;
  v_count integer;
  v_out integer;
BEGIN
  SELECT tn.owner_user_id INTO v_owner FROM public.tenants tn WHERE tn.id = _tenant_id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN NULL;
  END IF;
  is_boss := v_owner = uid OR public.has_role(uid, 'superadmin'::public.app_role);
  IF NOT is_boss AND NOT public.staff_can(_tenant_id, 'catalogo') THEN
    RETURN NULL;
  END IF;
  v_paid := public.tenant_is_paid(_tenant_id);
  SELECT s.low_stock_threshold, s.low_stock_email INTO t, v_email
  FROM public.tenant_settings s WHERE s.tenant_id = _tenant_id LIMIT 1;
  t := coalesce(t, 5);
  SELECT count(*), count(*) FILTER (WHERE l.stock <= 0),
         coalesce(jsonb_agg(jsonb_build_object('product_id', l.product_id, 'variation_id', l.variation_id,
           'title', l.title, 'variant', l.variant, 'stock', l.stock, 'image', l.image)), '[]'::jsonb)
    INTO v_count, v_out, v_items
  FROM public.low_stock_list(_tenant_id, t) l;
  RETURN jsonb_build_object(
    'paid', v_paid,
    'threshold', t,
    'email', coalesce(v_email, true),
    'can_email', is_boss,
    'count', v_count,
    'out', v_out,
    'items', CASE WHEN v_paid THEN v_items ELSE '[]'::jsonb END);
END;
$$;
REVOKE ALL ON FUNCTION public.low_stock_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.low_stock_overview(uuid) TO authenticated, service_role;

-- Cambiar el límite (dueño o su equipo) y el correo (solo el dueño).
CREATE OR REPLACE FUNCTION public.low_stock_save(_tenant_id uuid, _threshold integer, _email boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
  is_boss boolean;
BEGIN
  SELECT tn.owner_user_id INTO v_owner FROM public.tenants tn WHERE tn.id = _tenant_id;
  IF uid IS NULL OR NOT FOUND THEN
    RAISE EXCEPTION 'No tienes acceso a esta tienda' USING ERRCODE = '42501';
  END IF;
  is_boss := v_owner = uid OR public.has_role(uid, 'superadmin'::public.app_role);
  IF NOT is_boss AND NOT public.staff_can(_tenant_id, 'catalogo') THEN
    RAISE EXCEPTION 'No tienes acceso a esta tienda' USING ERRCODE = '42501';
  END IF;
  IF NOT public.tenant_is_paid(_tenant_id) THEN
    RAISE EXCEPTION 'Los avisos de inventario son del plan Basic o Premium' USING ERRCODE = 'P0001';
  END IF;
  IF _threshold IS NULL OR _threshold < 0 OR _threshold > 999 THEN
    RAISE EXCEPTION 'Escribe un número del 0 al 999' USING ERRCODE = '22023';
  END IF;
  UPDATE public.tenant_settings
  SET low_stock_threshold = _threshold,
      low_stock_email = CASE WHEN is_boss AND _email IS NOT NULL THEN _email ELSE low_stock_email END
  WHERE tenant_id = _tenant_id;
  -- Con el límite nuevo, lo que ya quedó arriba deja de estar avisado.
  UPDATE public.low_stock_events e SET resolved_at = now(), updated_at = now()
  WHERE e.tenant_id = _tenant_id AND e.resolved_at IS NULL AND e.stock > _threshold;
  RETURN public.low_stock_overview(_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.low_stock_save(uuid, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.low_stock_save(uuid, integer, boolean) TO authenticated, service_role;

-- Toogi en el chat: lo que se empezó a acabar desde la última vez que lo dijo.
-- Lo dice una sola vez (queda marcado al pedirlo). Solo el dueño o un
-- empleado administrador; soporte viendo la tienda no lo marca.
CREATE OR REPLACE FUNCTION public.low_stock_toogi(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  t integer;
  v_items jsonb;
  v_count integer;
BEGIN
  IF uid IS NULL THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants tn WHERE tn.id = _tenant_id AND tn.owner_user_id = uid)
     AND NOT public.staff_can(_tenant_id, 'admin') THEN
    RETURN NULL;
  END IF;
  IF NOT public.tenant_is_paid(_tenant_id) THEN
    RETURN NULL;
  END IF;
  SELECT s.low_stock_threshold INTO t FROM public.tenant_settings s WHERE s.tenant_id = _tenant_id LIMIT 1;
  t := coalesce(t, 5);
  WITH fresh AS (
    SELECT p.title, public.variation_label(v.combination) AS variant,
           CASE WHEN e.variation_id IS NULL THEN p.stock ELSE v.stock END AS stock,
           e.variation_id IS NOT NULL AS is_variant
    FROM public.low_stock_events e
    JOIN public.products p ON p.id = e.product_id
    LEFT JOIN public.product_variations v ON v.id = e.variation_id
    WHERE e.tenant_id = _tenant_id AND e.resolved_at IS NULL AND e.toogi_at IS NULL AND p.status = 'active'
  )
  SELECT count(*), coalesce(jsonb_agg(jsonb_build_object('title', f.title, 'variant', f.variant, 'stock', f.stock, 'is_variant', f.is_variant)
           ORDER BY f.stock, f.title), '[]'::jsonb)
    INTO v_count, v_items
  FROM fresh f WHERE f.stock IS NOT NULL AND f.stock <= t;
  UPDATE public.low_stock_events SET toogi_at = now()
  WHERE tenant_id = _tenant_id AND resolved_at IS NULL AND toogi_at IS NULL;
  IF v_count = 0 THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('count', v_count, 'threshold', t, 'items', v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.low_stock_toogi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.low_stock_toogi(uuid) TO authenticated, service_role;

-- Enlace «Dejar de recibir estos correos» (página /baja?tipo=inventario).
CREATE OR REPLACE FUNCTION public.low_stock_unsubscribe(p_token uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.tenant_settings SET low_stock_email = false WHERE low_stock_unsub_token = p_token;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.low_stock_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.low_stock_unsubscribe(uuid) TO anon, authenticated, service_role;

-- Para el correo: por tienda, los avisos nuevos (de los últimos 3 días) que
-- siguen bajos. Solo tiendas activas con plan pagado, con el correo encendido
-- y sin otro correo de inventario en las últimas 20 horas.
CREATE OR REPLACE FUNCTION public.low_stock_email_batch()
RETURNS TABLE (tenant_id uuid, store_name text, host text, owner_email text, unsub_token uuid,
               threshold integer, event_ids bigint[], items jsonb, still_low integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH cand AS (
    SELECT e.id, e.tenant_id, p.title, public.variation_label(v.combination) AS variant,
           CASE WHEN e.variation_id IS NULL THEN p.stock ELSE v.stock END AS stock
    FROM public.low_stock_events e
    JOIN public.products p ON p.id = e.product_id
    LEFT JOIN public.product_variations v ON v.id = e.variation_id
    WHERE e.resolved_at IS NULL AND e.emailed_at IS NULL AND e.created_at > now() - interval '3 days'
      AND p.status = 'active'
  )
  SELECT tn.id, tn.name, coalesce(tn.primary_host, ''), u.email::text, s.low_stock_unsub_token, s.low_stock_threshold,
         array_agg(c.id ORDER BY c.stock, c.title),
         jsonb_agg(jsonb_build_object('title', c.title, 'variant', c.variant, 'stock', c.stock) ORDER BY c.stock, c.title),
         (SELECT count(*)::int FROM public.low_stock_list(tn.id, s.low_stock_threshold))
  FROM cand c
  JOIN public.tenants tn ON tn.id = c.tenant_id
  JOIN public.tenant_settings s ON s.tenant_id = tn.id
  JOIN auth.users u ON u.id = tn.owner_user_id
  WHERE c.stock IS NOT NULL AND c.stock <= s.low_stock_threshold
    AND s.low_stock_email
    AND tn.status = 'active'
    AND public.tenant_is_paid(tn.id)
    AND u.email IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.low_stock_events x
                    WHERE x.tenant_id = tn.id AND x.emailed_at > now() - interval '20 hours')
  GROUP BY tn.id, tn.name, tn.primary_host, u.email, s.low_stock_unsub_token, s.low_stock_threshold
$$;
REVOKE ALL ON FUNCTION public.low_stock_email_batch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.low_stock_email_batch() TO service_role;

-- ── Descontar existencias al venderse ──────────────────────────────────────
-- El descuento en sí (sin revisar permisos; lo usan el disparador y la RPC).
CREATE OR REPLACE FUNCTION public.apply_order_stock_internal(p_order_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  o RECORD;
  it RECORD;
  prev text;
BEGIN
  -- FOR UPDATE: dos llamadas simultáneas no descuentan dos veces.
  SELECT id, stock_applied INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR o.stock_applied THEN
    RETURN false;
  END IF;
  -- Descontar existencias por un pedido no va al historial de empleados.
  prev := current_setting('toogo.skip_activity', true);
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
    ELSIF coalesce(it.product_type, 'simple') <> 'service' THEN
      UPDATE public.products
      SET stock = GREATEST(stock - it.qty, 0), updated_at = now()
      WHERE id = it.product_id AND stock IS NOT NULL;
    END IF;
  END LOOP;

  UPDATE public.orders SET stock_applied = true WHERE id = p_order_id;
  PERFORM set_config('toogo.skip_activity', coalesce(prev, ''), true);
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.apply_order_stock_internal(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_order_stock_internal(uuid) TO service_role;

-- El panel la sigue llamando al marcar «Pagado» (ya no hace falta, pero no estorba).
CREATE OR REPLACE FUNCTION public.apply_order_stock(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  o RECORD;
BEGIN
  SELECT id, tenant_id, stock_applied INTO o FROM public.orders WHERE id = p_order_id;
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
  IF o.stock_applied OR NOT public.apply_order_stock_internal(p_order_id) THEN
    RETURN jsonb_build_object('ok', true, 'already_applied', true);
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- Pedido que pasa a vendido (Pagado, Enviado o Entregado) desde un estado no
-- vendido: descuenta existencias una vez. Pedidos viejos que ya estaban
-- vendidos no se descuentan de nuevo al moverlos (p. ej. Pagado → Enviado).
CREATE OR REPLACE FUNCTION public.trg_orders_stock_on_sale()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.stock_applied
     OR NEW.status::text NOT IN ('paid', 'shipped', 'delivered')
     OR OLD.status::text IN ('paid', 'shipped', 'delivered') THEN
    RETURN NULL;
  END IF;
  PERFORM public.apply_order_stock_internal(NEW.id);
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'orders_stock_on_sale %: %', NEW.id, SQLERRM;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS orders_stock_on_sale ON public.orders;
CREATE TRIGGER orders_stock_on_sale AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_orders_stock_on_sale();

-- ── Correo cada hora ───────────────────────────────────────────────────────
-- Misma llamada (y cabecera secreta) que la tarea de recordatorios, a otra función.
DO $$
DECLARE
  cmd text;
BEGIN
  SELECT replace(command, '/functions/v1/store-followups', '/functions/v1/low-stock-alerts') INTO cmd
  FROM cron.job WHERE jobname = 'store-followups-daily';
  IF cmd IS NULL OR position('/functions/v1/low-stock-alerts' IN cmd) = 0 THEN
    RAISE NOTICE 'No encontré la tarea store-followups-daily: la de inventario se crea a mano';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'low-stock-alerts-hourly') THEN
    PERFORM cron.unschedule('low-stock-alerts-hourly');
  END IF;
  PERFORM cron.schedule('low-stock-alerts-hourly', '15 * * * *', cmd);
END;
$$;

-- Historial de empleados: cambiar el límite es «Cambió los avisos de inventario».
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
    WHEN 'settings.stock' THEN RETURN 'Cambió los avisos de inventario';
    WHEN 'settings.other' THEN RETURN 'Cambió los ajustes de la tienda';
    ELSE RETURN coalesce(_name, _action);
  END CASE;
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
        WHEN k LIKE 'low_stock%' THEN 'settings.stock'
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
