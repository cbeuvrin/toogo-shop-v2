// Empleados de una tienda: roles, qué parte del panel ve cada uno y la llamada
// a la función store-staff. Los permisos de verdad los pone la base
// (staff_can); aquí solo se decide qué secciones mostrar.
import { supabase } from '@/integrations/supabase/client';

export type StaffRole = 'admin' | 'ventas' | 'catalogo';
/** Lo que la persona con sesión es en la tienda que está viendo. */
export type StoreAccess = 'superadmin' | 'owner' | StaffRole;

export const STAFF_ROLES: Record<StaffRole, { label: string; description: string }> = {
  admin: {
    label: 'Administrador',
    description: 'Puede manejar casi toda la tienda: productos, pedidos, diseño, envíos y cupones. No ve el plan, los cobros, los dominios ni los usuarios.',
  },
  ventas: {
    label: 'Ventas',
    description: 'Ve y atiende los pedidos de la tienda.',
  },
  catalogo: {
    label: 'Catálogo',
    description: 'Sube y edita productos, categorías, variantes y existencias.',
  },
};

export const isStaffRole = (r: unknown): r is StaffRole => r === 'admin' || r === 'ventas' || r === 'catalogo';

export const accessLabel = (a: StoreAccess | null | undefined): string | null => {
  if (!a) return null;
  if (a === 'superadmin') return 'Super Admin';
  if (a === 'owner') return 'Dueño';
  return STAFF_ROLES[a].label;
};

/** Secciones principales del panel y quién las ve. */
const SECTIONS: Record<string, StoreAccess[]> = {
  'mi-perfil': ['superadmin', 'owner', 'admin'],
  'editor-visual': ['superadmin', 'owner', 'admin'],
  'compartir': ['superadmin', 'owner', 'admin'],
  'productos': ['superadmin', 'owner', 'admin', 'catalogo'],
  'ordenes': ['superadmin', 'owner', 'admin', 'ventas'],
  'pagos': ['superadmin', 'owner'],
  'envios': ['superadmin', 'owner', 'admin'],
  'analytics': ['superadmin', 'owner', 'admin'],
};

/** Sub-pestañas de «Mi Perfil» y quién las ve. */
const PROFILE_TABS: Record<string, StoreAccess[]> = {
  'mis-datos': ['superadmin', 'owner'],
  'usuarios': ['superadmin', 'owner'],
  'mi-plan': ['superadmin', 'owner'],
  'mis-dominios': ['superadmin', 'owner'],
  'cupones': ['superadmin', 'owner', 'admin'],
  'whatsapp-bot': ['superadmin', 'owner'],
  'legal': ['superadmin', 'owner', 'admin'],
};

// Sin dato (mientras carga o un caso raro) se ve como dueño: así el panel de
// siempre no cambia. Un empleado siempre llega con su rol.
export const canSeeSection = (a: StoreAccess | null | undefined, section: string) =>
  (SECTIONS[section] ?? []).includes(a ?? 'owner');
export const canSeeProfileTab = (a: StoreAccess | null | undefined, tab: string) =>
  (PROFILE_TABS[tab] ?? []).includes(a ?? 'owner');

/** Sección con la que abre el panel. */
export const homeSection = (a: StoreAccess | null | undefined) =>
  a === 'ventas' ? 'ordenes' : a === 'catalogo' || a === 'admin' ? 'productos' : 'mi-perfil';

/** Borra lo que el panel guarda de los roles para que se lean de nuevo. */
export function clearRoleCache(userId: string) {
  try {
    localStorage.removeItem(`user-role-${userId}`);
    localStorage.removeItem(`user-role-timestamp-${userId}`);
    localStorage.removeItem(`user_role_${userId}`);
  } catch {
    /* sin localStorage */
  }
}

export interface StaffStore {
  tenant_id: string;
  name: string;
  plan: string;
  primary_host: string | null;
  role: StaffRole;
  activa: boolean;
}

