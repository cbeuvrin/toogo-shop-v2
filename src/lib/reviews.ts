// Reseñas de productos (todos los planes). El vendedor las enciende o apaga;
// encendidas, cualquiera califica desde la ficha del producto (la misma en
// todos los diseños) y a quien compró le llega un correo para calificar. Nada
// sale en la tienda hasta que el vendedor lo aprueba. Ver la migración
// 20261225120000_resenas_productos.sql. El mismo correo pregunta también por la
// tienda: con 3 opiniones aprobadas salen en la portada (20261225180000_opiniones_tienda.sql).
import { supabase } from '@/integrations/supabase/client';
import { EMAIL_RE, isToken, storeHost } from '@/lib/abandonedCarts';

// Las funciones nuevas aún no están en los tipos generados de Supabase.
type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};
const rpc = supabase as unknown as RpcClient;

export { EMAIL_RE, isToken };

// ── En la tienda ───────────────────────────────────────────────────────────

export interface PublicReview {
  id: string;
  name: string;
  rating: number;
  comment: string | null;
  verified: boolean;
  created_at: string;
}

export interface ProductReviewsData {
  enabled: boolean;
  count: number;
  avg: number | null;
  items: PublicReview[];
}

const OFF: ProductReviewsData = { enabled: false, count: 0, avg: null, items: [] };
// Tiendas con las reseñas apagadas: no se vuelve a preguntar en esta visita.
const offTenants = new Set<string>();

/** Las reseñas aprobadas de un producto (o «apagadas»). No falla nunca. */
export async function loadProductReviews(tenantId: string | null | undefined, productId: string | null | undefined): Promise<ProductReviewsData> {
  if (!tenantId || !productId || offTenants.has(tenantId)) return OFF;
  const { data, error } = await rpc.rpc('product_reviews_public', { p_tenant_id: tenantId, p_product_id: productId });
  if (error || !data) return OFF;
  const d = data as Partial<ProductReviewsData>;
  if (!d.enabled) {
    offTenants.add(tenantId);
    return OFF;
  }
  return { enabled: true, count: Number(d.count) || 0, avg: d.avg == null ? null : Number(d.avg), items: (d.items ?? []) as PublicReview[] };
}

export type SubmitResult = 'ok' | 'off' | 'invalid' | 'limit' | 'exists' | 'error';

export interface ReviewDraft {
  name: string;
  email: string;
  rating: number;
  comment: string;
}

/** Manda una reseña. Con la liga del correo (token) va como «Compró este producto». */
export async function submitReview(tenantId: string, productId: string, d: ReviewDraft, token?: string | null): Promise<SubmitResult> {
  const { data, error } = await rpc.rpc('review_submit', {
    p_tenant_id: tenantId,
    p_product_id: productId,
    p_name: d.name.trim(),
    p_email: d.email.trim(),
    p_rating: d.rating,
    p_comment: d.comment.trim(),
    p_host: storeHost(),
    p_token: isToken(token) ? token : null,
  });
  if (error) return 'error';
  return (data as SubmitResult) || 'error';
}

/** Lo que se le dice al comprador después de mandar. */
export const SUBMIT_TEXT: Record<SubmitResult, string> = {
  ok: 'Gracias. Tu reseña saldrá en la tienda cuando la revisen.',
  off: 'Esta tienda ya no está recibiendo reseñas.',
  invalid: 'Revisa tu nombre, tu correo y las estrellas.',
  limit: 'Recibimos muchas reseñas en este momento. Intenta de nuevo en un rato.',
  exists: 'Ya hay una reseña de este producto con ese correo. Para cambiarla, usa la liga del correo que te llegó después de tu compra.',
  error: 'No se pudo mandar. Revisa tu conexión e intenta de nuevo.',
};

export interface RequestItem {
  product_id: string;
  title: string;
  image: string | null;
  rating: number | null;
  comment: string | null;
}

export interface ReviewRequest {
  enabled: boolean;
  store: string;
  name: string | null;
  items: RequestItem[];
  /** Lo que ya contestó sobre la tienda con esta liga (null si nada). */
  shop: { rating: number; tags: StoreTag[]; comment: string | null } | null;
}

/** La liga del correo «¿Qué te pareció tu compra?». null si no existe o ya venció. */
export async function loadReviewRequest(tenantId: string, token: string): Promise<ReviewRequest | null> {
  const { data, error } = await rpc.rpc('review_request_load', { p_tenant_id: tenantId, p_token: token });
  if (error || !data) return null;
  const d = data as Partial<ReviewRequest>;
  return { enabled: !!d.enabled, store: d.store ?? '', name: d.name ?? null, items: (d.items ?? []) as RequestItem[], shop: d.shop ?? null };
}

// ── Opiniones de la tienda ─────────────────────────────────────────────────

export type StoreTag = 'a_tiempo' | 'atencion' | 'empaque';

