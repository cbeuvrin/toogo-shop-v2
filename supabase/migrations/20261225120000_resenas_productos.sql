-- Reseñas de productos (todos los planes).
--
-- El vendedor las enciende o apaga (Mis Productos → Reseñas, o diciéndole que
-- sí a Toogi en el panel). Encendidas:
--   · cualquier visitante califica un producto (estrellas, comentario, su
--     nombre y su correo, que no se publica) desde la ficha del producto, que
--     es la misma en todos los diseños.
--   · a quien compró le llega un correo de la tienda para calificar: 5 días
--     después de que su pedido queda pagado (o 1 día después de marcarlo
--     entregado). Esas reseñas llevan «Compró este producto».
--   · ninguna reseña sale en la tienda hasta que el vendedor la aprueba; Toogi
--     le avisa en el chat que tiene reseñas por aprobar.
-- Apagadas: no se ven, no se pueden escribir y no salen correos.

-- ── Ajustes del vendedor ───────────────────────────────────────────────────
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS reviews_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reviews_request_email boolean NOT NULL DEFAULT true;

-- Lo que contestó a Toogi (o eligió en el panel): ya no se le vuelve a preguntar.
ALTER TABLE public.tenant_activation
  ADD COLUMN IF NOT EXISTS reviews_pref text CHECK (reviews_pref IN ('si', 'no'));

