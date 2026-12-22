// Name shown in the footer copyright. Prefers the store's configured name; if
// it isn't set, falls back to the store's own domain (e.g. "www.choeventos.com")
// instead of a generic "Tu Tienda".
// `storeData` (respuesta de get_public_store_data) trae el nombre del negocio en
// tenant.name: las tiendas creadas en el Estudio no siempre guardan store_name.
export function storeDisplayName(settings?: any, storeData?: any): string {
  const name = settings?.store_name?.trim?.() || storeData?.tenant?.name?.trim?.();
  if (name) return name;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return window.location.hostname;
  }
  return 'Tu Tienda';
}
