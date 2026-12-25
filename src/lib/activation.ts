import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

// Activación: del registro a la primera venta. La base calcula el estado real
// de la tienda (get_activation_state) y el siguiente paso; aquí solo se lee y
// se guarda lo que elige el vendedor (record_activation). Quien lo dice es
// Toogi, en el chat del panel; la pestaña Compartir usa la misma liga.

export type ActivationStep = 'product' | 'reviews' | 'sales' | 'whatsapp' | 'delivery' | 'share' | 'first_sale';
export type SalesPref = 'whatsapp' | 'mercadopago' | 'ambos';
export type DeliveryPref = 'domicilio' | 'acordar' | 'servicio';

export interface ActivationState {
  tenant_id: string;
  store_name: string | null;
  store_url: string | null;
  /** El paso que toca sugerir (sin hacer y sin «ahora no»). */
  next: ActivationStep | null;
  /** Ya se le mostró: no vuelve a salir solo. */
  next_shown: boolean;
  /** El primer paso sin hacer, aunque lo haya visto o descartado (para «¿qué me falta?»). */
  current: ActivationStep | null;
  /** Quien mira es el dueño o su equipo (no soporte viendo la tienda). */
  viewer_member: boolean;
  activated: boolean;
  done: Record<ActivationStep, boolean>;
  dismissed: Partial<Record<ActivationStep, string>>;
  prefs: { sales: SalesPref | null; delivery: DeliveryPref | null; reviews?: 'si' | 'no' | null };
  /** ¿La tienda tiene las reseñas encendidas? */
  reviews?: { enabled: boolean };
  product: { real: number; needs_photo: number; examples: number; variant: 'new' | 'photo' };
  sales: { whatsapp: boolean; mercadopago: boolean; paypal: boolean };
  whatsapp: { verified: boolean; pending: boolean; first_message: boolean };
  orders: { real: number; first_id: string | null };
}

type Action =
  | { action: 'shown'; value: ActivationStep }
  | { action: 'dismiss'; value: Exclude<ActivationStep, 'first_sale'> }
  | { action: 'sales_pref'; value: SalesPref }
  | { action: 'delivery_pref'; value: DeliveryPref }
  | { action: 'reviews'; value: 'si' | 'no' }
  | { action: 'shared'; value: 'whatsapp' | 'facebook' | 'copy' | 'native' }
  | { action: 'first_sale_seen'; value?: undefined };

// Las funciones nuevas aún no están en los tipos generados de Supabase.
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
const rpc = supabase as unknown as RpcClient;

// Pasos de la tarjeta, en el orden en que suelen salir (para «paso N de 7»).
export const ACTIVATION_ORDER: ActivationStep[] = ['product', 'reviews', 'sales', 'whatsapp', 'delivery', 'share', 'first_sale'];

// --- Estado compartido por tienda -------------------------------------------

const cache = new Map<string, ActivationState | null>();
const inflight = new Map<string, Promise<ActivationState | null>>();
const listeners = new Map<string, Set<(s: ActivationState | null) => void>>();

const publish = (tenantId: string, s: ActivationState | null) => {
  cache.set(tenantId, s);
  listeners.get(tenantId)?.forEach((fn) => fn(s));
};

export function refreshActivation(tenantId: string): Promise<ActivationState | null> {
  const running = inflight.get(tenantId);
  if (running) return running;
  const p = rpc
    .rpc('get_activation_state', { p_tenant_id: tenantId })
    .then(({ data, error }) => {
      // Si la función no existe o falla, no se muestra nada: el panel sigue igual.
      const s = error ? null : ((data as ActivationState | null) ?? null);
      publish(tenantId, s);
      return s;
    })
    .catch(() => {
      publish(tenantId, null);
      return null;
    })
    .finally(() => inflight.delete(tenantId));
  inflight.set(tenantId, p);
  return p;
}

export async function recordActivation(tenantId: string, a: Action): Promise<ActivationState | null> {
  const { data, error } = await rpc.rpc('record_activation', {
    p_tenant_id: tenantId,
    p_action: a.action,
    p_value: a.value ?? null,
  });
  if (error) {
    console.error('[activation]', error.message);
    return cache.get(tenantId) ?? null;
  }
  const s = (data as ActivationState | null) ?? null;
  publish(tenantId, s);
  return s;
}