/** Lo que el comprador puede marcar de la tienda, en este orden. */
export const STORE_TAGS: { id: StoreTag; label: string }[] = [
  { id: 'a_tiempo', label: 'Llegó a tiempo' },
  { id: 'atencion', label: 'Buena atención' },
  { id: 'empaque', label: 'Bien empacado' },
];
export const storeTagLabel = (t: string) => STORE_TAGS.find((x) => x.id === t)?.label ?? '';

export interface StoreOpinion {
  id: string;
  name: string;
  rating: number;
  comment: string | null;
  /** El primer producto de su pedido («Compró …»). */
  product: string | null;
  image: string | null;
  created_at: string;
  tags?: StoreTag[];
}

export interface StoreReviewsData {
  enabled: boolean;
  count: number;
  avg: number | null;
  tags: Partial<Record<StoreTag, number>>;
  top: StoreOpinion[];
}

const STORE_OFF: StoreReviewsData = { enabled: false, count: 0, avg: null, tags: {}, top: [] };
const storeOff = new Set<string>();

/** La sección de la portada (o «no se muestra»). No falla nunca. */
export async function loadStoreReviews(tenantId: string | null | undefined): Promise<StoreReviewsData> {
  if (!tenantId || storeOff.has(tenantId)) return STORE_OFF;
  const { data, error } = await rpc.rpc('store_reviews_public', { p_tenant_id: tenantId });
  if (error || !data) return STORE_OFF;
  const d = data as Partial<StoreReviewsData>;
  if (!d.enabled) {
    storeOff.add(tenantId);
    return STORE_OFF;
  }
  return {
    enabled: true, count: Number(d.count) || 0, avg: d.avg == null ? null : Number(d.avg),
    tags: (d.tags ?? {}) as StoreReviewsData['tags'], top: (d.top ?? []) as StoreOpinion[],
  };
}

/** Lo que ve el editor visual: la sección real y si el vendedor la tiene encendida. */
export interface EditorStoreReviews {
  tenantId: string;
  data: StoreReviewsData;
  /** Reseñas y sección de la portada encendidas. */
  on: boolean;
  /** Opiniones de la tienda aprobadas (salen en la tienda desde 3). */
  approved: number;
}

/** Para el editor: siempre pregunta de nuevo (el vendedor acaba de encenderlas). */
export async function loadStoreReviewsEditor(tenantId: string): Promise<EditorStoreReviews> {
  storeOff.delete(tenantId);
  const [data, overview] = await Promise.all([loadStoreReviews(tenantId), loadReviews(tenantId)]);
  return {
    tenantId, data,
    on: overview ? overview.enabled && overview.home : data.enabled,
    approved: overview ? overview.store_stats.approved : data.count,
  };
}

/** «Ver las N opiniones»: todas las aprobadas (las 100 más recientes). */
export async function loadStoreReviewsList(tenantId: string): Promise<StoreOpinion[] | null> {
  const { data, error } = await rpc.rpc('store_reviews_list', { p_tenant_id: tenantId });
  if (error || !Array.isArray(data)) return null;
  return data as StoreOpinion[];
}

export interface StoreDraft {
  name: string;
  rating: number;
  tags: StoreTag[];
  comment: string;
}

/** Califica la tienda con la liga del correo (solo quien compró). */
export async function submitStoreReview(tenantId: string, token: string, d: StoreDraft): Promise<SubmitResult> {
  if (!isToken(token)) return 'invalid';
  const { data, error } = await rpc.rpc('store_review_submit', {
    p_tenant_id: tenantId,
    p_token: token,
    p_name: d.name.trim(),
    p_rating: d.rating,
    p_tags: d.tags,
    p_comment: d.comment.trim(),
    p_host: storeHost(),
  });
  if (error) return 'error';
  return (data as SubmitResult) || 'error';
}

// ── Panel (Mis Productos → Reseñas) ────────────────────────────────────────

export type ReviewStatus = 'pending' | 'approved' | 'hidden';

export interface PanelReview {
  id: string;
  product_id: string;
  product: string;
  image: string | null;
  name: string;
  email: string;
  rating: number;
  comment: string | null;
  verified: boolean;
  status: ReviewStatus;
  created_at: string;
  updated_at: string;
}

export interface ReviewStats { pending: number; approved: number; hidden: number; avg: number | null }

export interface PanelStoreReview {
  id: string;
  product: string | null;
  image: string | null;
  name: string;
  email: string;
  rating: number;
  comment: string | null;
  tags: StoreTag[];
  status: ReviewStatus;
  created_at: string;
  updated_at: string;
}

export interface ReviewsOverview {
  enabled: boolean;
  email: boolean;
  /** La sección de opiniones de la tienda en la portada. */
  home: boolean;
  can_edit: boolean;
  stats: ReviewStats;
  sent_30d: number;
  items: PanelReview[];
  store_stats: ReviewStats;
  store_items: PanelStoreReview[];
}