-- ── Reseñas ────────────────────────────────────────────────────────────────
-- Una por persona (correo) y producto: si vuelve a escribir, se cambia la suya
-- y regresa a «por aprobar».
CREATE TABLE IF NOT EXISTS public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  email text NOT NULL,
  name text NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  -- Escrita con la liga del correo de su compra.
  verified boolean NOT NULL DEFAULT false,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'hidden')),
  host text,
  toogi_at timestamptz,
  moderated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, email)
);
CREATE INDEX IF NOT EXISTS product_reviews_tenant_idx ON public.product_reviews (tenant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS product_reviews_product_idx ON public.product_reviews (product_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS product_reviews_email_idx ON public.product_reviews (email, updated_at);

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_reviews FROM anon, authenticated;

-- ── Correo «¿Qué te pareció tu compra?» ────────────────────────────────────
-- Uno por pedido. Se crea cuando el pedido queda pagado, enviado o entregado
-- (con las reseñas y el correo encendidos) y sale en due_at.
CREATE TABLE IF NOT EXISTS public.review_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  email text NOT NULL,
  name text,
  due_at timestamptz NOT NULL,
  sent_at timestamptz,
  opened_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS review_requests_due_idx ON public.review_requests (due_at)
  WHERE sent_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX IF NOT EXISTS review_requests_email_idx ON public.review_requests (email, sent_at);
CREATE INDEX IF NOT EXISTS review_requests_tenant_idx ON public.review_requests (tenant_id, sent_at);

ALTER TABLE public.review_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_requests FROM anon, authenticated;

-- Compradores que ya no quieren correos para calificar en una tienda.
CREATE TABLE IF NOT EXISTS public.review_email_optouts (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, email)
);
ALTER TABLE public.review_email_optouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_email_optouts FROM anon, authenticated;

-- Texto de quien escribe: sin caracteres de control (deja los saltos de línea),
-- sin más de una línea en blanco seguida y con un largo máximo.
CREATE OR REPLACE FUNCTION public.review_clean(p text, p_max integer)
RETURNS text LANGUAGE sql IMMUTABLE
AS $$
  SELECT nullif(btrim(left(btrim(regexp_replace(
           regexp_replace(coalesce(p, ''), E'[\\x01-\\x09\\x0b-\\x1f\\x7f]', '', 'g'),
           E'\\n{3,}', E'\n\n', 'g')), p_max)), '')
$$;

-- ── En la tienda (comprador sin cuenta) ────────────────────────────────────
-- Las reseñas aprobadas de un producto. Con las reseñas apagadas solo dice
-- {enabled: false} y la ficha no muestra nada.
CREATE OR REPLACE FUNCTION public.product_reviews_public(p_tenant_id uuid, p_product_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_on boolean;
  v_count integer;
  v_avg numeric;
  v_items jsonb;
BEGIN
  SELECT coalesce(s.reviews_enabled, false) AND tn.status = 'active' INTO v_on
  FROM public.tenants tn LEFT JOIN public.tenant_settings s ON s.tenant_id = tn.id
  WHERE tn.id = p_tenant_id
  LIMIT 1;
  IF NOT coalesce(v_on, false) THEN
    RETURN jsonb_build_object('enabled', false);
  END IF;
  SELECT count(*)::integer, round(avg(r.rating)::numeric, 1) INTO v_count, v_avg
  FROM public.product_reviews r
  WHERE r.product_id = p_product_id AND r.tenant_id = p_tenant_id AND r.status = 'approved';
  SELECT coalesce(jsonb_agg(x.j ORDER BY x.at DESC), '[]'::jsonb) INTO v_items FROM (
    SELECT r.created_at AS at, jsonb_build_object(
      'id', r.id, 'name', r.name, 'rating', r.rating, 'comment', r.comment,
      'verified', r.verified, 'created_at', r.created_at) AS j
    FROM public.product_reviews r
    WHERE r.product_id = p_product_id AND r.tenant_id = p_tenant_id AND r.status = 'approved'
    ORDER BY r.created_at DESC
    LIMIT 50
  ) x;
  RETURN jsonb_build_object('enabled', true, 'count', v_count, 'avg', v_avg, 'items', v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.product_reviews_public(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.product_reviews_public(uuid, uuid) TO anon, authenticated, service_role;

-- Escribir una reseña. Desde la tienda misma (su dominio o subdominio), con las
-- reseñas encendidas y de un producto suyo a la venta. Con la liga del correo
-- (p_token) el correo es el de la compra y la reseña lleva «Compró este
-- producto»; sin liga, el correo es obligatorio y no se publica.
-- Devuelve: ok · off (apagadas o desde otro sitio) · invalid · limit · exists
-- (ya hay una reseña de esa compra con ese correo: no se cambia sin la liga).
CREATE OR REPLACE FUNCTION public.review_submit(
  p_tenant_id uuid, p_product_id uuid, p_name text, p_email text, p_rating integer,
  p_comment text, p_host text, p_token uuid DEFAULT NULL)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_host text := lower(btrim(coalesce(p_host, '')));
  v_name text := public.review_clean(regexp_replace(coalesce(p_name, ''), '[[:space:]]+', ' ', 'g'), 60);
  v_comment text := public.review_clean(p_comment, 1000);
  v_req record;
  v_verified boolean := false;
  v_order uuid;
  v_old record;
BEGIN
  IF p_tenant_id IS NULL OR p_product_id IS NULL OR p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5
     OR v_name IS NULL THEN
    RETURN 'invalid';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tenants tn JOIN public.tenant_settings s ON s.tenant_id = tn.id
    WHERE tn.id = p_tenant_id AND tn.status = 'active' AND s.reviews_enabled
      AND (lower(tn.primary_host) = v_host
           OR v_host IN (SELECT lower(h) FROM unnest(coalesce(tn.extra_hosts, '{}'::text[])) h))
  ) THEN
    RETURN 'off';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = p_product_id AND p.tenant_id = p_tenant_id AND p.status = 'active') THEN
    RETURN 'invalid';
  END IF;

  IF p_token IS NOT NULL THEN
    SELECT q.id, q.email, q.order_id INTO v_req
    FROM public.review_requests q
    WHERE q.token = p_token AND q.tenant_id = p_tenant_id AND q.cancelled_at IS NULL
      AND q.created_at > now() - interval '120 days';
    IF NOT FOUND OR NOT EXISTS (
      SELECT 1 FROM public.order_items oi WHERE oi.order_id = v_req.order_id AND oi.product_id = p_product_id) THEN
      RETURN 'invalid';
    END IF;
    v_email := v_req.email;
    v_verified := true;
    v_order := v_req.order_id;
  ELSE
    IF length(v_email) > 254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
      RETURN 'invalid';
    END IF;
    -- Contra el spam (la liga del correo no lo necesita: viene de una compra).
    IF (SELECT count(*) FROM public.product_reviews r
        WHERE r.tenant_id = p_tenant_id AND NOT r.verified AND r.updated_at > now() - interval '1 hour') >= 30
       OR (SELECT count(*) FROM public.product_reviews r
           WHERE r.email = v_email AND r.updated_at > now() - interval '1 hour') >= 10 THEN
      RETURN 'limit';
    END IF;
  END IF;

  SELECT r.id, r.verified INTO v_old FROM public.product_reviews r
  WHERE r.product_id = p_product_id AND r.email = v_email;
  IF FOUND AND v_old.verified AND NOT v_verified THEN
    RETURN 'exists';
  END IF;

  INSERT INTO public.product_reviews (tenant_id, product_id, email, name, rating, comment, verified, order_id, host)
  VALUES (p_tenant_id, p_product_id, v_email, v_name, p_rating, v_comment, v_verified, v_order, nullif(v_host, ''))
  ON CONFLICT (product_id, email) DO UPDATE
    SET name = excluded.name, rating = excluded.rating, comment = excluded.comment,
        verified = public.product_reviews.verified OR excluded.verified,
        order_id = coalesce(excluded.order_id, public.product_reviews.order_id),
        host = excluded.host,
        status = 'pending', toogi_at = NULL, moderated_at = NULL, updated_at = now();

  IF v_verified THEN
    UPDATE public.review_requests SET opened_at = coalesce(opened_at, now()) WHERE id = v_req.id;
  END IF;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.review_submit(uuid, uuid, text, text, integer, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_submit(uuid, uuid, text, text, integer, text, text, uuid) TO anon, authenticated, service_role;

-- La liga del correo: los productos de esa compra (los que siguen a la venta),
-- con lo que ya calificó, y el nombre para la reseña («Ana G.»).
CREATE OR REPLACE FUNCTION public.review_request_load(p_tenant_id uuid, p_token uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_req record;
  v_on boolean;
  v_items jsonb;
  v_name text;
  v_full text;
BEGIN
  SELECT q.id, q.email, q.name, q.order_id, tn.name AS store INTO v_req
  FROM public.review_requests q JOIN public.tenants tn ON tn.id = q.tenant_id
  WHERE q.token = p_token AND q.tenant_id = p_tenant_id AND q.cancelled_at IS NULL
    AND q.created_at > now() - interval '120 days' AND tn.status = 'active';
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT coalesce(s.reviews_enabled, false) INTO v_on FROM public.tenant_settings s WHERE s.tenant_id = p_tenant_id LIMIT 1;
  IF NOT coalesce(v_on, false) THEN
    RETURN jsonb_build_object('enabled', false, 'store', v_req.store);
  END IF;
  UPDATE public.review_requests SET opened_at = coalesce(opened_at, now()) WHERE id = v_req.id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'product_id', p.id, 'title', p.title, 'image', img.url,
           'rating', r.rating, 'comment', r.comment) ORDER BY x.first_at, p.title), '[]'::jsonb)
    INTO v_items
  FROM (SELECT oi.product_id, min(oi.created_at) AS first_at FROM public.order_items oi
        WHERE oi.order_id = v_req.order_id GROUP BY oi.product_id) x
  JOIN public.products p ON p.id = x.product_id AND p.tenant_id = p_tenant_id AND p.status = 'active'
  LEFT JOIN LATERAL (SELECT i.url FROM public.product_images i WHERE i.product_id = p.id
                     ORDER BY i.sort NULLS LAST, i.created_at LIMIT 1) img ON true
  LEFT JOIN public.product_reviews r ON r.product_id = p.id AND r.email = v_req.email;

  -- El nombre con el que ya firmó en esta tienda; si no, «Ana G.».
  SELECT r.name INTO v_name FROM public.product_reviews r
  WHERE r.tenant_id = p_tenant_id AND r.email = v_req.email ORDER BY r.updated_at DESC LIMIT 1;
  IF v_name IS NULL THEN
    v_full := regexp_replace(btrim(coalesce(v_req.name, '')), '[[:space:]]+', ' ', 'g');
    v_name := nullif(split_part(v_full, ' ', 1)
      || CASE WHEN split_part(v_full, ' ', 2) <> '' THEN ' ' || upper(left(split_part(v_full, ' ', 2), 1)) || '.' ELSE '' END, '');
  END IF;

  RETURN jsonb_build_object('enabled', true, 'store', v_req.store, 'name', left(v_name, 60), 'items', v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.review_request_load(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_request_load(uuid, uuid) TO anon, authenticated, service_role;

-- Enlace «No quiero más correos para calificar» (página /baja?tipo=resena).
-- Devuelve el nombre de la tienda (o null si el enlace no existe).
CREATE OR REPLACE FUNCTION public.review_unsubscribe(p_token uuid)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid;
  v_email text;
  v_store text;
BEGIN
  SELECT q.tenant_id, q.email, tn.name INTO v_tenant, v_email, v_store
  FROM public.review_requests q JOIN public.tenants tn ON tn.id = q.tenant_id
  WHERE q.token = p_token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.review_email_optouts (tenant_id, email) VALUES (v_tenant, v_email)
  ON CONFLICT DO NOTHING;
  RETURN coalesce(nullif(btrim(v_store), ''), 'la tienda');
END;
$$;
REVOKE ALL ON FUNCTION public.review_unsubscribe(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_unsubscribe(uuid) TO anon, authenticated, service_role;

-- ── Cuando el pedido queda pagado ──────────────────────────────────────────
-- Pagado o enviado: el correo sale a los 5 días. Entregado: al día siguiente
-- (si ya estaba programado, se adelanta). Cancelado: ya no sale.
-- Si algo falla aquí, el pedido se guarda igual.
CREATE OR REPLACE FUNCTION public.trg_review_request_on_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(NEW.customer_email, '')));
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NULL;
  END IF;
  IF NEW.status::text = 'cancelled' THEN
    UPDATE public.review_requests SET cancelled_at = now()
    WHERE order_id = NEW.id AND sent_at IS NULL AND cancelled_at IS NULL;
    RETURN NULL;
  END IF;
  IF NEW.status::text NOT IN ('paid', 'shipped', 'delivered') THEN
    RETURN NULL;
  END IF;
  IF length(v_email) > 254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenant_settings s
                 WHERE s.tenant_id = NEW.tenant_id AND s.reviews_enabled AND s.reviews_request_email) THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.review_requests (tenant_id, order_id, email, name, due_at)
  VALUES (NEW.tenant_id, NEW.id, v_email,
          nullif(left(btrim(regexp_replace(coalesce(NEW.customer_name, ''), '[[:space:]]+', ' ', 'g')), 120), ''),
          now() + CASE WHEN NEW.status::text = 'delivered' THEN interval '1 day' ELSE interval '5 days' END)
  ON CONFLICT (order_id) DO UPDATE
    SET due_at = least(public.review_requests.due_at, excluded.due_at), cancelled_at = NULL
    WHERE public.review_requests.sent_at IS NULL;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'review_request: %', SQLERRM;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS orders_review_request ON public.orders;
CREATE TRIGGER orders_review_request
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.trg_review_request_on_order();

-- ── Correos que tocan (los manda la función review-requests cada hora) ─────
-- Solo de pedidos que siguen pagados, enviados o entregados, de tiendas activas
-- con las reseñas y el correo encendidos, con los productos que todavía no
-- calificó. Nunca a quien se dio de baja (de estos correos o de los de
-- carrito), ni más de uno cada 14 días a la misma persona en la misma tienda,
-- ni más de 2 al día a la misma dirección (de todas las tiendas), ni más de
-- 200 al día por tienda. Si no salió en 7 días (p. ej. la tienda los apagó),
-- ya no sale.
CREATE OR REPLACE FUNCTION public.review_email_batch()
RETURNS TABLE (id uuid, token uuid, email text, name text, items jsonb,
               tenant_id uuid, store_name text, host text, logo_url text, reply_to text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH due AS (
    SELECT q.*,
      (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'product_id', p.id, 'title', p.title,
                'image', (SELECT i.url FROM public.product_images i WHERE i.product_id = p.id
                          ORDER BY i.sort NULLS LAST, i.created_at LIMIT 1)) ORDER BY p.title), '[]'::jsonb)
       FROM public.products p
       WHERE p.tenant_id = q.tenant_id AND p.status = 'active'
         AND p.id IN (SELECT oi.product_id FROM public.order_items oi WHERE oi.order_id = q.order_id)
         AND NOT EXISTS (SELECT 1 FROM public.product_reviews r WHERE r.product_id = p.id AND r.email = q.email)
      ) AS its
    FROM public.review_requests q
    WHERE q.sent_at IS NULL AND q.cancelled_at IS NULL
      AND q.due_at <= now() AND q.due_at > now() - interval '7 days'
  )
  SELECT d.id, d.token, d.email, d.name, d.its, tn.id, tn.name, tn.primary_host, s.logo_url, u.email::text
  FROM due d
  JOIN public.tenants tn ON tn.id = d.tenant_id
  JOIN public.tenant_settings s ON s.tenant_id = tn.id
  JOIN auth.users u ON u.id = tn.owner_user_id
  JOIN public.orders o ON o.id = d.order_id
  WHERE tn.status = 'active'
    AND s.reviews_enabled AND s.reviews_request_email
    AND o.status::text IN ('paid', 'shipped', 'delivered')
    AND jsonb_array_length(d.its) > 0
    AND position('.' IN coalesce(tn.primary_host, '')) > 0
    AND NOT EXISTS (SELECT 1 FROM public.review_email_optouts x WHERE x.tenant_id = d.tenant_id AND x.email = d.email)
    AND NOT EXISTS (SELECT 1 FROM public.checkout_email_optouts x WHERE x.tenant_id = d.tenant_id AND x.email = d.email)
    AND NOT EXISTS (SELECT 1 FROM public.review_requests x
                    WHERE x.tenant_id = d.tenant_id AND x.email = d.email AND x.sent_at > now() - interval '14 days')
    AND (SELECT count(*) FROM public.review_requests x
         WHERE x.email = d.email AND x.sent_at > now() - interval '24 hours') < 2
    AND (SELECT count(*) FROM public.review_requests x
         WHERE x.tenant_id = d.tenant_id AND x.sent_at > now() - interval '24 hours') < 200
  ORDER BY d.due_at
  LIMIT 100
