-- Activación, relleno de las tiendas que ya existen. Solo metadatos: no cambia
-- productos, fotos, precios ni pedidos; solo marca cuáles son de muestra y
-- anota los hitos que ya se cumplieron.

-- 1. Productos de muestra de ai-quick-setup: los que se crearon junto con una
--    foto de muestra (mismo insert, misma hora exacta), que no tienen foto
--    propia y que no venían de la lista del vendedor.
update public.products p
   set is_example = true
 where not p.is_example
   and not exists (
     select 1 from public.product_images i
      where i.product_id = p.id and not public.is_demo_product_photo(i.url))
   and exists (
     select 1 from public.products q
       join public.product_images i on i.product_id = q.id
      where q.tenant_id = p.tenant_id and q.created_at = p.created_at
        and public.is_demo_product_photo(i.url))
   and not exists (
     select 1 from public.whatsapp_logs l
      where l.tenant_id = p.tenant_id and l.event_type = 'ai_quick_setup'
        and l.payload->>'products_source' = 'vendedor'
        and l.created_at between p.created_at and p.created_at + interval '5 minutes');

-- 2. Calcular el estado de todas las tiendas: anota los hitos ya cumplidos.
select public.get_activation_state(t.id) from public.tenants t;

-- 3. Las tiendas que ya vendieron no ven «tu primera venta» por un pedido viejo.
insert into public.tenant_activation (tenant_id, first_sale_seen_at)
select e.tenant_id, now()
  from public.activation_events e
 where e.event = 'first_order'
on conflict (tenant_id) do update
   set first_sale_seen_at = coalesce(public.tenant_activation.first_sale_seen_at, now());
