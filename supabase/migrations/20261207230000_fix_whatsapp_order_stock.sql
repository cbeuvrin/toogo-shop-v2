-- Termina el cambio de 20260616190000_apply_order_stock_on_payment.sql (descontar
-- inventario al marcar el pedido como pagado, no al crearlo), que quedó a medias:
--
-- 1) El trigger viejo trigger_decrement_stock seguía en order_items: descontaba
--    inventario al CREAR cada pedido de WhatsApp y, si no alcanzaba, lanzaba
--    "Insufficient stock". create-order ya había guardado el pedido, así que este
--    quedaba sin productos y el comprador veía un error y lo volvía a intentar
--    (yxlynstore: 21 de 30 pedidos vacíos).
-- 2) apply_order_stock llamaba a decrement_product_stock_safe, que no existe: al
--    marcar "pagado" fallaba y el panel ignoraba el error, así que nunca descontaba.
--
-- Ahora el inventario solo se toca en apply_order_stock, una vez por pedido.
-- Se puede correr más de una vez sin efecto.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trigger_decrement_stock' AND tgrelid = 'public.order_items'::regclass
  ) THEN
    -- Los pedidos que ya tienen productos se descontaron con el trigger: que
    -- apply_order_stock no los vuelva a descontar si luego se marcan pagados.
    UPDATE public.orders o
    SET stock_applied = true
    WHERE o.stock_applied = false
      AND EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id = o.id);

    DROP TRIGGER trigger_decrement_stock ON public.order_items;
  END IF;
END $$;

-- Devolvía inventario al borrar productos de un pedido, aunque ese inventario ya
-- no se descuenta al crearlo (se inflaría). Nada en la app borra pedidos.
DROP TRIGGER IF EXISTS trigger_restore_stock ON public.order_items;

CREATE OR REPLACE FUNCTION public.apply_order_stock(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
