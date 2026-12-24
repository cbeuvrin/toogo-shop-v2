-- Empleados de una tienda (solo planes pagados).
--
-- El dueño invita a alguien por correo y le da un rol:
--   admin    → casi todo el panel, menos plan, cobros, dominios, WhatsApp Bot y usuarios
--   ventas   → pedidos
--   catalogo → productos, categorías, variantes, existencias e importar
-- Los empleados NO van en user_roles (ahí 'tenant_admin' significa "dueño" en
-- muchas funciones, y la tabla solo deja un mismo rol por persona). Van aquí.
--
-- Nadie lee ni escribe esta tabla desde el navegador: la maneja la función
-- store-staff con la llave de servicio. El panel pregunta por my_staff_stores().
-- El acceso de un empleado se corta solo si la tienda deja de tener plan pagado.

CREATE TABLE IF NOT EXISTS public.tenant_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(btrim(email)) AND email <> ''),
  role text NOT NULL CHECK (role IN ('admin', 'ventas', 'catalogo')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active')),
  invite_token_hash text UNIQUE,
  invite_expires_at timestamptz,
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  invited_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_members_tenant_email_key UNIQUE (tenant_id, email),
  CONSTRAINT tenant_members_active_has_user CHECK (status <> 'active' OR user_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS tenant_members_tenant_user_key
  ON public.tenant_members (tenant_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS tenant_members_user_idx
  ON public.tenant_members (user_id) WHERE user_id IS NOT NULL;

ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenant_members FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tenant_members TO service_role;

DROP TRIGGER IF EXISTS tenant_members_updated_at ON public.tenant_members;
CREATE TRIGGER tenant_members_updated_at BEFORE UPDATE ON public.tenant_members
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ¿La tienda tiene plan pagado y está activa? (igual que el panel: plan basic o
-- premium, o una suscripción activa)
CREATE OR REPLACE FUNCTION public.tenant_is_paid(_tenant_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tenants t
    WHERE t.id = _tenant_id
      AND t.status = 'active'
      AND (t.plan IN ('basic', 'premium')
           OR EXISTS (SELECT 1 FROM public.subscriptions s
                      WHERE s.tenant_id = t.id AND s.status = 'active'))
  )
$$;
REVOKE ALL ON FUNCTION public.tenant_is_paid(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tenant_is_paid(uuid) TO service_role;

-- Para las políticas: ¿la persona con sesión es empleado activo de esta tienda
-- con permiso para esta área? Áreas: 'catalogo', 'ventas', 'admin', y
-- 'miembro' (cualquier empleado activo). 'admin' pasa todas las áreas.
CREATE OR REPLACE FUNCTION public.staff_can(_tenant_id uuid, _area text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.tenant_members m
      WHERE m.tenant_id = _tenant_id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
        AND (_area = 'miembro' OR m.role = 'admin' OR m.role = _area)
    )
    AND public.tenant_is_paid(_tenant_id)
$$;
REVOKE ALL ON FUNCTION public.staff_can(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_can(uuid, text) TO authenticated, service_role;

-- Para las funciones del servidor: el rol de empleado de una persona en una
-- tienda ('admin' | 'ventas' | 'catalogo'), o null si no tiene acceso hoy.
CREATE OR REPLACE FUNCTION public.staff_member_role(_user_id uuid, _tenant_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT m.role FROM public.tenant_members m
  WHERE m.tenant_id = _tenant_id AND m.user_id = _user_id AND m.status = 'active'
    AND public.tenant_is_paid(_tenant_id)
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.staff_member_role(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_member_role(uuid, uuid) TO service_role;

-- Para el panel: las tiendas donde la persona con sesión es empleado.
-- activa = false cuando la tienda ya no tiene plan pagado (no puede entrar).
CREATE OR REPLACE FUNCTION public.my_staff_stores()
RETURNS TABLE (tenant_id uuid, name text, plan text, primary_host text, role text, activa boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT t.id, t.name, t.plan::text, t.primary_host, m.role, public.tenant_is_paid(t.id)
  FROM public.tenant_members m
  JOIN public.tenants t ON t.id = m.tenant_id
  WHERE m.user_id = auth.uid() AND m.status = 'active'
  ORDER BY t.name
$$;
REVOKE ALL ON FUNCTION public.my_staff_stores() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_staff_stores() TO authenticated, service_role;

-- Para la función store-staff: buscar la cuenta de un correo (sin recorrer
-- todos los usuarios). Solo el servidor.
CREATE OR REPLACE FUNCTION public.auth_user_by_email(_email text)
RETURNS TABLE (id uuid, confirmed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'auth'
AS $$
  SELECT u.id, (u.email_confirmed_at IS NOT NULL)
  FROM auth.users u
  WHERE lower(u.email) = lower(btrim(_email))
  ORDER BY u.created_at
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.auth_user_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_by_email(text) TO service_role;

-- ── Permisos por tabla (se suman a los del dueño; no cambian los existentes) ──

-- La tienda misma: cualquier empleado la puede ver.
DROP POLICY IF EXISTS "Empleados ven su tienda" ON public.tenants;
CREATE POLICY "Empleados ven su tienda" ON public.tenants
  FOR SELECT TO authenticated USING (public.staff_can(id, 'miembro'));

-- Catálogo (roles admin y catalogo)
DROP POLICY IF EXISTS "Empleados: catálogo" ON public.products;
CREATE POLICY "Empleados: catálogo" ON public.products
  FOR ALL TO authenticated
  USING (public.staff_can(tenant_id, 'catalogo'))
  WITH CHECK (public.staff_can(tenant_id, 'catalogo'));

DROP POLICY IF EXISTS "Empleados: catálogo" ON public.product_images;
CREATE POLICY "Empleados: catálogo" ON public.product_images
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_images.product_id AND public.staff_can(p.tenant_id, 'catalogo')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_images.product_id AND public.staff_can(p.tenant_id, 'catalogo')));

DROP POLICY IF EXISTS "Empleados: catálogo" ON public.product_categories;
CREATE POLICY "Empleados: catálogo" ON public.product_categories
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_categories.product_id AND public.staff_can(p.tenant_id, 'catalogo')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_categories.product_id AND public.staff_can(p.tenant_id, 'catalogo')));

DROP POLICY IF EXISTS "Empleados: catálogo" ON public.product_variations;
CREATE POLICY "Empleados: catálogo" ON public.product_variations
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_variations.product_id AND public.staff_can(p.tenant_id, 'catalogo')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_variations.product_id AND public.staff_can(p.tenant_id, 'catalogo')));

DROP POLICY IF EXISTS "Empleados: catálogo" ON public.product_variable_assignments;
CREATE POLICY "Empleados: catálogo" ON public.product_variable_assignments
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_variable_assignments.product_id AND public.staff_can(p.tenant_id, 'catalogo')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_variable_assignments.product_id AND public.staff_can(p.tenant_id, 'catalogo')));

DROP POLICY IF EXISTS "Empleados: catálogo" ON public.product_variables;
CREATE POLICY "Empleados: catálogo" ON public.product_variables
  FOR ALL TO authenticated
  USING (public.staff_can(tenant_id, 'catalogo'))
  WITH CHECK (public.staff_can(tenant_id, 'catalogo'));

DROP POLICY IF EXISTS "Empleados: catálogo" ON public.product_variable_values;
CREATE POLICY "Empleados: catálogo" ON public.product_variable_values
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.product_variables v WHERE v.id = product_variable_values.variable_id AND public.staff_can(v.tenant_id, 'catalogo')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.product_variables v WHERE v.id = product_variable_values.variable_id AND public.staff_can(v.tenant_id, 'catalogo')));

