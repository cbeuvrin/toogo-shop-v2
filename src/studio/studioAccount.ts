import { supabase } from '@/integrations/supabase/client';

// Registro del Estudio: los MISMOS pasos que OnboardingModal (código por correo
// → signUp → login → confirmación automática si hace falta), sin el modal.

async function fnError(e: any): Promise<string> {
  try {
    const body = await e?.context?.json?.();
    if (body?.error) return String(body.error);
  } catch { /* sin body JSON */ }
  return e?.message || 'Algo salió mal. Intenta de nuevo.';
}

// Cada cuenta puede ser dueña de una sola tienda (la base no deja un segundo
// rol de dueño): se avisa en cuanto escriben el correo, no al final.
export const ONE_STORE_MSG = 'Cada cuenta puede tener una sola tienda: usa otro correo para crear esta.';

export interface EmailStatus { exists: boolean; hasStore: boolean }

export async function emailStatus(email: string): Promise<EmailStatus> {
  const { data, error } = await supabase.functions.invoke('check-email-exists', { body: { email } });
  if (error) return { exists: false, hasStore: false }; // igual que el onboarding: ante error, se asume disponible
  return { exists: !!data?.exists, hasStore: !!data?.has_store };
}

/** La tienda de la que ya es dueña esta cuenta (host o null), o null si no tiene. */
export async function ownStore(userId: string): Promise<{ host: string | null } | null> {
  const { data } = await supabase
    .from('user_roles')
    .select('tenant_id')
    .eq('user_id', userId)
    .eq('role', 'tenant_admin')
    .limit(1);
  const tenantId = (data as { tenant_id: string | null }[] | null)?.[0]?.tenant_id;
  if (!tenantId) return null;
  const { data: t } = await supabase.from('tenants').select('primary_host').eq('id', tenantId).maybeSingle();
  return { host: (t as { primary_host?: string } | null)?.primary_host ?? null };
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return null;
  return error.message.toLowerCase().includes('invalid')
    ? 'La contraseña no coincide con ese correo.'
    : error.message;
}

export async function sendCode(email: string): Promise<string | null> {
  const { error } = await supabase.functions.invoke('send-verification-code', { body: { email } });
  return error ? await fnError(error) : null;
}

interface SignUpData {
  email: string;
  password: string;
  phone: string; // con lada, ej. +525512345678
  code: string;
}

/** Verifica el código, crea la cuenta y deja la sesión iniciada. Devuelve un error legible o null. */
export async function verifyAndSignUp({ email, password, phone, code }: SignUpData): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('verify-code', { body: { email, code } });
  if (error || !data?.success) return data?.error || 'El código es incorrecto o ya expiró.';

  const { error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { username: email, phone, country: 'México', state: '' } },
  });
  if (signUpError && !signUpError.message.includes('already registered')) return signUpError.message;

  const loginError = await supabase.auth.signInWithPassword({ email, password }).then((r) => r.error);
  if (!loginError) return null;

  // Proyecto con "confirmar correo" activo: el código ya probó que el correo es
  // suyo, así que se confirma con la función que valida usuario + contraseña.
  if (loginError.message.toLowerCase().includes('confirm')) {
    const { data: c, error: cErr } = await supabase.functions.invoke('admin-confirm-user', { body: { email, password } });
    if (cErr || !c?.success) return c?.error || 'No pude confirmar tu correo automáticamente.';
    const retry = await supabase.auth.signInWithPassword({ email, password });
    return retry.error ? retry.error.message : null;
  }
  return loginError.message;
}

export async function subdomainAvailable(subdomain: string): Promise<boolean | null> {
  if (subdomain.length < 3) return null;
  const { data, error } = await supabase.functions.invoke('check-subdomain-availability', { body: { subdomain } });
  if (error) return null;
  return !!data?.available;
}

/**
 * Guarda el WhatsApp en la cuenta (quien entró con Google no lo trae). Deja
 * también los mismos datos que pone el registro con correo, si faltan.
 */
export async function savePhone(phone: string): Promise<string | null> {
  const { data: who } = await supabase.auth.getUser();
  const meta = who.user?.user_metadata ?? {};
  const { error } = await supabase.auth.updateUser({
    data: {
      phone,
      ...(meta.username ? {} : { username: who.user?.email ?? '' }),
      ...(meta.country ? {} : { country: 'México', state: '' }),
    },
  });
  return error ? 'No pude guardar tu WhatsApp. Intenta de nuevo.' : null;
}
