-- Opiniones de la tienda (todos los planes), junto con las reseñas de productos.
--
-- El correo «¿Qué te pareció tu compra?» pregunta primero «¿Cómo te atendió la
-- tienda?» (estrellas, «Llegó a tiempo», «Buena atención», «Bien empacado» y un
-- comentario opcional). Solo califica la tienda quien compró: se escribe con la
-- liga de ese correo, nunca desde la tienda sin ella.
--   · el vendedor aprueba cada opinión, igual que las reseñas de producto;
--   · con 3 o más aprobadas, la portada muestra una sección antes del pie de
--     página: el promedio, lo que más destacan y las 3 más recientes con 4 o 5
--     estrellas y comentario. «Ver las N opiniones» abre todas las aprobadas.
--   · la sección tiene su propio interruptor (Mis Productos → Reseñas), que
--     viene encendido: sale en cuanto las reseñas están encendidas y hay 3.
-- Con las reseñas apagadas no se ve nada ni se pregunta nada.

-- ── Ajuste del vendedor ────────────────────────────────────────────────────
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS reviews_home boolean NOT NULL DEFAULT true;

-- ── Opiniones ──────────────────────────────────────────────────────────────
-- Una por pedido (la liga de su correo). Si la vuelve a mandar, se cambia la
-- suya y regresa a «por aprobar». product_id es el primer producto del pedido,
-- para mostrar «Compró …».
CREATE TABLE IF NOT EXISTS public.store_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  request_id uuid UNIQUE REFERENCES public.review_requests(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  email text NOT NULL,
  name text NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  tags text[] NOT NULL DEFAULT '{}'::text[]
    CHECK (tags <@ ARRAY['a_tiempo', 'atencion', 'empaque']::text[]),
  comment text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'hidden')),
  host text,
  toogi_at timestamptz,
  moderated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS store_reviews_tenant_idx ON public.store_reviews (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS store_reviews_email_idx ON public.store_reviews (tenant_id, email, updated_at DESC);

ALTER TABLE public.store_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_reviews FROM anon, authenticated;

-- ── En la tienda (comprador sin cuenta) ────────────────────────────────────
-- La sección de la portada. {enabled: false} si las reseñas o la sección están
-- apagadas, la tienda no está activa o hay menos de 3 opiniones aprobadas.
CREATE OR REPLACE FUNCTION public.store_reviews_public(p_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_on boolean;
  v_count integer;
  v_avg numeric;
  v_tags jsonb;
  v_top jsonb;
BEGIN
  SELECT coalesce(s.reviews_enabled, false) AND coalesce(s.reviews_home, false) AND tn.status = 'active' INTO v_on
  FROM public.tenants tn LEFT JOIN public.tenant_settings s ON s.tenant_id = tn.id
  WHERE tn.id = p_tenant_id
  LIMIT 1;
  IF NOT coalesce(v_on, false) THEN
    RETURN jsonb_build_object('enabled', false);
  END IF;
  SELECT count(*)::integer, round(avg(r.rating)::numeric, 1) INTO v_count, v_avg
  FROM public.store_reviews r WHERE r.tenant_id = p_tenant_id AND r.status = 'approved';
  IF v_count < 3 THEN
    RETURN jsonb_build_object('enabled', false);
  END IF;
  SELECT coalesce(jsonb_object_agg(x.t, x.n), '{}'::jsonb) INTO v_tags FROM (
    SELECT t, count(*)::integer AS n
    FROM public.store_reviews r, unnest(r.tags) t
    WHERE r.tenant_id = p_tenant_id AND r.status = 'approved'
    GROUP BY t
  ) x;
  SELECT coalesce(jsonb_agg(x.j ORDER BY x.at DESC), '[]'::jsonb) INTO v_top FROM (
    SELECT r.created_at AS at, jsonb_build_object(
      'id', r.id, 'name', r.name, 'rating', r.rating, 'comment', r.comment, 'product', p.title,
      'image', (SELECT i.url FROM public.product_images i WHERE i.product_id = p.id
                ORDER BY i.sort NULLS LAST, i.created_at LIMIT 1),
      'created_at', r.created_at) AS j
    FROM public.store_reviews r LEFT JOIN public.products p ON p.id = r.product_id
    WHERE r.tenant_id = p_tenant_id AND r.status = 'approved' AND r.rating >= 4 AND r.comment IS NOT NULL
    ORDER BY r.created_at DESC
    LIMIT 3
  ) x;
  RETURN jsonb_build_object('enabled', true, 'count', v_count, 'avg', v_avg, 'tags', v_tags, 'top', v_top);
END;
$$;
REVOKE ALL ON FUNCTION public.store_reviews_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_reviews_public(uuid) TO anon, authenticated, service_role;

-- «Ver las N opiniones»: todas las aprobadas (las 100 más recientes), también
-- las de pocas estrellas.
CREATE OR REPLACE FUNCTION public.store_reviews_list(p_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_on boolean;
  v_items jsonb;
BEGIN
  SELECT coalesce(s.reviews_enabled, false) AND coalesce(s.reviews_home, false) AND tn.status = 'active' INTO v_on
  FROM public.tenants tn LEFT JOIN public.tenant_settings s ON s.tenant_id = tn.id
  WHERE tn.id = p_tenant_id
  LIMIT 1;
  IF NOT coalesce(v_on, false) THEN
    RETURN '[]'::jsonb;
  END IF;
  SELECT coalesce(jsonb_agg(x.j ORDER BY x.at DESC), '[]'::jsonb) INTO v_items FROM (
    SELECT r.created_at AS at, jsonb_build_object(
      'id', r.id, 'name', r.name, 'rating', r.rating, 'comment', r.comment, 'tags', to_jsonb(r.tags),
      'product', p.title,
      'image', (SELECT i.url FROM public.product_images i WHERE i.product_id = p.id
                ORDER BY i.sort NULLS LAST, i.created_at LIMIT 1),
      'created_at', r.created_at) AS j
    FROM public.store_reviews r LEFT JOIN public.products p ON p.id = r.product_id
    WHERE r.tenant_id = p_tenant_id AND r.status = 'approved'
    ORDER BY r.created_at DESC
    LIMIT 100
  ) x;
  RETURN v_items;
END;
$$;
REVOKE ALL ON FUNCTION public.store_reviews_list(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_reviews_list(uuid) TO anon, authenticated, service_role;

-- Calificar la tienda con la liga del correo. Desde la tienda misma, con las
-- reseñas encendidas. Devuelve: ok · off · invalid.
CREATE OR REPLACE FUNCTION public.store_review_submit(
  p_tenant_id uuid, p_token uuid, p_name text, p_rating integer, p_tags text[], p_comment text, p_host text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_host text := lower(btrim(coalesce(p_host, '')));
  v_name text := public.review_clean(regexp_replace(coalesce(p_name, ''), '[[:space:]]+', ' ', 'g'), 60);
  v_comment text := public.review_clean(p_comment, 1000);
  v_tags text[];
  v_req record;
  v_product uuid;
BEGIN
  IF p_tenant_id IS NULL OR p_token IS NULL OR p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5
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
  SELECT q.id, q.email, q.order_id INTO v_req
  FROM public.review_requests q
  WHERE q.token = p_token AND q.tenant_id = p_tenant_id AND q.cancelled_at IS NULL
    AND q.created_at > now() - interval '120 days';
  IF NOT FOUND THEN
    RETURN 'invalid';
  END IF;
  SELECT coalesce(array_agg(DISTINCT t ORDER BY t), '{}'::text[]) INTO v_tags
  FROM unnest(coalesce(p_tags, '{}'::text[])) t
  WHERE t IN ('a_tiempo', 'atencion', 'empaque');
  SELECT oi.product_id INTO v_product
  FROM public.order_items oi JOIN public.products p ON p.id = oi.product_id AND p.tenant_id = p_tenant_id
  WHERE oi.order_id = v_req.order_id
  ORDER BY oi.created_at, p.title
  LIMIT 1;

  INSERT INTO public.store_reviews (tenant_id, request_id, order_id, product_id, email, name, rating, tags, comment, host)
  VALUES (p_tenant_id, v_req.id, v_req.order_id, v_product, v_req.email, v_name, p_rating, v_tags, v_comment, nullif(v_host, ''))
  ON CONFLICT (request_id) DO UPDATE
    SET name = excluded.name, rating = excluded.rating, tags = excluded.tags, comment = excluded.comment,
        product_id = coalesce(excluded.product_id, public.store_reviews.product_id),
        host = excluded.host,
        status = 'pending', toogi_at = NULL, moderated_at = NULL, updated_at = now();

  UPDATE public.review_requests SET opened_at = coalesce(opened_at, now()) WHERE id = v_req.id;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.store_review_submit(uuid, uuid, text, integer, text[], text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_review_submit(uuid, uuid, text, integer, text[], text, text) TO anon, authenticated, service_role;

-- La liga del correo: ahora también trae lo que ya contestó sobre la tienda
-- («shop») y toma el nombre con el que firmó cualquiera de las dos.
CREATE OR REPLACE FUNCTION public.review_request_load(p_tenant_id uuid, p_token uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_req record;
  v_on boolean;
  v_items jsonb;
  v_shop jsonb;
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

  SELECT jsonb_build_object('rating', sr.rating, 'tags', to_jsonb(sr.tags), 'comment', sr.comment) INTO v_shop
  FROM public.store_reviews sr WHERE sr.request_id = v_req.id;

  -- El nombre con el que ya firmó en esta tienda; si no, «Ana G.».
  SELECT x.name INTO v_name FROM (
    SELECT r.name, r.updated_at FROM public.product_reviews r WHERE r.tenant_id = p_tenant_id AND r.email = v_req.email
    UNION ALL
    SELECT sr.name, sr.updated_at FROM public.store_reviews sr WHERE sr.tenant_id = p_tenant_id AND sr.email = v_req.email
  ) x ORDER BY x.updated_at DESC LIMIT 1;
  IF v_name IS NULL THEN
    v_full := regexp_replace(btrim(coalesce(v_req.name, '')), '[[:space:]]+', ' ', 'g');
    v_name := nullif(split_part(v_full, ' ', 1)
      || CASE WHEN split_part(v_full, ' ', 2) <> '' THEN ' ' || upper(left(split_part(v_full, ' ', 2), 1)) || '.' ELSE '' END, '');
  END IF;

  RETURN jsonb_build_object('enabled', true, 'store', v_req.store, 'name', left(v_name, 60), 'items', v_items, 'shop', v_shop);
END;
$$;
REVOKE ALL ON FUNCTION public.review_request_load(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_request_load(uuid, uuid) TO anon, authenticated, service_role;

-- ── Correos que tocan ──────────────────────────────────────────────────────
-- Igual que antes, pero el correo sale aunque ya haya calificado todos los
-- productos (o ya no estén a la venta) si todavía no calificó la tienda: el
-- correo pregunta primero por la tienda.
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
    AND (jsonb_array_length(d.its) > 0
         OR NOT EXISTS (SELECT 1 FROM public.store_reviews sr WHERE sr.request_id = d.id))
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
-- Lo mismo de antes, más el interruptor de la portada («home») y las
-- opiniones de la tienda (store_stats, store_items).
CREATE OR REPLACE FUNCTION public.reviews_overview(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
  is_boss boolean;
  v_on boolean;
  v_mail boolean;
  v_home boolean;
  v_stats jsonb;
  v_items jsonb;
  v_sstats jsonb;
  v_sitems jsonb;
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
  SELECT s.reviews_enabled, s.reviews_request_email, s.reviews_home INTO v_on, v_mail, v_home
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

  SELECT jsonb_build_object(
           'pending', count(*) FILTER (WHERE r.status = 'pending'),
           'approved', count(*) FILTER (WHERE r.status = 'approved'),
           'hidden', count(*) FILTER (WHERE r.status = 'hidden'),
           'avg', round(avg(r.rating) FILTER (WHERE r.status = 'approved')::numeric, 1))
    INTO v_sstats
  FROM public.store_reviews r WHERE r.tenant_id = _tenant_id;

  SELECT coalesce(jsonb_agg(x.j ORDER BY x.pend DESC, x.at DESC), '[]'::jsonb) INTO v_sitems FROM (
    SELECT r.status = 'pending' AS pend, r.updated_at AS at, jsonb_build_object(
      'id', r.id, 'product', p.title,
      'image', (SELECT i.url FROM public.product_images i WHERE i.product_id = p.id
                ORDER BY i.sort NULLS LAST, i.created_at LIMIT 1),
      'name', r.name, 'email', r.email, 'rating', r.rating, 'comment', r.comment, 'tags', to_jsonb(r.tags),
      'status', r.status, 'created_at', r.created_at, 'updated_at', r.updated_at) AS j
    FROM public.store_reviews r LEFT JOIN public.products p ON p.id = r.product_id
    WHERE r.tenant_id = _tenant_id
    ORDER BY r.status = 'pending' DESC, r.updated_at DESC
    LIMIT 200
  ) x;

  SELECT count(*)::integer INTO v_sent FROM public.review_requests q
  WHERE q.tenant_id = _tenant_id AND q.sent_at > now() - interval '30 days';

  RETURN jsonb_build_object(
    'enabled', coalesce(v_on, false),
    'email', coalesce(v_mail, true),
    'home', coalesce(v_home, true),
    'can_edit', is_boss OR public.staff_can(_tenant_id, 'admin'),
    'stats', v_stats,
    'sent_30d', v_sent,
    'items', v_items,
    'store_stats', v_sstats,
    'store_items', v_sitems);
END;
$$;
REVOKE ALL ON FUNCTION public.reviews_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reviews_overview(uuid) TO authenticated, service_role;

-- Encender o apagar las reseñas, el correo a quien compró y la sección de la
-- portada (null = no cambiar). Se cambia la firma: la vieja (3 datos) se quita
-- y la nueva acepta la misma llamada de 3 datos.
DROP FUNCTION IF EXISTS public.reviews_settings_save(uuid, boolean, boolean);
CREATE OR REPLACE FUNCTION public.reviews_settings_save(_tenant_id uuid, _enabled boolean, _email boolean, _home boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.tenants tn WHERE tn.id = _tenant_id)
     OR NOT public.activation_can_settings(_tenant_id) THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar esto';
  END IF;
  UPDATE public.tenant_settings
  SET reviews_enabled = coalesce(_enabled, reviews_enabled),
      reviews_request_email = coalesce(_email, reviews_request_email),
      reviews_home = coalesce(_home, reviews_home)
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
REVOKE ALL ON FUNCTION public.reviews_settings_save(uuid, boolean, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reviews_settings_save(uuid, boolean, boolean, boolean) TO authenticated, service_role;

-- Aprobar (sale en la portada), ocultar o borrar una opinión de la tienda
-- (queda en el historial del equipo).
CREATE OR REPLACE FUNCTION public.store_review_moderate(_id uuid, _action text)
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
  SELECT r.tenant_id, r.name, tn.owner_user_id INTO v
  FROM public.store_reviews r JOIN public.tenants tn ON tn.id = r.tenant_id
  WHERE r.id = _id;
  IF uid IS NULL OR NOT FOUND THEN
    RETURN false;
  END IF;
  IF v.owner_user_id IS DISTINCT FROM uid AND NOT public.has_role(uid, 'superadmin'::public.app_role)
     AND NOT public.staff_can(v.tenant_id, 'catalogo') THEN
    RETURN false;
  END IF;
  IF _action = 'delete' THEN
    DELETE FROM public.store_reviews WHERE id = _id;
  ELSE
    UPDATE public.store_reviews
    SET status = CASE WHEN _action = 'approve' THEN 'approved' ELSE 'hidden' END,
        moderated_at = now(), toogi_at = coalesce(toogi_at, now())
    WHERE id = _id AND status <> CASE WHEN _action = 'approve' THEN 'approved' ELSE 'hidden' END;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN
    PERFORM public.log_staff_activity(v.tenant_id, 'store_review.' || _action, _id::text,
      format('%s la opinión de %s sobre la tienda',
             CASE _action WHEN 'approve' THEN 'Aprobó' WHEN 'hide' THEN 'Ocultó' ELSE 'Borró' END,
             v.name), NULL, NULL, 0);
  END IF;
  RETURN n > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.store_review_moderate(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.store_review_moderate(uuid, text) TO authenticated, service_role;

-- Lo que Toogi dice en el chat, una sola vez por reseña u opinión: las nuevas
-- por aprobar. «count» cuenta las dos; «store», solo las de la tienda.
CREATE OR REPLACE FUNCTION public.reviews_toogi(_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  v_owner uuid;
  v_on boolean;
  v_count integer;
  v_products jsonb;
  v_store integer;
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
  WITH n AS (
    UPDATE public.store_reviews r SET toogi_at = now()
    WHERE r.tenant_id = _tenant_id AND r.status = 'pending' AND r.toogi_at IS NULL
    RETURNING r.id
  )
  SELECT count(*)::integer INTO v_store FROM n;
  IF coalesce(v_count, 0) + coalesce(v_store, 0) = 0 THEN
    RETURN NULL;
  END IF;
  SELECT (SELECT count(*) FROM public.product_reviews r WHERE r.tenant_id = _tenant_id AND r.status = 'pending')
       + (SELECT count(*) FROM public.store_reviews r WHERE r.tenant_id = _tenant_id AND r.status = 'pending')
    INTO v_pending;
  RETURN jsonb_build_object('count', v_count + v_store, 'products', v_products, 'store', v_store, 'pending', v_pending);
END;
$$;
REVOKE ALL ON FUNCTION public.reviews_toogi(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reviews_toogi(uuid) TO authenticated, service_role;