export function useActivation(tenantId: string | null | undefined) {
  const [state, setState] = useState<ActivationState | null>(() => (tenantId ? cache.get(tenantId) ?? null : null));

  useEffect(() => {
    if (!tenantId) return;
    setState(cache.get(tenantId) ?? null);
    const set = listeners.get(tenantId) ?? new Set();
    set.add(setState);
    listeners.set(tenantId, set);
    void refreshActivation(tenantId);
    // Lo que cambie en el panel o con Toogi, y al volver a la pestaña.
    const again = () => void refreshActivation(tenantId);
    const onVisible = () => { if (document.visibilityState === 'visible') again(); };
    window.addEventListener('toogo:data-updated', again);
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      set.delete(setState);
      window.removeEventListener('toogo:data-updated', again);
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [tenantId]);

  return state;
}

// Cada paso lo dice Toogi una sola vez (en el chat del panel). Sus botones
// siguen ahí esa visita; en la siguiente ya no vuelve a salir solo, salvo que
// lo pida («¿Qué me falta para vender?»).
const visitKey = (tenantId: string) => `toogo-activation-visit:${tenantId}`;

type Visit = { shown: string[]; paused?: boolean };
const readVisit = (tenantId: string): Visit => {
  try {
    const v = JSON.parse(sessionStorage.getItem(visitKey(tenantId)) || 'null');
    return v && Array.isArray(v.shown) ? v : { shown: [] };
  } catch { return { shown: [] }; }
};
const writeVisit = (tenantId: string, v: Visit) => {
  try { sessionStorage.setItem(visitKey(tenantId), JSON.stringify(v)); } catch { /* sin sessionStorage */ }
};

/** El paso que se muestra solo ahora, o null. */
export function proactiveStep(tenantId: string, s: ActivationState | null): ActivationStep | null {
  if (!s?.next || !s.viewer_member) return null;
  const visit = readVisit(tenantId);
  // Dijo «Ahora no» en esta visita: nada más por hoy (la primera venta sí se avisa).
  if (visit.paused && s.next !== 'first_sale') return null;
  if (!s.next_shown || visit.shown.includes(s.next)) return s.next;
  return null;
}

/** ¿Toogi ya lo dijo en esta visita? */
export const shownThisVisit = (tenantId: string, step: ActivationStep) => readVisit(tenantId).shown.includes(step);

/** Anota que ya se le mostró el paso (una vez por tienda, no por aparato). */
export function markShown(tenantId: string, s: ActivationState, step: ActivationStep) {
  const visit = readVisit(tenantId);
  if (!visit.shown.includes(step)) writeVisit(tenantId, { ...visit, shown: [...visit.shown, step] });
  if (s.viewer_member && !(s.next === step && s.next_shown)) void recordActivation(tenantId, { action: 'shown', value: step });
}

/** «Ahora no»: el paso no vuelve solo y Toogi no sugiere nada más esta visita. */
export function pauseActivation(tenantId: string) {
  writeVisit(tenantId, { ...readVisit(tenantId), paused: true });
}

// --- Acciones del panel -----------------------------------------------------

export const openPanel = (section: string) =>
  window.dispatchEvent(new CustomEvent('toogo:open-panel', { detail: section }));

// Lo que manda Toogi junto con la foto, según el paso.
export const PHOTO_SEND = {
  new: 'Quiero publicar este producto. Arma tú la ficha con la foto.',
  photo: 'Esta es la foto real de uno de mis productos. Dime de cuál es y cámbiala por la de muestra.',
} as const;

// --- Compartir --------------------------------------------------------------

export const shareText = (name: string | null | undefined, url: string) =>
  `${name ? `Conoce ${name}` : 'Conoce mi tienda'}: ${url}`;

export const whatsappShareUrl = (name: string | null | undefined, url: string) =>
  `https://wa.me/?text=${encodeURIComponent(shareText(name, url))}`;

export const facebookShareUrl = (url: string) =>
  `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Navegadores sin permiso de portapapeles
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  }
}
