import { supabase } from '@/integrations/supabase/client';
import { isNonProductionHost } from '@/lib/constants';

// Embudo del Estudio (ver la migración 20261224110000_studio_funnel.sql): anota,
// una sola vez por navegador, cada paso al que llega una persona, de la portada
// a la tienda creada. Anónimo: un número al azar guardado en este navegador.
// Nunca espera ni falla: si algo sale mal, simplemente no se anota.

export type FunnelEvent =
  | 'portada' | 'estudio' | 'nombre' | 'estilo' | 'logo' | 'productos'
  | 'cobros' | 'diseno' | 'cuenta' | 'creando' | 'tienda_creada';

const SESSION_KEY = 'toogo:embudo';
// El navegador del equipo no cuenta (lo marca el panel de admin).
export const TEAM_KEY = 'toogo:equipo';
// Si alguien vuelve después de 30 días sin pasar por aquí, cuenta como visita nueva.
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

type Session = { id: string; at: number; sent: string[] };

// La función nueva aún no está en los tipos generados de Supabase.
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: unknown }> };
const rpc = supabase as unknown as RpcClient;

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });

function session(): Session {
  const now = Date.now();
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') as Session | null;
    if (s?.id && now - s.at < MAX_AGE_MS) return { ...s, at: now, sent: s.sent ?? [] };
  } catch { /* se empieza otra */ }
  return { id: newId(), at: now, sent: [] };
}

export function logFunnel(event: FunnelEvent, tenantId?: string) {
  try {
    if (typeof window === 'undefined' || isNonProductionHost(window.location.hostname)) return;
    if (localStorage.getItem(TEAM_KEY)) return;
    const s = session();
    const already = s.sent.includes(event);
    if (!already) s.sent.push(event);
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    if (already) return;
    const device = window.matchMedia?.('(max-width: 767px)').matches ? 'movil' : 'pc';
    rpc.rpc('studio_funnel_log', { p_session: s.id, p_event: event, p_device: device, p_tenant: tenantId ?? null })
      .then(undefined, () => { /* sin anotar: no pasa nada */ });
  } catch { /* sin anotar: no pasa nada */ }
}

/** El panel de admin marca este navegador como del equipo: sus visitas no cuentan. */
export function markTeamBrowser() {
  try {
    localStorage.setItem(TEAM_KEY, '1');
  } catch { /* sin espacio: no pasa nada */ }
}