DROP POLICY IF EXISTS "Empleados: catálogo" ON public.categories;
CREATE POLICY "Empleados: catálogo" ON public.categories
  FOR ALL TO authenticated
  USING (public.staff_can(tenant_id, 'catalogo'))
  WITH CHECK (public.staff_can(tenant_id, 'catalogo'));

-- Al guardar un producto, el panel revisa qué variantes ya se vendieron para no
-- borrarlas: catálogo puede LEER las líneas de pedido (no los datos del cliente,
-- que están en orders).
DROP POLICY IF EXISTS "Empleados: catálogo lee líneas de pedido" ON public.order_items;
CREATE POLICY "Empleados: catálogo lee líneas de pedido" ON public.order_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND public.staff_can(o.tenant_id, 'catalogo')));

-- Ventas (roles admin y ventas). Borrar pedidos: solo admin.
DROP POLICY IF EXISTS "Empleados: ventas ven pedidos" ON public.orders;
CREATE POLICY "Empleados: ventas ven pedidos" ON public.orders
  FOR SELECT TO authenticated USING (public.staff_can(tenant_id, 'ventas'));
DROP POLICY IF EXISTS "Empleados: ventas crean pedidos" ON public.orders;
CREATE POLICY "Empleados: ventas crean pedidos" ON public.orders
  FOR INSERT TO authenticated WITH CHECK (public.staff_can(tenant_id, 'ventas'));
DROP POLICY IF EXISTS "Empleados: ventas cambian pedidos" ON public.orders;
CREATE POLICY "Empleados: ventas cambian pedidos" ON public.orders
  FOR UPDATE TO authenticated
  USING (public.staff_can(tenant_id, 'ventas'))
  WITH CHECK (public.staff_can(tenant_id, 'ventas'));
DROP POLICY IF EXISTS "Empleados: admin borra pedidos" ON public.orders;
CREATE POLICY "Empleados: admin borra pedidos" ON public.orders
  FOR DELETE TO authenticated USING (public.staff_can(tenant_id, 'admin'));

DROP POLICY IF EXISTS "Empleados: ventas" ON public.order_items;
CREATE POLICY "Empleados: ventas" ON public.order_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND public.staff_can(o.tenant_id, 'ventas')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND public.staff_can(o.tenant_id, 'ventas')));

