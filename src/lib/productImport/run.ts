/**
 * Guarda el plan de importación en la tienda, con la sesión del vendedor (las
 * mismas reglas de acceso que el panel). Orden:
 *   1. Crea las categorías y las variables (y valores) que falten.
 *   2. Copia las fotos a Toogo: el servidor solo las descarga
 *      (import-product-image) y aquí se reducen como cualquier foto subida.
 *   3. Crea o actualiza cada producto. Si uno falla, sigue con los demás.
 *   4. Si el vendedor lo pidió, quita los productos de ejemplo.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as typedClient } from '@/integrations/supabase/client';
import { compressImage } from '@/utils/compressImage';
import { normName, type Draft, type Plan } from './plan';

export interface Progress {
  phase: 'prepare' | 'photos' | 'products' | 'done';
  done: number;
  total: number;
}

export interface RunResult {
  created: number;
  updated: number;
  failed: { title: string; lines: number[]; message: string }[];
  warnings: { title: string; message: string }[];
  removedExamples: number;
}

// Sin los tipos generados: aún no conocen products.is_example y con tantas
// tablas anidadas TypeScript se rinde ("excessively deep").
const supabase = typedClient as unknown as SupabaseClient;
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const PUBLIC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
const STORAGE_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/product-images/`;

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-') || 'categoria';

const autoSku = () => `SKU-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

async function pool<T>(items: T[], size: number, fn: (item: T, i: number) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

const friendly = (err: unknown): string => {
  const e = err as { code?: string; message?: string };
  if (e?.code === '23505' && e.message?.includes('sku')) return 'Ese SKU ya lo usa otro producto de tu tienda.';
  if (e?.code === '42501' || e?.message?.includes('row-level security')) return 'Tu usuario no tiene permiso para cambiar productos de esta tienda.';
  if (e?.message?.includes('Failed to fetch')) return 'Se cortó la conexión. Revisa tu internet e intenta de nuevo.';
  return e?.message || 'Error desconocido.';
};

// ─── Fotos ──────────────────────────────────────────────────────────────────

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };

/** La tienda y el bot de WhatsApp necesitan JPEG o PNG: WebP/AVIF se convierten. */
async function toStoreImage(blob: Blob): Promise<File> {
  const type = blob.type || 'image/jpeg';
  let file = new File([blob], `foto.${EXT[type] ?? 'jpg'}`, { type });
  file = await compressImage(file);
  if (['image/jpeg', 'image/png', 'image/gif'].includes(file.type)) return file;
  // compressImage deja intactas las fotos ligeras: aquí se pasan a JPEG igual.
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo convertir la foto.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, bmp.width, bmp.height);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  if (!jpeg) throw new Error('No se pudo convertir la foto.');
  return new File([jpeg], 'foto.jpg', { type: 'image/jpeg' });
}

/** ¿El navegador puede mostrar este enlace como imagen? (por si el servidor no pudo bajarla) */
const loadsInBrowser = (url: string) =>
  new Promise<boolean>((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(false), 8000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img.naturalWidth > 0);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  });

