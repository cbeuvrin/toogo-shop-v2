-- Carritos abandonados (planes Basic y Premium).
--
-- El carrito vive en el navegador del comprador; solo se puede recuperar a quien
-- escribió su correo en el paso de pago. Ahí la tienda guarda sus datos y sus
-- productos (checkout_save). Si no compra:
--   · a la hora le llega un correo a nombre de la tienda y, si sigue sin
--     comprar, otro al día siguiente (máximo dos; el segundo puede llevar un
--     cupón que elige el vendedor). Lo manda la función abandoned-carts.
--   · el vendedor lo ve en Órdenes, con un botón para escribirle por WhatsApp.
--   · Toogi se lo dice una vez en el chat.
-- El enlace del correo abre la tienda con el carrito lleno y el pago listo
-- (checkout_restore). Cuando esa persona compra (mismo correo), el carrito se
-- cierra solo; si antes le llegó un recordatorio, abrió el enlace o el vendedor
-- le escribió, cuenta como recuperado.
-- En plan gratis se guarda igual, pero el vendedor solo ve cuántos fueron.

-- ── Ajustes del vendedor ───────────────────────────────────────────────────
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS cart_recovery_email boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS cart_recovery_coupon_id uuid
    REFERENCES public.tenant_store_coupons(id) ON DELETE SET NULL;

-- ── Carritos ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.abandoned_checkouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  -- Va en el enlace del correo y en el navegador del comprador.
  token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  email text NOT NULL,
  name text,
  phone text,
  -- Dominio donde compraba (para que el enlace lo regrese al mismo lugar).
  host text,
  -- [{product_id, variation_id, quantity, title, variant, price, image}]
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  item_count integer NOT NULL DEFAULT 0,
  subtotal_mxn numeric(12,2) NOT NULL DEFAULT 0,
  -- open: no ha comprado · recovered: compró después de un recordatorio, del
  -- enlace o de que le escribieran · bought: compró solo · dismissed: el
  -- vendedor lo quitó de la lista.
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'recovered', 'bought', 'dismissed')),
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  order_total_mxn numeric(12,2),
  email1_at timestamptz,
  email2_at timestamptz,
  -- Cupón que llevó el segundo correo (se aplica al regresar).
  coupon_code text,
  clicked_at timestamptz,
  contacted_at timestamptz,
  toogi_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Última vez que el comprador tocó el pago.
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS abandoned_checkouts_tenant_idx ON public.abandoned_checkouts (tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS abandoned_checkouts_email_idx ON public.abandoned_checkouts (tenant_id, email) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS abandoned_checkouts_due_idx ON public.abandoned_checkouts (updated_at) WHERE status = 'open';
ALTER TABLE public.abandoned_checkouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.abandoned_checkouts FROM anon, authenticated;

-- Compradores que ya no quieren recordatorios de una tienda.
CREATE TABLE IF NOT EXISTS public.checkout_email_optouts (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, email)
);
ALTER TABLE public.checkout_email_optouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.checkout_email_optouts FROM anon, authenticated;