// Las funciones y la tabla nuevas aún no están en los tipos generados de Supabase.
type RpcClient = {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};

/** Tiendas donde la persona con sesión es empleado (activa = la tienda tiene plan pagado). */
export async function myStaffStores(): Promise<StaffStore[]> {
  const { data, error } = await (supabase as unknown as RpcClient).rpc('my_staff_stores');
  if (error) {
    // Antes de publicar la base, la función no existe: nadie es empleado.
    console.warn('[staff] my_staff_stores', error.message);
    return [];
  }
  return ((data as StaffStore[] | null) ?? []).filter((s) => isStaffRole(s.role));
}

export interface StaffResult {
  ok: boolean;
  error?: string;
  code?: string;
  [key: string]: unknown;
}

/** Llama a store-staff y siempre devuelve el JSON (también cuando falla). */
export async function callStaff(body: Record<string, unknown>): Promise<StaffResult> {
  const { data: { session } } = await supabase.auth.getSession();
  const anon = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
  const url = `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/store-staff`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anon,
        Authorization: `Bearer ${session?.access_token ?? anon}`,
      },
      body: JSON.stringify(body),
    });
    const out = (await res.json().catch(() => null)) as StaffResult | null;
    if (out && typeof out.ok === 'boolean') return out;
    return { ok: false, error: 'No pude conectar. Revisa tu internet e intenta de nuevo.', code: 'network' };
  } catch {
    return { ok: false, error: 'No pude conectar. Revisa tu internet e intenta de nuevo.', code: 'network' };
  }
}

/** Marca que el empleado anda en el panel (la base lo guarda cada 5 minutos como mucho). */
export async function staffTouch(tenantId: string) {
  const { error } = await (supabase as unknown as RpcClient).rpc('staff_touch', { _tenant_id: tenantId });
  if (error) console.warn('[staff] staff_touch', error.message);
}

// ── Historial de actividad ─────────────────────────────────────────────────

export interface ActivityEntry {
  id: number;
  user_id: string | null;
  email: string;
  /** owner | soporte | admin | ventas | catalogo */
  role: string | null;
  via: 'panel' | 'toogi' | string;
  action: string;
  entity_id: string | null;
  title: string;
  created_at: string;
  updated_at: string;
}

export const ACTIVITY_PAGE = 100;

type Query = {
  select: (c: string) => Query;
  eq: (k: string, v: string) => Query;
  order: (k: string, o: { ascending: boolean }) => Query;
  range: (a: number, b: number) => Promise<{ data: unknown; error: { message: string } | null }>;
};
type FromClient = { from: (t: string) => Query };

/** Lo que hizo el equipo, lo más nuevo primero. Solo el dueño puede leerlo. */
export async function loadStaffActivity(tenantId: string, opts: { email?: string; offset?: number } = {}) {
  let q = (supabase as unknown as FromClient).from('staff_activity')
    .select('id, user_id, email, role, via, action, entity_id, title, created_at, updated_at')
    .eq('tenant_id', tenantId);
  if (opts.email) q = q.eq('email', opts.email);
  const from = opts.offset ?? 0;
  const { data, error } = await q
    .order('updated_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + ACTIVITY_PAGE - 1);
  if (error) throw new Error(error.message);
  return (data as ActivityEntry[] | null) ?? [];
}

export const activityRoleLabel = (role: string | null) =>
  role === 'soporte' ? 'Soporte Toogo' : role === 'owner' ? 'Dueño' : isStaffRole(role) ? STAFF_ROLES[role].label : '';

/** «hace 5 minutos», «hace 3 horas», «ayer», «hace 4 días» o la fecha. */
export function timeAgo(iso: string, now = Date.now()) {
  const mins = Math.floor((now - Date.parse(iso)) / 60_000);
  if (mins < 2) return 'hace un momento';
  if (mins < 60) return `hace ${mins} minutos`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours === 1 ? 'hace una hora' : `hace ${hours} horas`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ayer';
  if (days < 30) return `hace ${days} días`;
  return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
}
