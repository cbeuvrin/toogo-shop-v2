-- upsert_product_variations corría como SECURITY DEFINER sin revisar quién la
-- llamaba, y la podía ejecutar cualquiera (incluso sin sesión, con la clave pública
-- de la página): cambiaba existencias y precios de las variantes de cualquier
-- producto de cualquier tienda, o las borraba. Ahora revisa que quien la llama sea
-- dueño o personal de la tienda del producto (o superadmin), y ya no la puede
-- ejecutar el rol anónimo. El panel la sigue usando igual (con la sesión del vendedor).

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

REVOKE ALL ON FUNCTION public.upsert_product_variations(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.upsert_product_variations(uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.upsert_product_variations(uuid, jsonb) TO authenticated, service_role;
