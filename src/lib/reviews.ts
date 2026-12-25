// Reseñas de productos (todos los planes). El vendedor las enciende o apaga;
// encendidas, cualquiera califica desde la ficha del producto (la misma en
// todos los diseños) y a quien compró le llega un correo para calificar. Nada
// sale en la tienda hasta que el vendedor lo aprueba. Ver la migración
// 20261225120000_resenas_productos.sql.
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
}

/** La liga del correo «¿Qué te pareció tu compra?». null si no existe o ya venció. */
export async function loadReviewRequest(tenantId: string, token: string): Promise<ReviewRequest | null> {
  const { data, error } = await rpc.rpc('review_request_load', { p_tenant_id: tenantId, p_token: token });
  if (error || !data) return null;
  const d = data as Partial<ReviewRequest>;
  return { enabled: !!d.enabled, store: d.store ?? '', name: d.name ?? null, items: (d.items ?? []) as RequestItem[] };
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

export interface ReviewsOverview {
  enabled: boolean;
  email: boolean;
  can_edit: boolean;
  stats: { pending: number; approved: number; hidden: number; avg: number | null };
  sent_30d: number;
  items: PanelReview[];
}

export async function loadReviews(tenantId: string): Promise<ReviewsOverview | null> {
  const { data, error } = await rpc.rpc('reviews_overview', { _tenant_id: tenantId });
  if (error) {
    console.error('[reviews]', error.message);
    return null;
  }
  return (data as ReviewsOverview | null) ?? null;
}

/** Encender o apagar las reseñas (null = no cambiar) y el correo a quien compró. */
export async function saveReviewSettings(tenantId: string, enabled: boolean | null, email: boolean | null): Promise<ReviewsOverview> {
  const { data, error } = await rpc.rpc('reviews_settings_save', { _tenant_id: tenantId, _enabled: enabled, _email: email });
  if (error) throw new Error(error.message);
  window.dispatchEvent(new CustomEvent('toogo:data-updated'));
  return data as ReviewsOverview;
}

export async function moderateReview(id: string, action: 'approve' | 'hide' | 'delete'): Promise<boolean> {
  const { data, error } = await rpc.rpc('review_moderate', { _id: id, _action: action });
  if (error) throw new Error(error.message);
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
  count: number;
  pending: number;
  products: string[];
}

/** Las reseñas nuevas por aprobar desde la última vez (la base las marca como dichas). */
export async function toogiReviews(tenantId: string): Promise<ToogiReviews | null> {
  const { data, error } = await rpc.rpc('reviews_toogi', { _tenant_id: tenantId });
  if (error || !data) return null;
  return data as ToogiReviews;
}

const quoted = (s: string) => `«${s}»`;

export function toogiReviewsMessage(t: ToogiReviews): string {
  const list = t.products.slice(0, 2).map(quoted);
  const rest = t.products.length - list.length;
  const what = list.length === 0 ? ''
    : rest > 0 ? ` de ${list.join(', ')} y ${rest} ${rest === 1 ? 'producto' : 'productos'} más`
      : ` de ${list.join(' y ')}`;
  const head = t.count === 1 ? `Te dejaron una reseña nueva${what}.` : `Te dejaron ${t.count} reseñas nuevas${what}.`;
  const tail = t.count === 1 ? 'No sale en tu tienda hasta que la apruebes.' : 'No salen en tu tienda hasta que las apruebes.';
  return `${head} ${tail}`;
}