async function copyPhoto(url: string, tenantId: string): Promise<{ url: string | null; note?: string }> {
  if (url.startsWith(STORAGE_PREFIX)) return { url }; // ya está en Toogo (p. ej. un archivo exportado)
  try {
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    if (!token) throw new Error('Tu sesión expiró. Vuelve a entrar al panel.');
    const res = await fetch(`${SUPABASE_URL}/functions/v1/import-product-image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey: PUBLIC_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, tenant_id: tenantId }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error || `No se pudo bajar (${res.status}).`);
    }
    const file = await toStoreImage(await res.blob());
    const path = `${tenantId}/${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${EXT[file.type] ?? 'jpg'}`;
    const { error } = await supabase.storage
      .from('product-images')
      .upload(path, file, { cacheControl: '31536000', upsert: false, contentType: file.type });
    if (error) throw error;
    return { url: supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'No se pudo bajar.';
    if (await loadsInBrowser(url)) {
      return { url, note: `No se pudo copiar a Toogo (${reason}); se usa el enlace original.` };
    }
    return { url: null, note: `No se pudo abrir la foto (${reason}). Revisa que el enlace sea público.` };
  }
}

// ─── Guardado ───────────────────────────────────────────────────────────────

export async function runImport(
  plan: Plan,
  opts: { tenantId: string; removeExamples: boolean },
  onProgress: (p: Progress) => void,
): Promise<RunResult> {
  const { tenantId } = opts;
  const result: RunResult = { created: 0, updated: 0, failed: [], warnings: [], removedExamples: 0 };
  const drafts = plan.drafts.filter((d) => d.action !== 'skip');
  onProgress({ phase: 'prepare', done: 0, total: drafts.length });

  // 1a. Categorías nuevas.
  const categoryIds = new Map<string, string>();
  for (const d of drafts) if (d.category?.existingId) categoryIds.set(normName(d.category.name), d.category.existingId);
  if (plan.newCategories.length) {
    const { data: current, error } = await supabase.from('categories').select('id, name, slug').eq('tenant_id', tenantId);
    if (error) throw new Error(`No se pudieron leer tus categorías: ${friendly(error)}`);
    const slugs = new Set((current ?? []).map((c) => c.slug));
    const byName = new Map((current ?? []).map((c) => [normName(c.name), c.id]));
    let sort = current?.length ?? 0;
    for (const name of plan.newCategories) {
      const already = byName.get(normName(name)); // se creó mientras tanto
      if (already) {
        categoryIds.set(normName(name), already);
        continue;
      }
      const base = slugify(name);
      let slug = base;
      for (let n = 2; slugs.has(slug); n++) slug = `${base}-${n}`;
      slugs.add(slug);
      const { data, error: insErr } = await supabase
        .from('categories')
        .insert({ tenant_id: tenantId, name, slug, sort: sort++, show_on_home: true })
        .select('id')
        .single();
      if (insErr || !data) {
        result.warnings.push({ title: name, message: `No se pudo crear la categoría: ${friendly(insErr)}` });
        continue;
      }
      categoryIds.set(normName(name), data.id);
    }
  }

  // 1b. Variables y valores nuevos.
  const variableIds = new Map<string, string>();
  const needed = new Set(drafts.flatMap((d) => (d.variants?.length ? d.variables ?? [] : [])).map(normName));
  if (needed.size) {
    const { data: vars, error } = await supabase
      .from('product_variables')
      .select('id, name, sort_order, is_active, product_variable_values (value, sort_order)')
      .eq('tenant_id', tenantId);
    if (error) throw new Error(`No se pudieron leer tus variables: ${friendly(error)}`);
    for (const v of vars ?? []) variableIds.set(normName(v.name), v.id);
    let varSort = Math.max(-1, ...(vars ?? []).map((v) => v.sort_order ?? 0)) + 1;
    for (const change of plan.variableChanges) {
      const key = normName(change.name);
      let id = variableIds.get(key);
      const current = (vars ?? []).find((v) => v.id === id);
      if (!id) {
        const { data, error: insErr } = await supabase
          .from('product_variables')
          .insert({ tenant_id: tenantId, name: change.name, type: 'dropdown', is_required: false, sort_order: varSort++, is_active: true })
          .select('id')
          .single();
        if (insErr || !data) throw new Error(`No se pudo crear la variable «${change.name}»: ${friendly(insErr)}`);
        id = data.id;
        variableIds.set(key, id);
      } else if (current && current.is_active === false) {
        await supabase.from('product_variables').update({ is_active: true }).eq('id', id);
      }
      const have = new Set((current?.product_variable_values ?? []).map((x) => normName(x.value)));
      const fresh = change.newValues.filter((x) => !have.has(normName(x)));
      if (fresh.length) {
        let valSort = Math.max(-1, ...(current?.product_variable_values ?? []).map((x) => x.sort_order ?? 0)) + 1;
        const { error: valErr } = await supabase
          .from('product_variable_values')
          .insert(fresh.map((value) => ({ variable_id: id!, value, sort_order: valSort++ })));
        if (valErr) throw new Error(`No se pudieron agregar los valores de «${change.name}»: ${friendly(valErr)}`);
      }
    }
    window.dispatchEvent(new CustomEvent('toogo:variables-changed'));
  }

  // 2. Fotos (cada enlace se copia una vez aunque lo usen varios productos).
  const urls = [...new Set(drafts.flatMap((d) => d.photos ?? []))];
  const copied = new Map<string, { url: string | null; note?: string }>();
  let photosDone = 0;
  onProgress({ phase: 'photos', done: 0, total: urls.length });
  await pool(urls, 3, async (url) => {
    copied.set(url, await copyPhoto(url, tenantId));
    onProgress({ phase: 'photos', done: ++photosDone, total: urls.length });
  });

  // 3. Productos.
  let productsDone = 0;
  onProgress({ phase: 'products', done: 0, total: drafts.length });
  await pool(drafts, 3, async (d) => {
    try {
      await saveDraft(d);
      if (d.action === 'create') result.created++;
      else result.updated++;
    } catch (err) {
      result.failed.push({ title: d.title, lines: d.lines, message: friendly(err) });
    }
    onProgress({ phase: 'products', done: ++productsDone, total: drafts.length });
  });

  async function saveDraft(d: Draft) {
    const photoUrls: string[] = [];
    for (const u of d.photos ?? []) {
      const c = copied.get(u);
      if (c?.note) result.warnings.push({ title: d.title, message: c.note });
      if (c?.url) photoUrls.push(c.url);
    }

    let productId = d.existingId;
    if (d.action === 'create') {
      productId = crypto.randomUUID();
      const base = {
        id: productId,
        tenant_id: tenantId,
        title: d.title,
        description: d.description ?? '',
        status: d.status ?? 'active',
        features: [] as string[],
        product_type: d.productType,
        cta_label: null,
      };
      const row =
        d.productType === 'variable'
          ? { ...base, price_mxn: 0, sale_price_mxn: 0, stock: 0, sku: null, pricing_mode: null }
          : d.productType === 'service'
            ? { ...base, price_mxn: d.price ?? 0, sale_price_mxn: d.salePrice ?? 0, stock: 0, sku: d.sku ?? null, pricing_mode: d.pricingMode ?? 'fixed' }
            : { ...base, price_mxn: d.price ?? 0, sale_price_mxn: d.salePrice ?? 0, stock: d.stock ?? 0, sku: d.sku ?? autoSku(), pricing_mode: null };
      const { error } = await supabase.from('products').insert(row);
      if (error) throw error;
    } else {
      const patch: Record<string, unknown> = { title: d.title };
      if (d.description !== undefined) patch.description = d.description;
      if (d.status) patch.status = d.status;
      const was = d.existingType;
      if (d.productType === 'variable') {
        if (was !== 'variable') Object.assign(patch, { product_type: 'variable', price_mxn: 0, sale_price_mxn: 0, stock: 0, sku: null, pricing_mode: null, cta_label: null });
      } else {
        if (d.price !== undefined) patch.price_mxn = d.price;
        if (d.salePrice !== undefined) patch.sale_price_mxn = d.salePrice;
        if (d.sku) patch.sku = d.sku;
        if (d.productType === 'service') {
          if (was !== 'service') Object.assign(patch, { product_type: 'service', stock: 0, pricing_mode: d.pricingMode ?? 'fixed' });
          else if (d.pricingMode) patch.pricing_mode = d.pricingMode;
        } else {
          if (d.stock !== undefined) patch.stock = d.stock;
          if (was === 'service') Object.assign(patch, { product_type: 'simple', pricing_mode: null, cta_label: null });
        }
      }
      const { error } = await supabase.from('products').update(patch).eq('id', productId!).eq('tenant_id', tenantId);
      if (error) throw error;
    }
    const id = productId!;
    const partial = (what: string, err: unknown) => {
      const msg = `${d.action === 'create' ? 'Se creó' : 'Se actualizó'}, pero ${what}: ${friendly(err)}`;
      result.warnings.push({ title: d.title, message: msg });
    };

    if (photoUrls.length) {
      const { error: delErr } = await supabase.from('product_images').delete().eq('product_id', id);
      const { error } = delErr
        ? { error: delErr }
        : await supabase.from('product_images').insert(photoUrls.map((url, sort) => ({ product_id: id, url, sort })));
      if (error) partial('no se guardaron las fotos', error);
    }

    const categoryId = d.category ? categoryIds.get(normName(d.category.name)) : undefined;
    if (categoryId) {
      const { error: delErr } = await supabase.from('product_categories').delete().eq('product_id', id);
      const { error } = delErr
        ? { error: delErr }
        : await supabase.from('product_categories').insert({ product_id: id, category_id: categoryId });
      if (error) partial('no se guardó la categoría', error);
    }

    if (d.productType === 'variable' && d.variants?.length) {
      const ids = (d.variables ?? []).map((n) => variableIds.get(normName(n))).filter(Boolean) as string[];
      const { error: delErr } = await supabase.from('product_variable_assignments').delete().eq('product_id', id);
      if (!delErr && ids.length) {
        const { error } = await supabase
          .from('product_variable_assignments')
          .insert(ids.map((variable_id) => ({ product_id: id, variable_id, is_active: true })));
        if (error) partial('no se asignaron las variables', error);
      }
      const { error } = await supabase.rpc('upsert_product_variations', {
        p_product_id: id,
        p_variations: d.variants.map((v) => ({
          combination: v.combination,
          stock: v.stock,
          price_modifier: v.price,
          sku: v.sku,
        })),
      });
      if (error) partial('no se guardaron las variantes', error);
    }
  }

  // 4. Productos de ejemplo (solo si se guardó algo).
  if (opts.removeExamples && plan.examples.length && result.created + result.updated > 0) {
    const { data, error } = await supabase
      .from('products')
      .delete()
      .in('id', plan.examples.map((e) => e.id))
      .eq('tenant_id', tenantId)
      .eq('is_example', true)
      .select('id');
    if (error) result.warnings.push({ title: 'Productos de ejemplo', message: `No se pudieron quitar: ${friendly(error)}` });
    else result.removedExamples = data?.length ?? 0;
  }

  window.dispatchEvent(new CustomEvent('toogo:categories-changed'));
  window.dispatchEvent(new CustomEvent('toogo:data-updated'));
  onProgress({ phase: 'done', done: drafts.length, total: drafts.length });
  return result;
}

// ─── Datos de la tienda para el plan y la exportación ───────────────────────

export async function loadStoreData(tenantId: string) {
  const [products, categories, variables, images, productCategories, assignments] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from('products')
        .select('id, title, description, sku, product_type, status, price_mxn, sale_price_mxn, stock, is_example, created_at, product_variations (sku, combination, price_modifier, stock, created_at)')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: true })
        .order('id')
        .range(from, to),
    ),
    supabase.from('categories').select('id, name, slug').eq('tenant_id', tenantId),
    supabase
      .from('product_variables')
      .select('id, name, is_active, sort_order, product_variable_values (value, sort_order)')
      .eq('tenant_id', tenantId)
      .order('sort_order'),
    // Fotos, categorías y variables de todos los productos de la tienda, en lotes.
    fetchAll((from, to) =>
      supabase.from('product_images').select('product_id, url, sort, products!inner(tenant_id)').eq('products.tenant_id', tenantId).order('sort').range(from, to),
    ),
    fetchAll((from, to) =>
      supabase.from('product_categories').select('product_id, category_id, products!inner(tenant_id)').eq('products.tenant_id', tenantId).range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from('product_variable_assignments')
        .select('product_id, variable_id, products!inner(tenant_id)')
        .eq('products.tenant_id', tenantId)
        .eq('is_active', true)
        .range(from, to),
    ),
  ]);
  for (const r of [categories, variables]) if (r.error) throw new Error(friendly(r.error));
  return {
    products: products as Array<{
      id: string; title: string; description: string | null; sku: string | null;
      product_type: 'simple' | 'variable' | 'service' | null; status: string | null;
      price_mxn: number | null; sale_price_mxn: number | null; stock: number | null; is_example: boolean | null;
      product_variations: { sku: string | null; combination: Record<string, string>; price_modifier: number | null; stock: number | null; created_at: string }[];
    }>,
    categories: categories.data ?? [],
    variables: (variables.data ?? []).map((v) => ({ ...v, values: v.product_variable_values ?? [] })),
    images: images as { product_id: string; url: string; sort: number | null }[],
    productCategories: productCategories as { product_id: string; category_id: string }[],
    assignments: assignments as { product_id: string; variable_id: string }[],
  };
}

async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(friendly(error));
    out.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return out;
}