const NO_STATS: ReviewStats = { pending: 0, approved: 0, hidden: 0, avg: null };
const withStore = (d: ReviewsOverview): ReviewsOverview => ({
  ...d, home: d.home ?? true, store_stats: d.store_stats ?? NO_STATS, store_items: d.store_items ?? [],
});

export async function loadReviews(tenantId: string): Promise<ReviewsOverview | null> {
  const { data, error } = await rpc.rpc('reviews_overview', { _tenant_id: tenantId });
  if (error) {
    console.error('[reviews]', error.message);
    return null;
  }
  return data ? withStore(data as ReviewsOverview) : null;
}

/** Encender o apagar (null = no cambiar) las reseñas, el correo a quien compró y la sección de la portada. */
export async function saveReviewSettings(tenantId: string, enabled: boolean | null, email: boolean | null, home: boolean | null = null): Promise<ReviewsOverview> {
  const { data, error } = await rpc.rpc('reviews_settings_save', { _tenant_id: tenantId, _enabled: enabled, _email: email, _home: home });
  if (error) throw new Error(error.message);
  storeOff.delete(tenantId);
  window.dispatchEvent(new CustomEvent('toogo:data-updated'));
  return withStore(data as ReviewsOverview);
}

export async function moderateReview(id: string, action: 'approve' | 'hide' | 'delete'): Promise<boolean> {
  const { data, error } = await rpc.rpc('review_moderate', { _id: id, _action: action });
  if (error) throw new Error(error.message);
  return !!data;
}

export async function moderateStoreReview(id: string, action: 'approve' | 'hide' | 'delete'): Promise<boolean> {
  const { data, error } = await rpc.rpc('store_review_moderate', { _id: id, _action: action });
  if (error) throw new Error(error.message);
  // Aprobar la tercera hace que la sección salga (también en el editor visual).
  storeOff.clear();
  window.dispatchEvent(new CustomEvent('toogo:store-reviews-updated'));
  return !!data;
}

/** «hace 3 días», «12 dic 2026». */
export function reviewDate(iso: string, now = Date.now()): string {
  const t = new Date(iso).getTime();
  const days = Math.floor((now - t) / 86_400_000);
  if (days < 1) return 'hoy';
  if (days === 1) return 'ayer';
  if (days < 7) return `hace ${days} días`;
  if (days < 30) {
    const w = Math.floor(days / 7);
    return w === 1 ? 'hace una semana' : `hace ${w} semanas`;
  }
  return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '');
}

// Abrir la tarjeta de reseñas desde Toogi (puede montarse después del aviso).
let focusPending = false;
export function focusReviews() {
  focusPending = true;
  window.dispatchEvent(new CustomEvent('toogo:focus-reviews'));
}
export function takeFocusReviews(): boolean {
  const v = focusPending;
  focusPending = false;
  return v;
}

// ── Toogi ──────────────────────────────────────────────────────────────────

export interface ToogiReviews {
  /** Nuevas en total (de productos y de la tienda). */
  count: number;
  pending: number;
  products: string[];
  /** De esas, las opiniones sobre la tienda. */
  store?: number;
}

/** Las reseñas nuevas por aprobar desde la última vez (la base las marca como dichas). */
export async function toogiReviews(tenantId: string): Promise<ToogiReviews | null> {
  const { data, error } = await rpc.rpc('reviews_toogi', { _tenant_id: tenantId });
  if (error || !data) return null;
  return data as ToogiReviews;
}

const quoted = (s: string) => `«${s}»`;

export function toogiReviewsMessage(t: ToogiReviews): string {
  const store = Math.max(0, t.store ?? 0);
  const prod = Math.max(0, t.count - store);
  const list = t.products.slice(0, 2).map(quoted);
  const rest = t.products.length - list.length;
  const what = list.length === 0 ? ''
    : rest > 0 ? ` de ${list.join(', ')} y ${rest} ${rest === 1 ? 'producto' : 'productos'} más`
      : ` de ${list.join(' y ')}`;
  const shop = store === 1 ? 'una opinión sobre tu tienda' : `${store} opiniones sobre tu tienda`;
  if (prod === 0) {
    return store === 1
      ? 'Te dejaron una opinión nueva sobre tu tienda. No sale en tu portada hasta que la apruebes.'
      : `Te dejaron ${store} opiniones nuevas sobre tu tienda. No salen en tu portada hasta que las apruebes.`;
  }
  const reviews = prod === 1 ? `una reseña nueva${what}` : `${prod} reseñas nuevas${what}`;
  const head = store > 0 ? `Te dejaron ${reviews} y ${shop}.` : `Te dejaron ${reviews}.`;
  const tail = prod + store === 1 ? 'No sale en tu tienda hasta que la apruebes.' : 'No salen en tu tienda hasta que las apruebes.';
  return `${head} ${tail}`;
}