$$;
REVOKE ALL ON FUNCTION public.review_email_batch() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_email_batch() TO service_role;

-- ── Panel (Mis Productos → Reseñas) ────────────────────────────────────────
-- Lo ven el dueño, soporte y el equipo con Catálogo (o Administrador).
CREATE OR REPLACE FUNCTION public.reviews_overview(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
  is_boss boolean;
  v_on boolean;
  v_mail boolean;
  v_stats jsonb;
  v_items jsonb;
  v_sent integer;
BEGIN
  SELECT tn.owner_user_id INTO v_owner FROM public.tenants tn WHERE tn.id = _tenant_id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN NULL;
  END IF;
  is_boss := v_owner = uid OR public.has_role(uid, 'superadmin'::public.app_role);
  IF NOT is_boss AND NOT public.staff_can(_tenant_id, 'catalogo') THEN
    RETURN NULL;
  END IF;
  SELECT s.reviews_enabled, s.reviews_request_email INTO v_on, v_mail
  FROM public.tenant_settings s WHERE s.tenant_id = _tenant_id LIMIT 1;

  SELECT jsonb_build_object(
           'pending', count(*) FILTER (WHERE r.status = 'pending'),
           'approved', count(*) FILTER (WHERE r.status = 'approved'),
           'hidden', count(*) FILTER (WHERE r.status = 'hidden'),
           'avg', round(avg(r.rating) FILTER (WHERE r.status = 'approved')::numeric, 1))
    INTO v_stats
  FROM public.product_reviews r WHERE r.tenant_id = _tenant_id;

  SELECT coalesce(jsonb_agg(x.j ORDER BY x.pend DESC, x.at DESC), '[]'::jsonb) INTO v_items FROM (
    SELECT r.status = 'pending' AS pend, r.updated_at AS at, jsonb_build_object(
      'id', r.id, 'product_id', r.product_id, 'product', p.title,
      'image', (SELECT i.url FROM public.product_images i WHERE i.product_id = p.id
                ORDER BY i.sort NULLS LAST, i.created_at LIMIT 1),
      'name', r.name, 'email', r.email, 'rating', r.rating, 'comment', r.comment,
      'verified', r.verified, 'status', r.status, 'created_at', r.created_at, 'updated_at', r.updated_at) AS j
    FROM public.product_reviews r JOIN public.products p ON p.id = r.product_id
    WHERE r.tenant_id = _tenant_id
    ORDER BY r.status = 'pending' DESC, r.updated_at DESC
    LIMIT 200
  ) x;

  SELECT count(*)::integer INTO v_sent FROM public.review_requests q
  WHERE q.tenant_id = _tenant_id AND q.sent_at > now() - interval '30 days';

  RETURN jsonb_build_object(
    'enabled', coalesce(v_on, false),
    'email', coalesce(v_mail, true),
    'can_edit', is_boss OR public.staff_can(_tenant_id, 'admin'),
    'stats', v_stats,
    'sent_30d', v_sent,
    'items', v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.reviews_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reviews_overview(uuid) TO authenticated, service_role;

-- ¿Quien llama puede cambiar los ajustes de la tienda? (dueño, soporte,
-- Administrador del equipo, o la base misma).
CREATE OR REPLACE FUNCTION public.activation_can_settings(p_tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT coalesce(auth.role(), '') = 'service_role'
      OR nullif(current_setting('request.jwt.claims', true), '') IS NULL
      OR (auth.uid() IS NOT NULL AND (
           EXISTS (SELECT 1 FROM public.tenants tn WHERE tn.id = p_tenant_id AND tn.owner_user_id = auth.uid())
           OR public.has_role(auth.uid(), 'tenant_admin'::public.app_role, p_tenant_id)
           OR public.has_role(auth.uid(), 'superadmin'::public.app_role)
           OR public.staff_can(p_tenant_id, 'admin')));
$$;
REVOKE ALL ON FUNCTION public.activation_can_settings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activation_can_settings(uuid) TO authenticated, service_role;

-- Encender o apagar las reseñas y el correo a quien compró. Cuenta como la
-- respuesta a Toogi: ya no se le pregunta.
CREATE OR REPLACE FUNCTION public.reviews_settings_save(_tenant_id uuid, _enabled boolean, _email boolean)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.tenants tn WHERE tn.id = _tenant_id)
     OR NOT public.activation_can_settings(_tenant_id) THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar esto';
  END IF;
  UPDATE public.tenant_settings
  SET reviews_enabled = coalesce(_enabled, reviews_enabled),
      reviews_request_email = coalesce(_email, reviews_request_email)
  WHERE tenant_id = _tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No encontré los ajustes de la tienda';
  END IF;
  IF _enabled IS NOT NULL THEN
    INSERT INTO public.tenant_activation (tenant_id, reviews_pref)
    VALUES (_tenant_id, CASE WHEN _enabled THEN 'si' ELSE 'no' END)
    ON CONFLICT (tenant_id) DO UPDATE SET reviews_pref = excluded.reviews_pref, updated_at = now();
  END IF;
  RETURN public.reviews_overview(_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.reviews_settings_save(uuid, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reviews_settings_save(uuid, boolean, boolean) TO authenticated, service_role;

-- Aprobar (sale en la tienda), ocultar o borrar una reseña (queda en el
-- historial del equipo).
CREATE OR REPLACE FUNCTION public.review_moderate(_id uuid, _action text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v record;
  n integer := 0;
BEGIN
  IF _action NOT IN ('approve', 'hide', 'delete') THEN
    RAISE EXCEPTION 'Acción no válida';
  END IF;
  SELECT r.tenant_id, r.name, p.title, tn.owner_user_id INTO v
  FROM public.product_reviews r
  JOIN public.products p ON p.id = r.product_id
  JOIN public.tenants tn ON tn.id = r.tenant_id
  WHERE r.id = _id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN false;
  END IF;
  IF v.owner_user_id IS DISTINCT FROM uid AND NOT public.has_role(uid, 'superadmin'::public.app_role)
     AND NOT public.staff_can(v.tenant_id, 'catalogo') THEN
    RETURN false;
  END IF;
  IF _action = 'delete' THEN
    DELETE FROM public.product_reviews WHERE id = _id;
  ELSE
    UPDATE public.product_reviews
    SET status = CASE WHEN _action = 'approve' THEN 'approved' ELSE 'hidden' END,
        moderated_at = now(), toogi_at = coalesce(toogi_at, now())
    WHERE id = _id AND status <> CASE WHEN _action = 'approve' THEN 'approved' ELSE 'hidden' END;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN
    PERFORM public.log_staff_activity(v.tenant_id, 'review.' || _action, _id::text,
      format('%s la reseña de %s en «%s»',
             CASE _action WHEN 'approve' THEN 'Aprobó' WHEN 'hide' THEN 'Ocultó' ELSE 'Borró' END,
             v.name, v.title), NULL, NULL, 0);
  END IF;
  RETURN n > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.review_moderate(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_moderate(uuid, text) TO authenticated, service_role;

-- Lo que Toogi dice en el chat, una sola vez por reseña: las nuevas por aprobar.
CREATE OR REPLACE FUNCTION public.reviews_toogi(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
  v_on boolean;
  v_count integer;
  v_products jsonb;
  v_pending integer;
BEGIN
  SELECT tn.owner_user_id INTO v_owner FROM public.tenants tn WHERE tn.id = _tenant_id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF v_owner IS DISTINCT FROM uid AND NOT public.has_role(uid, 'superadmin'::public.app_role)
     AND NOT public.staff_can(_tenant_id, 'catalogo') THEN
    RETURN NULL;
  END IF;
  SELECT s.reviews_enabled INTO v_on FROM public.tenant_settings s WHERE s.tenant_id = _tenant_id LIMIT 1;
  IF NOT coalesce(v_on, false) THEN
    RETURN NULL;
  END IF;
  WITH n AS (
    UPDATE public.product_reviews r SET toogi_at = now()
    WHERE r.tenant_id = _tenant_id AND r.status = 'pending' AND r.toogi_at IS NULL
    RETURNING r.product_id, r.updated_at
  ), t AS (
    SELECT p.title, max(n.updated_at) AS at FROM n JOIN public.products p ON p.id = n.product_id GROUP BY p.title
  )
  SELECT (SELECT count(*)::integer FROM n),
         (SELECT coalesce(jsonb_agg(t.title ORDER BY t.at DESC), '[]'::jsonb) FROM t)
    INTO v_count, v_products;
  IF coalesce(v_count, 0) = 0 THEN
    RETURN NULL;
  END IF;
  SELECT count(*)::integer INTO v_pending FROM public.product_reviews r
  WHERE r.tenant_id = _tenant_id AND r.status = 'pending';
  RETURN jsonb_build_object('count', v_count, 'products', v_products, 'pending', v_pending);
END;
$$;
REVOKE ALL ON FUNCTION public.reviews_toogi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reviews_toogi(uuid) TO authenticated, service_role;

-- ── Toogi pregunta una vez (onboarding del panel) ─────────────────────────
-- Paso «reviews», justo después del primer producto real. Ya hecho si contestó
-- o si las reseñas ya están encendidas. Solo se le pregunta a quien puede
-- cambiar los ajustes. A las tiendas que ya vendieron también se les pregunta
-- una vez, después de celebrar la primera venta.
CREATE OR REPLACE FUNCTION public.get_activation_state(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_can_settings boolean := false;
begin
  if not public.activation_allowed(p_tenant_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select id, name, primary_host, created_at, owner_user_id
    into v_tenant from tenants where id = p_tenant_id;
  if not found then
    return null;
  end if;

  select whatsapp_number, mercadopago_public_key, paypal_client_id, shipping_enabled, reviews_enabled
    into v_settings from tenant_settings where tenant_id = p_tenant_id limit 1;

  select * into v_act from tenant_activation where tenant_id = p_tenant_id;

  v_can_settings := public.activation_can_settings(p_tenant_id);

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
    -- Reseñas: ya contestó (a Toogi o en el panel) o ya están encendidas.
    'reviews', v_act.reviews_pref is not null or coalesce(v_settings.reviews_enabled, false),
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
  -- celebra una vez y, si falta, se pregunta lo de las reseñas; nada más.
  -- Antes, en orden: «current» es el primero sin hacer; «next», el primero sin
  -- hacer que no descartó.
  if v_orders > 0 then
    if v_act.first_sale_seen_at is null then
      v_next := 'first_sale';
      v_current := 'first_sale';
    elsif not (v_done->>'reviews')::boolean and v_can_settings and (v_done->>'product')::boolean then
      v_current := 'reviews';
      if not (coalesce(v_act.dismissed, '{}'::jsonb) ? 'reviews') then
        v_next := 'reviews';
      end if;
    end if;
  else
    if v_act.sales_pref = 'mercadopago' then
      v_order := array['product', 'reviews', 'sales', 'delivery', 'share', 'whatsapp'];
    else
      v_order := array['product', 'reviews', 'sales', 'whatsapp', 'delivery', 'share'];
    end if;
    foreach v_step in array v_order loop
      continue when (v_done->>v_step)::boolean;
      -- Reseñas: después del primer producto real y solo a quien puede encenderlas.
      continue when v_step = 'reviews'
        and not (v_can_settings and (v_done->>'product')::boolean);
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
    'prefs', jsonb_build_object('sales', v_act.sales_pref, 'delivery', v_act.delivery_pref, 'reviews', v_act.reviews_pref),
    'product', jsonb_build_object(
      'real', v_real, 'needs_photo', v_real_demo_photo, 'examples', v_examples,
      'variant', case when v_real > 0 then 'photo' else 'new' end),
    'sales', jsonb_build_object('whatsapp', v_has_whatsapp, 'mercadopago', v_has_mp, 'paypal', v_has_paypal),
    'whatsapp', jsonb_build_object('verified', v_bot_verified, 'pending', v_bot_pending,
                                   'first_message', v_first_inbound is not null),
    'reviews', jsonb_build_object('enabled', coalesce(v_settings.reviews_enabled, false)),
    'orders', jsonb_build_object('real', v_orders, 'first_id', v_first_order_id)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.record_activation(p_tenant_id uuid, p_action text, p_value text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    if p_value not in ('product', 'reviews', 'sales', 'whatsapp', 'delivery', 'share', 'first_sale') then
      raise exception 'invalid step';
    end if;
    -- Se anota la primera vez; las siguientes no cambian nada.
    update tenant_activation
       set shown = coalesce(shown, '{}'::jsonb) || jsonb_build_object(p_value, now()),
           updated_at = now()
     where tenant_id = p_tenant_id and not (coalesce(shown, '{}'::jsonb) ? p_value);
  elsif p_action = 'dismiss' then
    if p_value not in ('product', 'reviews', 'sales', 'whatsapp', 'delivery', 'share') then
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
  elsif p_action = 'reviews' then
    -- «Sí, actívalas» (o «no»): enciende o apaga las reseñas de la tienda.
    if p_value not in ('si', 'no') then
      raise exception 'invalid reviews';
    end if;
    if not public.activation_can_settings(p_tenant_id) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
    update tenant_activation set reviews_pref = p_value, updated_at = now()
     where tenant_id = p_tenant_id;
    update tenant_settings set reviews_enabled = (p_value = 'si')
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
$function$;

-- ── Tareas ─────────────────────────────────────────────────────────────────
-- Correos cada hora: misma llamada (y cabecera secreta) que la tarea de
-- recordatorios, a otra función.
DO $$
DECLARE
  cmd text;
BEGIN
  SELECT replace(command, '/functions/v1/store-followups', '/functions/v1/review-requests') INTO cmd
  FROM cron.job WHERE jobname = 'store-followups-daily';
  IF cmd IS NULL OR position('/functions/v1/review-requests' IN cmd) = 0 THEN
    RAISE NOTICE 'No encontré la tarea store-followups-daily: la de reseñas se crea a mano';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'review-requests-hourly') THEN
    PERFORM cron.unschedule('review-requests-hourly');
  END IF;
  PERFORM cron.schedule('review-requests-hourly', '20 * * * *', cmd);
END;
$$;

-- Los correos programados se borran a los 180 días (las reseñas y las bajas se quedan).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'review-requests-cleanup') THEN
    PERFORM cron.unschedule('review-requests-cleanup');
  END IF;
  PERFORM cron.schedule('review-requests-cleanup', '50 9 * * *',
    $c$DELETE FROM public.review_requests WHERE created_at < now() - interval '180 days'$c$);
END;
$$;

-- ── Historial de empleados ─────────────────────────────────────────────────
-- Encender o apagar las reseñas es «Cambió las reseñas».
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
    WHEN 'settings.reviews' THEN RETURN 'Cambió las reseñas';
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
        WHEN k LIKE 'reviews%' THEN 'settings.reviews'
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
