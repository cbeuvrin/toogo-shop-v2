-- Falla de seguridad: las políticas de user_roles dejaban que cualquier dueño de
-- tienda (tenant_admin) insertara o cambiara filas de su tienda con CUALQUIER
-- rol, incluido 'superadmin'. has_role(…, 'superadmin') no mira la tienda, así
-- que con una sola llamada a la API un dueño quedaba como superadmin de Toogo
-- (comprobado el 2026-12-24 en una transacción deshecha; nadie lo había usado).
--
-- La app nunca escribe en user_roles desde el navegador: los roles los crean
-- funciones del servidor con la llave de servicio, que no pasa por estas
-- políticas. Por eso se quitan las tres políticas de escritura de los dueños.
-- Se quedan: leer roles (propios y de su tienda), la de superadmin, y la que
-- deja al dueño darse 'tenant_admin' solo en la tienda que es suya.
DROP POLICY IF EXISTS "Tenant admins can create roles in their tenant" ON public.user_roles;
DROP POLICY IF EXISTS "Tenant admins can update roles in their tenant" ON public.user_roles;
DROP POLICY IF EXISTS "Tenant admins can delete roles in their tenant" ON public.user_roles;
