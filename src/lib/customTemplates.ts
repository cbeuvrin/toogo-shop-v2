/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { normalizeSpec, type TemplateSpec } from '@/templates/custom/spec';
import type { StoreSnapshot } from '@/studio/mockStore';

// Plantillas propias ("Mis plantillas"). Viven en visual_editor_data, sin
// migración: element_type 'custom_template', element_id = id de la plantilla
// (uuid) y data = { name, spec, createdAt, updatedAt }. La fila element_id
// 'active' guarda la copia que usa la tienda cuando template_id = 'custom'
// (así el RPC público la entrega junto con lo demás).

export const CUSTOM_TYPE = 'custom_template';
const ACTIVE_ID = 'active';

export interface CustomTemplateRow {
  id: string;
  name: string;
  spec: TemplateSpec;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveCustomTemplate {
  templateId: string;
  name: string;
  spec: TemplateSpec;
}

export const newTemplateId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const toRow = (r: any): CustomTemplateRow => ({
  id: r.element_id,
  name: typeof r.data?.name === 'string' && r.data.name.trim() ? r.data.name : 'Plantilla sin nombre',
  spec: normalizeSpec(r.data?.spec),
  createdAt: r.data?.createdAt || r.created_at,
  updatedAt: r.data?.updatedAt || r.updated_at,
});

export async function listCustomTemplates(tenantId: string): Promise<CustomTemplateRow[]> {
  const { data, error } = await supabase
    .from('visual_editor_data')
    .select('element_id, data, created_at, updated_at')
    .eq('tenant_id', tenantId)
    .eq('element_type', CUSTOM_TYPE)
    .neq('element_id', ACTIVE_ID);
  if (error) throw error;
  return (data || []).map(toRow).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export async function getCustomTemplate(tenantId: string, id: string): Promise<CustomTemplateRow | null> {
  const { data, error } = await supabase
    .from('visual_editor_data')
    .select('element_id, data, created_at, updated_at')
    .eq('tenant_id', tenantId)
    .eq('element_type', CUSTOM_TYPE)
    .eq('element_id', id)
    .maybeSingle();
  if (error) throw error;
  return data ? toRow(data) : null;
}

export async function getActiveCustomTemplate(tenantId: string): Promise<ActiveCustomTemplate | null> {
  const { data } = await supabase
    .from('visual_editor_data')
    .select('data')
    .eq('tenant_id', tenantId)
    .eq('element_type', CUSTOM_TYPE)
    .eq('element_id', ACTIVE_ID)
    .maybeSingle();
  const d = data?.data as any;
  return d?.templateId ? { templateId: d.templateId, name: d.name || '', spec: normalizeSpec(d.spec) } : null;
}

/** Crea o actualiza. Si es la plantilla en uso, también refresca la copia activa. */
export async function saveCustomTemplate(tenantId: string, row: { id: string; name: string; spec: TemplateSpec; createdAt?: string }): Promise<CustomTemplateRow> {
  const now = new Date().toISOString();
  const payload = { name: row.name, spec: row.spec, createdAt: row.createdAt || now, updatedAt: now };
  const { error } = await supabase
    .from('visual_editor_data')
    .upsert({ tenant_id: tenantId, element_type: CUSTOM_TYPE, element_id: row.id, data: payload as unknown as Json }, { onConflict: 'tenant_id,element_type,element_id' });
  if (error) throw error;
  const active = await getActiveCustomTemplate(tenantId);
  if (active?.templateId === row.id) {
    await supabase
      .from('visual_editor_data')
      .upsert({ tenant_id: tenantId, element_type: CUSTOM_TYPE, element_id: ACTIVE_ID, data: { templateId: row.id, name: row.name, spec: row.spec } as unknown as Json }, { onConflict: 'tenant_id,element_type,element_id' });
    window.dispatchEvent(new CustomEvent('toogo:design-updated'));
  }
  return { id: row.id, ...payload };
}

export async function deleteCustomTemplate(tenantId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('visual_editor_data')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('element_type', CUSTOM_TYPE)
    .eq('element_id', id);
  if (error) throw error;
}

export async function duplicateCustomTemplate(tenantId: string, row: CustomTemplateRow): Promise<CustomTemplateRow> {
  return saveCustomTemplate(tenantId, { id: newTemplateId(), name: `${row.name} (copia)`, spec: row.spec });
}

/** La tienda pasa a usar esta plantilla: copia activa + template_id = 'custom'. */
export async function activateCustomTemplate(tenantId: string, row: { id: string; name: string; spec: TemplateSpec }): Promise<void> {
  const { error } = await supabase
    .from('visual_editor_data')
    .upsert({ tenant_id: tenantId, element_type: CUSTOM_TYPE, element_id: ACTIVE_ID, data: { templateId: row.id, name: row.name, spec: row.spec } as unknown as Json }, { onConflict: 'tenant_id,element_type,element_id' });
  if (error) throw error;
  const { error: e2 } = await supabase.from('tenant_settings').update({ template_id: 'custom' }).eq('tenant_id', tenantId);
  if (e2) throw e2;
  window.dispatchEvent(new CustomEvent('toogo:design-updated'));
}

/** Nombre libre: "Plantilla 1", "Plantilla 2"… */
export const nextTemplateName = (rows: CustomTemplateRow[]) => {
  const taken = new Set(rows.map((r) => r.name));
  for (let i = 1; i < 100; i++) {
    const n = `Plantilla ${i}`;
    if (!taken.has(n)) return n;
  }
  return `Plantilla ${rows.length + 1}`;
};

// ---------- foto de la tienda real para la vista previa ----------
// Misma lectura que useToogoStore (RPC público + filas de visual_editor_data),
// pero como función: el diseñador la llama con el host de la tienda.

export async function loadStoreSnapshot(host: string): Promise<StoreSnapshot | null> {
  const { data, error } = await supabase.rpc('get_public_store_data', { p_host: host });
  if (error) throw error;
  const d = data as any;
  if (!d?.ok) return null;
  const visual: any[] = d.visual || [];
  const find = (type: string, id: string) => visual.find((v) => v.element_type === type && v.element_id === id);

  const products = (d.products || []).map((p: any) => {
    let price = p.price_mxn;
    if (p.product_type === 'variable' && Array.isArray(p.variations) && p.variations.length) {
      const prices = p.variations.map((v: any) => Number(v.price_modifier)).filter((n: number) => Number.isFinite(n) && n > 0);
      if (prices.length) price = Math.min(...prices);
    }
    return { ...p, price_mxn: Number(price) || 0 };
  });

  const contacts = visual.filter((v) => v.element_type === 'contact');
  const contact = contacts.find((v) => v.element_id === 'store_contact') || contacts[0];

  const banners: any[] = [];
  visual
    .filter((v) => v.element_type === 'banner')
    .sort((a, b) => (a.data?.sort || 0) - (b.data?.sort || 0))
    .forEach((item, i) => {
      const b = {
        id: item.data?.id || item.element_id,
        image: item.data?.imageUrl || item.data?.image,
        imageUrl: item.data?.imageUrl || item.data?.image,
        title: item.data?.title,
        position: item.data?.position,
        sort: item.data?.sort,
      };
      banners[typeof b.sort === 'number' ? b.sort : i] = b;
    });

  return {
    tenant: d.tenant,
    settings: d.settings || {},
    products,
    categories: d.categories || [],
    banners,
    contactData: contact?.data || null,
    announcement: find('announcement', 'top_bar')?.data || null,
    ticker: find('ticker', 'ticker_bar')?.data || null,
    textBanner: find('text_banner', 'main_text_banner')?.data || null,
    hero: find('hero', 'main_hero')?.data || null,
    featuredProducts: find('featured_products', 'featured_grid')?.data?.productIds || [],
    featuredProducts2: find('featured_products', 'featured_grid_2')?.data?.productIds || [],
    testimonials: find('testimonials', 'main_testimonials')?.data || null,
  };
}

/** Lo que Toogi necesita saber de la tienda para proponer bien. */
export const storeContextFor = (s: StoreSnapshot | null) =>
  s
    ? {
        storeName: s.tenant?.name,
        categories: (s.categories || []).filter((c: any) => c.show_on_home !== false).map((c: any) => c.name).slice(0, 12),
        productCount: s.products.length,
        sampleProducts: s.products.slice(0, 6).map((p: any) => p.title),
        hasBanners: s.banners.filter(Boolean).length,
        hasLogo: !!s.settings?.logo_url,
        hasTestimonials: Array.isArray(s.testimonials?.list) && s.testimonials.list.length > 0,
        colors: { primary: s.settings?.primary_color, secondary: s.settings?.secondary_color, background: s.settings?.store_background_color },
      }
    : null;
