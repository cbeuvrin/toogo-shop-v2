import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { SUPABASE_CONFIG } from './constants';

// Entrar o registrarse con Google (Supabase Auth, proveedor "google").
//
// El botón solo aparece cuando Google está encendido en Supabase
// (Authentication → Providers): así el código puede estar en producción
// antes de configurar las credenciales, sin un botón que falle.
//
// Supabase liga solo la cuenta de Google con una cuenta de correo existente
// si el correo es el mismo, así que quien ya se registró con correo puede
// entrar con Google a la misma cuenta.

let enabledPromise: Promise<boolean> | null = null;
let enabledCache: boolean | null = null;

/** ¿Está encendido el proveedor de Google en Supabase? (una consulta por visita) */
export function isGoogleAuthEnabled(): Promise<boolean> {
  if (!enabledPromise) {
    enabledPromise = fetch(`${SUPABASE_CONFIG.url}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_CONFIG.anonKey },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !!d?.external?.google)
      .catch(() => false)
      .then((ok) => (enabledCache = ok));
  }
  return enabledPromise;
}

/**
 * Hosts donde Google puede regresar a la persona: Supabase solo redirige a
 * direcciones de su lista (Authentication → URL Configuration), y ahí van
 * toogo.store y *.toogo.store. Los dominios propios de las tiendas no.
 */
export function canUseGoogleHere(hostname = window.location.hostname): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'toogo.store' ||
    host.endsWith('.toogo.store') ||
    host === 'localhost' ||
    host === '127.0.0.1'
  );
}

/**
 * Hosts con el botón oficial de Google (Google Identity Services): la persona
 * no sale de la página y Google muestra «toogo.store» en vez de la dirección
 * de Supabase. Cada origen tiene que estar dado de alta en Google Cloud
 * («Orígenes autorizados de JavaScript», sin comodines), por eso los
 * subdominios de las tiendas siguen con la redirección.
 */
export function canUseGoogleButtonHere(hostname = window.location.hostname): boolean {
  const host = hostname.toLowerCase();
  return host === 'toogo.store' || host === 'www.toogo.store' || host === 'localhost' || host === '127.0.0.1';
}

/** true cuando hay que mostrar el botón de Google en esta página. */
export function useGoogleAuthAvailable(): boolean {
  // Si ya se consultó (p. ej. el Estudio lo pide al abrir), el primer render ya
  // sabe la respuesta y el formulario no enfoca el correo por un instante.
  const [available, setAvailable] = useState(() => !!enabledCache && canUseGoogleHere());
  useEffect(() => {
    if (!canUseGoogleHere()) return;
    let alive = true;
    isGoogleAuthEnabled().then((ok) => alive && setAvailable(ok));
    return () => {
      alive = false;
    };
  }, []);
  return available;
}

/**
 * Manda a la persona a Google; al terminar regresa a `redirectTo` con la
 * sesión iniciada. Devuelve un error legible o null (si sale bien, la página
 * ya se fue a Google).
 */
export async function signInWithGoogle(redirectTo: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, queryParams: { prompt: 'select_account' } },
  });
  return error ? 'No pude abrir Google. Intenta de nuevo.' : null;
}