-- Administrador: diseño, banners, cupones, envíos, compartir, legal, analítica.
DROP POLICY IF EXISTS "Empleados ven el diseño" ON public.visual_editor_data;
CREATE POLICY "Empleados ven el diseño" ON public.visual_editor_data
  FOR SELECT TO authenticated USING (public.staff_can(tenant_id, 'miembro'));
DROP POLICY IF EXISTS "Empleados: admin diseño" ON public.visual_editor_data;
CREATE POLICY "Empleados: admin diseño" ON public.visual_editor_data
  FOR ALL TO authenticated
  USING (public.staff_can(tenant_id, 'admin'))
  WITH CHECK (public.staff_can(tenant_id, 'admin'));

DROP POLICY IF EXISTS "Empleados: admin" ON public.banners;
CREATE POLICY "Empleados: admin" ON public.banners
  FOR ALL TO authenticated
  USING (public.staff_can(tenant_id, 'admin'))
  WITH CHECK (public.staff_can(tenant_id, 'admin'));

DROP POLICY IF EXISTS "Empleados: admin" ON public.design_snapshots;
CREATE POLICY "Empleados: admin" ON public.design_snapshots
  FOR ALL TO authenticated
  USING (public.staff_can(tenant_id, 'admin'))
  WITH CHECK (public.staff_can(tenant_id, 'admin'));

DROP POLICY IF EXISTS "Empleados: admin" ON public.tenant_store_coupons;
CREATE POLICY "Empleados: admin" ON public.tenant_store_coupons
  FOR ALL TO authenticated
  USING (public.staff_can(tenant_id, 'admin'))
  WITH CHECK (public.staff_can(tenant_id, 'admin'));

DROP POLICY IF EXISTS "Empleados: admin" ON public.tenant_coupon_usage;
CREATE POLICY "Empleados: admin" ON public.tenant_coupon_usage
  FOR SELECT TO authenticated USING (public.staff_can(tenant_id, 'admin'));

DROP POLICY IF EXISTS "Empleados: admin" ON public.sessions_realtime;
CREATE POLICY "Empleados: admin" ON public.sessions_realtime
  FOR SELECT TO authenticated USING (public.staff_can(tenant_id, 'admin'));

DROP POLICY IF EXISTS "Empleados ven los ajustes" ON public.tenant_settings;
CREATE POLICY "Empleados ven los ajustes" ON public.tenant_settings
  FOR SELECT TO authenticated USING (public.staff_can(tenant_id, 'miembro'));
DROP POLICY IF EXISTS "Empleados: admin ajustes" ON public.tenant_settings;
CREATE POLICY "Empleados: admin ajustes" ON public.tenant_settings
  FOR UPDATE TO authenticated
  USING (public.staff_can(tenant_id, 'admin'))
  WITH CHECK (public.staff_can(tenant_id, 'admin'));

-- Un empleado nunca cambia los datos de cobro (llave de Mercado Pago, cuenta de
-- PayPal) ni mueve los ajustes a otra tienda. El dueño, superadmin y las
-- funciones del servidor no pasan por este candado.
CREATE OR REPLACE FUNCTION public.tenant_settings_staff_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND (NEW.mercadopago_public_key IS DISTINCT FROM OLD.mercadopago_public_key
          OR NEW.paypal_client_id IS DISTINCT FROM OLD.paypal_client_id
          OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id)
     AND NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = OLD.tenant_id AND t.owner_user_id = auth.uid())
     AND NOT public.has_role(auth.uid(), 'superadmin'::public.app_role)
     AND NOT public.has_role(auth.uid(), 'tenant_admin'::public.app_role, OLD.tenant_id)
  THEN
    RAISE EXCEPTION 'Solo el dueño de la tienda puede cambiar los datos de cobro'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS tenant_settings_staff_guard ON public.tenant_settings;
CREATE TRIGGER tenant_settings_staff_guard BEFORE UPDATE ON public.tenant_settings
  FOR EACH ROW EXECUTE FUNCTION public.tenant_settings_staff_guard();

-- Archivos: logos y banners se guardan en una carpeta con el id de la tienda
-- (`<tenant_id>/archivo`). staff_can_path lee esa carpeta sin fallar si el
-- nombre no tiene esa forma.
CREATE OR REPLACE FUNCTION public.staff_can_path(_name text, _area text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  t uuid;
BEGIN
  BEGIN
    t := split_part(_name, '/', 1)::uuid;
  EXCEPTION WHEN others THEN
    RETURN false;
  END;
  RETURN public.staff_can(t, _area);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_can_path(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_can_path(text, text) TO authenticated, service_role;

DROP POLICY IF EXISTS "Empleados admin: logos y banners" ON storage.objects;
CREATE POLICY "Empleados admin: logos y banners" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id IN ('logos', 'banners') AND public.staff_can_path(name, 'admin'))
  WITH CHECK (bucket_id IN ('logos', 'banners') AND public.staff_can_path(name, 'admin'));

-- Funciones de la base que el panel llama: también para empleados.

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