-- ── Guardar el carrito desde el pago (comprador sin cuenta) ────────────────
-- Revisa todo del lado del servidor: la tienda, el dominio, el correo y que los
-- productos sean de esa tienda y estén a la venta; el precio es el de hoy.
-- Devuelve el token (el navegador lo guarda para actualizar la misma fila).
CREATE OR REPLACE FUNCTION public.checkout_save(
  p_tenant_id uuid, p_token uuid, p_email text, p_name text, p_phone text, p_items jsonb, p_host text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_host text := lower(btrim(coalesce(p_host, '')));
  v_name text := nullif(left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g')), 120), '');
  v_phone text := nullif(left(btrim(regexp_replace(coalesce(p_phone, ''), '[^0-9+() -]', '', 'g')), 30), '');
  v_items jsonb;
  v_count integer;
  v_sub numeric;
  v_id uuid;
  v_status text;
  v_token uuid;
BEGIN
  IF p_tenant_id IS NULL OR length(v_email) > 254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RETURN NULL;
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0
     OR jsonb_array_length(p_items) > 50 THEN
    RETURN NULL;
  END IF;
  -- Solo desde la tienda misma (su dominio o su subdominio).
  IF NOT EXISTS (
    SELECT 1 FROM public.tenants tn
    WHERE tn.id = p_tenant_id AND tn.status = 'active'
      AND (lower(tn.primary_host) = v_host
           OR v_host IN (SELECT lower(h) FROM unnest(coalesce(tn.extra_hosts, '{}'::text[])) h))
  ) THEN
    RETURN NULL;
  END IF;

  BEGIN
    WITH raw AS (
      SELECT DISTINCT ON (r.pid, r.vid) r.pid, r.vid, r.qty, r.ord
      FROM (
        SELECT (e ->> 'product_id')::uuid AS pid,
               nullif(e ->> 'variation_id', '')::uuid AS vid,
               least(greatest(coalesce((e ->> 'quantity')::integer, 1), 1), 99) AS qty,
               t.ord
        FROM jsonb_array_elements(p_items) WITH ORDINALITY AS t(e, ord)
      ) r
      ORDER BY r.pid, r.vid, r.ord
    ), val AS (
      SELECT raw.ord, raw.pid, raw.vid, raw.qty, p.title,
             -- «Talla: 30 · Color: Negro» (el comprador no sabe qué es «30» solo).
             (SELECT string_agg(x.key || ': ' || x.val, ' · ') FROM jsonb_each_text(v.combination) AS x(key, val)) AS variant,
             CASE WHEN v.id IS NOT NULL AND coalesce(v.price_modifier, 0) > 0 THEN v.price_modifier
                  WHEN coalesce(p.sale_price_mxn, 0) > 0 AND p.sale_price_mxn < p.price_mxn THEN p.sale_price_mxn
                  ELSE coalesce(p.price_mxn, 0) END AS price,
             (SELECT i.url FROM public.product_images i WHERE i.product_id = p.id
              ORDER BY i.sort NULLS LAST, i.created_at LIMIT 1) AS image
      FROM raw
      JOIN public.products p ON p.id = raw.pid AND p.tenant_id = p_tenant_id
        AND p.status = 'active' AND p.product_type <> 'service'
      LEFT JOIN public.product_variations v ON v.id = raw.vid AND v.product_id = p.id
      WHERE (raw.vid IS NULL) = (v.id IS NULL)
        AND NOT (p.product_type = 'variable' AND raw.vid IS NULL)
    )
    SELECT jsonb_agg(jsonb_build_object('product_id', pid, 'variation_id', vid, 'quantity', qty, 'title', title,
                                        'variant', variant, 'price', price, 'image', image) ORDER BY ord),
           sum(qty)::integer, sum(qty * price)
      INTO v_items, v_count, v_sub
    FROM val;
  EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RETURN NULL;
  END;
  IF v_items IS NULL THEN
    RETURN NULL;
  END IF;

  -- Su fila (por el token que guardó su navegador), si sigue abierta.
  IF p_token IS NOT NULL THEN
    SELECT c.id, c.status INTO v_id, v_status FROM public.abandoned_checkouts c
    WHERE c.token = p_token AND c.tenant_id = p_tenant_id;
    IF v_id IS NOT NULL AND v_status <> 'open' THEN
      v_id := NULL;
    END IF;
  END IF;
  -- Mismo comprador desde otro aparato: la misma fila abierta de esta semana.
  IF v_id IS NULL THEN
    SELECT c.id INTO v_id FROM public.abandoned_checkouts c
    WHERE c.tenant_id = p_tenant_id AND c.email = v_email AND c.status = 'open'
      AND c.updated_at > now() - interval '7 days'
    ORDER BY c.updated_at DESC LIMIT 1;
  END IF;

  IF v_id IS NULL THEN
    -- Freno contra abusos: una tienda no recibe más de 120 carritos nuevos por hora.
    IF (SELECT count(*) FROM public.abandoned_checkouts c
        WHERE c.tenant_id = p_tenant_id AND c.created_at > now() - interval '1 hour') >= 120 THEN
      RETURN NULL;
    END IF;
    INSERT INTO public.abandoned_checkouts (tenant_id, email, name, phone, host, items, item_count, subtotal_mxn)
    VALUES (p_tenant_id, v_email, v_name, v_phone, v_host, v_items, v_count, v_sub)
    RETURNING token INTO v_token;
    RETURN v_token;
  END IF;

  UPDATE public.abandoned_checkouts c
  SET email = v_email, name = coalesce(v_name, c.name), phone = coalesce(v_phone, c.phone), host = v_host,
      items = v_items, item_count = v_count, subtotal_mxn = v_sub, updated_at = now()
  WHERE c.id = v_id
  RETURNING c.token INTO v_token;
  RETURN v_token;
END;
$$;
REVOKE ALL ON FUNCTION public.checkout_save(uuid, uuid, text, text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.checkout_save(uuid, uuid, text, text, text, jsonb, text) TO anon, authenticated, service_role;

-- ¿Esta tienda manda recordatorios? (para la nota debajo del correo en el pago)
CREATE OR REPLACE FUNCTION public.checkout_reminders_on(p_tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tenants tn
    LEFT JOIN public.tenant_settings s ON s.tenant_id = tn.id
    WHERE tn.id = p_tenant_id AND tn.status = 'active' AND public.tenant_is_paid(tn.id)
      AND coalesce(s.cart_recovery_email, true)
  );
$$;
REVOKE ALL ON FUNCTION public.checkout_reminders_on(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.checkout_reminders_on(uuid) TO anon, authenticated, service_role;

-- ── Regresar el carrito (enlace del correo o del WhatsApp) ─────────────────
-- Productos con su precio y existencias de hoy (lo agotado no regresa), los
-- datos del comprador para el pago y el cupón si ya se lo mandamos.
CREATE OR REPLACE FUNCTION public.checkout_restore(p_tenant_id uuid, p_token uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  c public.abandoned_checkouts%ROWTYPE;
  v_items jsonb;
BEGIN
  SELECT * INTO c FROM public.abandoned_checkouts x WHERE x.token = p_token AND x.tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF c.status IN ('recovered', 'bought') THEN
    RETURN jsonb_build_object('done', true);
  END IF;

  WITH it AS (
    SELECT t.e, t.ord FROM jsonb_array_elements(c.items) WITH ORDINALITY AS t(e, ord)
  ), cur AS (
    SELECT it.ord, p.id, p.title, v.id AS vid, v.combination, v.sku,
           CASE WHEN v.id IS NOT NULL AND coalesce(v.price_modifier, 0) > 0 THEN v.price_modifier
                WHEN coalesce(p.sale_price_mxn, 0) > 0 AND p.sale_price_mxn < p.price_mxn THEN p.sale_price_mxn
                ELSE coalesce(p.price_mxn, 0) END AS price,
           coalesce(CASE WHEN v.id IS NULL THEN p.stock ELSE v.stock END, 0) AS stock,
           coalesce((it.e ->> 'quantity')::integer, 1) AS qty,
           (SELECT coalesce(jsonb_agg(i.url ORDER BY i.sort NULLS LAST, i.created_at), '[]'::jsonb)
            FROM public.product_images i WHERE i.product_id = p.id) AS images
    FROM it
    JOIN public.products p ON p.id = (it.e ->> 'product_id')::uuid AND p.tenant_id = c.tenant_id
      AND p.status = 'active' AND p.product_type <> 'service'
    LEFT JOIN public.product_variations v ON v.id = nullif(it.e ->> 'variation_id', '')::uuid AND v.product_id = p.id
    WHERE (nullif(it.e ->> 'variation_id', '') IS NULL) = (v.id IS NULL)
  )
  SELECT jsonb_agg(jsonb_build_object(
           'id', id, 'title', title, 'price_mxn', price, 'images', images, 'stock', stock,
           'quantity', least(qty, stock), 'variation_id', vid,
           'variation_data', CASE WHEN vid IS NULL THEN NULL ELSE jsonb_build_object('combination', combination, 'sku', sku) END)
         ORDER BY ord)
    INTO v_items
  FROM cur WHERE stock > 0;

  UPDATE public.abandoned_checkouts SET clicked_at = coalesce(clicked_at, now()) WHERE id = c.id;
  RETURN jsonb_build_object(
    'done', false,
    'items', coalesce(v_items, '[]'::jsonb),
    'missing', jsonb_array_length(c.items) - coalesce(jsonb_array_length(v_items), 0),
    'customer', jsonb_build_object('name', c.name, 'email', c.email, 'phone', c.phone),
    'coupon', CASE WHEN c.email2_at IS NOT NULL THEN c.coupon_code END);
END;
$$;
REVOKE ALL ON FUNCTION public.checkout_restore(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.checkout_restore(uuid, uuid) TO anon, authenticated, service_role;

-- Enlace «No quiero más recordatorios» (página /baja?tipo=carrito).
-- Devuelve el nombre de la tienda (o null si el enlace no existe).
CREATE OR REPLACE FUNCTION public.checkout_unsubscribe(p_token uuid)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid;
  v_email text;
  v_store text;
BEGIN
  SELECT c.tenant_id, c.email, tn.name INTO v_tenant, v_email, v_store
  FROM public.abandoned_checkouts c JOIN public.tenants tn ON tn.id = c.tenant_id
  WHERE c.token = p_token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.checkout_email_optouts (tenant_id, email) VALUES (v_tenant, v_email)
  ON CONFLICT DO NOTHING;
  RETURN coalesce(nullif(btrim(v_store), ''), 'la tienda');
END;
$$;
REVOKE ALL ON FUNCTION public.checkout_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.checkout_unsubscribe(uuid) TO anon, authenticated, service_role;

-- ── Cuando compra, el carrito se cierra ────────────────────────────────────
-- Cuenta como compra: un pedido pagado (o enviado o entregado) o un pedido por
-- WhatsApp (el comprador ya está hablando con la tienda). Un pago con tarjeta
-- rechazado deja el pedido pendiente: ese carrito sigue abierto.
CREATE OR REPLACE FUNCTION public.trg_checkout_on_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  sold text[] := ARRAY['paid', 'shipped', 'delivered'];
BEGIN
  IF NEW.customer_email IS NULL OR btrim(NEW.customer_email) = '' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT (NEW.status::text = ANY (sold) OR NEW.payment_provider::text = 'whatsapp') THEN
      RETURN NULL;
    END IF;
  ELSIF NOT (NEW.status::text = ANY (sold)) OR OLD.status::text = ANY (sold) THEN
    RETURN NULL;
  END IF;
  UPDATE public.abandoned_checkouts c
  SET status = CASE WHEN c.email1_at IS NOT NULL OR c.clicked_at IS NOT NULL OR c.contacted_at IS NOT NULL
                    THEN 'recovered' ELSE 'bought' END,
      order_id = NEW.id,
      order_total_mxn = NEW.total_mxn,
      closed_at = now()
  WHERE c.tenant_id = NEW.tenant_id
    AND c.email = lower(btrim(NEW.customer_email))
    AND c.status IN ('open', 'dismissed')
    AND c.created_at > now() - interval '30 days';
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'carritos: %', SQLERRM;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS orders_close_checkout ON public.orders;
CREATE TRIGGER orders_close_checkout AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_checkout_on_order();

-- ── Panel (Órdenes) ────────────────────────────────────────────────────────
-- Lo ven el dueño, soporte y el equipo con Ventas (o Administrador).
CREATE OR REPLACE FUNCTION public.checkout_overview(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
  is_boss boolean;
  v_paid boolean;
  v_email boolean;
  v_coupon uuid;
  v_week jsonb;
  v_rec jsonb;
  v_items jsonb := '[]'::jsonb;
  v_coupons jsonb := '[]'::jsonb;
  v_store text;
BEGIN
  SELECT tn.owner_user_id, tn.name INTO v_owner, v_store FROM public.tenants tn WHERE tn.id = _tenant_id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN NULL;
  END IF;
  is_boss := v_owner = uid OR public.has_role(uid, 'superadmin'::public.app_role);
  IF NOT is_boss AND NOT public.staff_can(_tenant_id, 'ventas') THEN
    RETURN NULL;
  END IF;
  v_paid := public.tenant_is_paid(_tenant_id);
  SELECT s.cart_recovery_email, s.cart_recovery_coupon_id INTO v_email, v_coupon
  FROM public.tenant_settings s WHERE s.tenant_id = _tenant_id LIMIT 1;

  -- Esta semana: quién se fue sin comprar (lo único que ve el plan gratis).
  SELECT jsonb_build_object('count', count(*), 'total', coalesce(sum(c.subtotal_mxn), 0)) INTO v_week
  FROM public.abandoned_checkouts c
  WHERE c.tenant_id = _tenant_id AND c.status IN ('open', 'dismissed')
    AND c.updated_at < now() - interval '1 hour' AND c.updated_at > now() - interval '7 days';
  SELECT jsonb_build_object('count', count(*), 'total', coalesce(sum(coalesce(c.order_total_mxn, c.subtotal_mxn)), 0)) INTO v_rec
  FROM public.abandoned_checkouts c
  WHERE c.tenant_id = _tenant_id AND c.status = 'recovered' AND c.closed_at > now() - interval '30 days';

  IF v_paid THEN
    SELECT coalesce(jsonb_agg(x.j ORDER BY x.at DESC), '[]'::jsonb) INTO v_items FROM (
      SELECT coalesce(c.closed_at, c.updated_at) AS at, jsonb_build_object(
        'id', c.id, 'token', c.token, 'name', c.name, 'email', c.email, 'phone', c.phone,
        'host', coalesce(nullif(c.host, ''), tn.primary_host),
        'items', c.items, 'item_count', c.item_count, 'subtotal', c.subtotal_mxn, 'status', c.status,
        'updated_at', c.updated_at, 'email1_at', c.email1_at, 'email2_at', c.email2_at,
        'clicked_at', c.clicked_at, 'contacted_at', c.contacted_at, 'closed_at', c.closed_at,
        'order_total', c.order_total_mxn,
        'no_email', EXISTS (SELECT 1 FROM public.checkout_email_optouts o WHERE o.tenant_id = c.tenant_id AND o.email = c.email)) AS j
      FROM public.abandoned_checkouts c JOIN public.tenants tn ON tn.id = c.tenant_id
      WHERE c.tenant_id = _tenant_id AND c.updated_at > now() - interval '30 days'
        AND ((c.status = 'open' AND c.updated_at < now() - interval '1 hour') OR c.status = 'recovered')
      ORDER BY coalesce(c.closed_at, c.updated_at) DESC
      LIMIT 100
    ) x;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'code', k.code, 'discount_type', k.discount_type,
             'discount_value', k.discount_value, 'all', k.applies_to_all_products) ORDER BY k.created_at DESC), '[]'::jsonb)
      INTO v_coupons
    FROM public.tenant_store_coupons k
    WHERE k.tenant_id = _tenant_id AND k.is_active AND (k.expires_at IS NULL OR k.expires_at > now());
  END IF;

  RETURN jsonb_build_object(
    'paid', v_paid,
    'store', v_store,
    'email', coalesce(v_email, true),
    'coupon_id', v_coupon,
    'can_edit', is_boss OR public.staff_can(_tenant_id, 'admin'),
    'week', v_week,
    'recovered', v_rec,
    'items', v_items,
    'coupons', v_coupons);
END;
$$;
REVOKE ALL ON FUNCTION public.checkout_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_overview(uuid) TO authenticated, service_role;

-- Encender o apagar los correos y elegir el cupón del segundo correo
-- (dueño, soporte o Administrador).
CREATE OR REPLACE FUNCTION public.checkout_settings_save(_tenant_id uuid, _email boolean, _coupon_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
BEGIN
  SELECT tn.owner_user_id INTO v_owner FROM public.tenants tn WHERE tn.id = _tenant_id;
  IF uid IS NULL OR NOT FOUND THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar esto';
  END IF;
  IF v_owner IS DISTINCT FROM uid AND NOT public.has_role(uid, 'superadmin'::public.app_role)
     AND NOT public.staff_can(_tenant_id, 'admin') THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar esto';
  END IF;
  IF NOT public.tenant_is_paid(_tenant_id) THEN
    RAISE EXCEPTION 'Disponible en el plan Basic';
  END IF;
  IF _coupon_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.tenant_store_coupons k WHERE k.id = _coupon_id AND k.tenant_id = _tenant_id) THEN
    RAISE EXCEPTION 'Ese cupón no es de esta tienda';
  END IF;
  UPDATE public.tenant_settings
  SET cart_recovery_email = coalesce(_email, cart_recovery_email), cart_recovery_coupon_id = _coupon_id
  WHERE tenant_id = _tenant_id;
  RETURN public.checkout_overview(_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.checkout_settings_save(uuid, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_settings_save(uuid, boolean, uuid) TO authenticated, service_role;

-- El vendedor le escribió por WhatsApp (queda en el historial del equipo).
CREATE OR REPLACE FUNCTION public.checkout_contacted(_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_tenant uuid;
  v_name text;
  v_owner uuid;
BEGIN
  SELECT c.tenant_id, coalesce(nullif(c.name, ''), c.email), tn.owner_user_id INTO v_tenant, v_name, v_owner
  FROM public.abandoned_checkouts c JOIN public.tenants tn ON tn.id = c.tenant_id WHERE c.id = _id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_owner IS DISTINCT FROM uid AND NOT public.has_role(uid, 'superadmin'::public.app_role)
     AND NOT public.staff_can(v_tenant, 'ventas') THEN
    RETURN false;
  END IF;
  UPDATE public.abandoned_checkouts SET contacted_at = coalesce(contacted_at, now()) WHERE id = _id;
  PERFORM public.log_staff_activity(v_tenant, 'cart.contact', _id::text,
    format('Le escribió por WhatsApp a %s por su carrito', v_name), NULL, NULL, 60);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.checkout_contacted(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_contacted(uuid) TO authenticated, service_role;

-- Quitarlo de la lista (no le llegan más recordatorios).
CREATE OR REPLACE FUNCTION public.checkout_dismiss(_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_tenant uuid;
  v_name text;
  v_owner uuid;
BEGIN
  SELECT c.tenant_id, coalesce(nullif(c.name, ''), c.email), tn.owner_user_id INTO v_tenant, v_name, v_owner
  FROM public.abandoned_checkouts c JOIN public.tenants tn ON tn.id = c.tenant_id WHERE c.id = _id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_owner IS DISTINCT FROM uid AND NOT public.has_role(uid, 'superadmin'::public.app_role)
     AND NOT public.staff_can(v_tenant, 'ventas') THEN
    RETURN false;
  END IF;
  UPDATE public.abandoned_checkouts SET status = 'dismissed', closed_at = now() WHERE id = _id AND status = 'open';
  IF FOUND THEN
    PERFORM public.log_staff_activity(v_tenant, 'cart.dismiss', _id::text,
      format('Quitó el carrito de %s', v_name), NULL, NULL, 0);
  END IF;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.checkout_dismiss(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_dismiss(uuid) TO authenticated, service_role;

-- Lo que Toogi dice en el chat, una sola vez: los carritos que se quedaron
-- sin comprar desde la última vez (de los últimos 3 días).
CREATE OR REPLACE FUNCTION public.checkout_toogi(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
  v_count integer;
  v_total numeric;
  v_names jsonb;
  v_email boolean;
BEGIN
  SELECT tn.owner_user_id INTO v_owner FROM public.tenants tn WHERE tn.id = _tenant_id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF v_owner IS DISTINCT FROM uid AND NOT public.has_role(uid, 'superadmin'::public.app_role)
     AND NOT public.staff_can(_tenant_id, 'ventas') THEN
    RETURN NULL;
  END IF;
  IF NOT public.tenant_is_paid(_tenant_id) THEN
    RETURN NULL;
  END IF;
  WITH n AS (
    UPDATE public.abandoned_checkouts c SET toogi_at = now()
    WHERE c.tenant_id = _tenant_id AND c.status = 'open' AND c.toogi_at IS NULL
      AND c.updated_at < now() - interval '1 hour' AND c.updated_at > now() - interval '3 days'
    RETURNING c.name, c.email, c.subtotal_mxn, c.updated_at
  )
  SELECT count(*)::integer, coalesce(sum(subtotal_mxn), 0),
         coalesce(jsonb_agg(coalesce(nullif(split_part(btrim(name), ' ', 1), ''), split_part(email, '@', 1))
                  ORDER BY updated_at DESC), '[]'::jsonb)
    INTO v_count, v_total, v_names
  FROM n;
  IF v_count = 0 THEN
    RETURN NULL;
  END IF;
  SELECT s.cart_recovery_email INTO v_email FROM public.tenant_settings s WHERE s.tenant_id = _tenant_id LIMIT 1;
  RETURN jsonb_build_object('count', v_count, 'total', v_total, 'names', v_names, 'email', coalesce(v_email, true));
END;
$$;
REVOKE ALL ON FUNCTION public.checkout_toogi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_toogi(uuid) TO authenticated, service_role;

-- ── Correos al comprador ───────────────────────────────────────────────────
-- Los que tocan ahora (lo llama abandoned-carts cada 15 minutos):
--   1.º a la hora de irse (si se fue hace menos de un día),
--   2.º un día después del primero, si sigue sin comprar.
-- Solo tiendas activas con plan pagado y los correos encendidos; nunca a quien
-- se dio de baja, ni si ya compró, ni más de 2 recordatorios de carrito al día
-- a la misma dirección (de todas las tiendas), ni más de 100 al día por tienda.
CREATE OR REPLACE FUNCTION public.checkout_email_batch()
RETURNS TABLE (id uuid, token uuid, stage integer, email text, name text, items jsonb, subtotal numeric,
               tenant_id uuid, store_name text, host text, logo_url text, reply_to text, coupon jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH due AS (
    SELECT c.*, CASE WHEN c.email1_at IS NULL THEN 1 ELSE 2 END AS stage
    FROM public.abandoned_checkouts c
    WHERE c.status = 'open'
      AND c.updated_at < now() - interval '1 hour'
      AND ((c.email1_at IS NULL AND c.updated_at > now() - interval '24 hours')
        OR (c.email1_at IS NOT NULL AND c.email2_at IS NULL
            AND c.email1_at < now() - interval '23 hours' AND c.email1_at > now() - interval '72 hours'))
  )
  SELECT d.id, d.token, d.stage, d.email, d.name, d.items, d.subtotal_mxn, tn.id, tn.name,
         coalesce(nullif(d.host, ''), tn.primary_host), s.logo_url, u.email::text,
         CASE WHEN d.stage = 2 THEN (
           SELECT jsonb_build_object('code', k.code, 'discount_type', k.discount_type, 'discount_value', k.discount_value,
                                     'max_discount', k.max_discount_amount)
           FROM public.tenant_store_coupons k
           WHERE k.id = s.cart_recovery_coupon_id AND k.tenant_id = tn.id AND k.is_active
             AND (k.starts_at IS NULL OR k.starts_at <= now())
             AND (k.expires_at IS NULL OR k.expires_at > now() + interval '12 hours')
             AND (k.max_total_uses IS NULL OR coalesce(k.current_uses, 0) < k.max_total_uses)
             AND (k.minimum_purchase_amount IS NULL OR d.subtotal_mxn >= k.minimum_purchase_amount)
             -- Igual que en el pago: para toda la tienda o para alguno de sus productos.
             AND (k.applies_to_all_products OR EXISTS (
               SELECT 1 FROM jsonb_array_elements(d.items) it
               WHERE coalesce(k.applies_to_products, '[]'::jsonb) ? (it ->> 'product_id')))
         ) END
  FROM due d
  JOIN public.tenants tn ON tn.id = d.tenant_id
  JOIN public.tenant_settings s ON s.tenant_id = tn.id
  JOIN auth.users u ON u.id = tn.owner_user_id
  WHERE tn.status = 'active'
    AND public.tenant_is_paid(tn.id)
    AND coalesce(s.cart_recovery_email, true)
    AND position('.' IN coalesce(nullif(d.host, ''), tn.primary_host, '')) > 0
    AND NOT EXISTS (SELECT 1 FROM public.checkout_email_optouts o WHERE o.tenant_id = d.tenant_id AND o.email = d.email)
    AND NOT EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.tenant_id = d.tenant_id AND lower(btrim(o.customer_email)) = d.email
        AND o.created_at > d.created_at - interval '5 minutes'
        AND (o.status::text IN ('paid', 'shipped', 'delivered') OR o.payment_provider::text = 'whatsapp'))
    -- Se cuentan correos, no carritos (un carrito puede llevar dos).
    AND (SELECT coalesce(sum(coalesce((x.email1_at > now() - interval '24 hours')::int, 0)
                           + coalesce((x.email2_at > now() - interval '24 hours')::int, 0)), 0)
         FROM public.abandoned_checkouts x WHERE x.email = d.email) < 2
    AND (SELECT coalesce(sum(coalesce((x.email1_at > now() - interval '24 hours')::int, 0)
                           + coalesce((x.email2_at > now() - interval '24 hours')::int, 0)), 0)
         FROM public.abandoned_checkouts x WHERE x.tenant_id = d.tenant_id) < 100
  ORDER BY d.updated_at
  LIMIT 100
$$;
REVOKE ALL ON FUNCTION public.checkout_email_batch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_email_batch() TO service_role;

-- ── Tareas ─────────────────────────────────────────────────────────────────
-- Correos cada 15 minutos: misma llamada (y cabecera secreta) que la tarea de
-- recordatorios, a otra función.
DO $$
DECLARE
  cmd text;
BEGIN
  SELECT replace(command, '/functions/v1/store-followups', '/functions/v1/abandoned-carts') INTO cmd
  FROM cron.job WHERE jobname = 'store-followups-daily';
  IF cmd IS NULL OR position('/functions/v1/abandoned-carts' IN cmd) = 0 THEN
    RAISE NOTICE 'No encontré la tarea store-followups-daily: la de carritos se crea a mano';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'abandoned-carts-15min') THEN
    PERFORM cron.unschedule('abandoned-carts-15min');
  END IF;
  PERFORM cron.schedule('abandoned-carts-15min', '*/15 * * * *', cmd);
END;
$$;

-- Los carritos se borran a los 90 días (las bajas se quedan).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'abandoned-carts-cleanup') THEN
    PERFORM cron.unschedule('abandoned-carts-cleanup');
  END IF;
  PERFORM cron.schedule('abandoned-carts-cleanup', '45 9 * * *',
    $c$DELETE FROM public.abandoned_checkouts WHERE updated_at < now() - interval '90 days'$c$);
END;
$$;

-- ── Historial de empleados ─────────────────────────────────────────────────
-- Cambiar los recordatorios es «Cambió los recordatorios de carrito».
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
    WHEN 'settings.carts' THEN RETURN 'Cambió los recordatorios de carrito';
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
        WHEN k LIKE 'cart_recovery%' THEN 'settings.carts'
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
