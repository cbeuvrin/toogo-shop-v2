import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { GOOGLE_CLIENT_ID } from '@/lib/constants';
import { canUseGoogleButtonHere, signInWithGoogle } from '@/lib/googleAuth';

// «Continuar con Google».
//
// En toogo.store va el botón oficial de Google (Google Identity Services):
// Google entrega un token en la misma página y Supabase lo canjea
// (signInWithIdToken). Así la ventana de Google dice «toogo.store» y no la
// dirección de Supabase, que sin un dominio propio en Supabase (plan de pago)
// se ve poco confiable.
//
// Donde ese botón no se puede (subdominios de tiendas) o si el script de
// Google no carga, queda el botón de texto con la redirección de siempre.

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    google?: any;
  }
}

const GSI_SRC = 'https://accounts.google.com/gsi/client';
let gsiPromise: Promise<any> | null = null;

function loadGsi(): Promise<any> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GSI_SRC;
      s.async = true;
      s.onload = () => (window.google?.accounts?.id ? resolve(window.google) : reject(new Error('gsi')));
      s.onerror = () => reject(new Error('gsi'));
      document.head.appendChild(s);
      setTimeout(() => reject(new Error('gsi-timeout')), 8000);
    }).catch((e) => {
      gsiPromise = null; // que el siguiente intento lo vuelva a cargar
      throw e;
    });
  }
  return gsiPromise;
}

// Google firma el nonce ya hasheado; Supabase recibe el original y compara.
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return { raw, hashed };
}

interface Props {
  /** Ya con la sesión iniciada (botón oficial; con la redirección la página se va). */
  onSignedIn: (user: User) => void;
  onError: (message: string) => void;
  /** A dónde regresar si se usa la redirección. */
  redirectTo: string;
  /** Antes de la redirección (p. ej. guardar el logo del Estudio). */
  onBeforeRedirect?: () => void;
  disabled?: boolean;
  /** Clases del botón de texto (redirección), para que combine con la página. */
  fallbackClassName?: string;
}

export const GoogleSignInButton = ({ onSignedIn, onError, redirectTo, onBeforeRedirect, disabled, fallbackClassName }: Props) => {
  const holder = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'cargando' | 'oficial' | 'redireccion'>(() =>
    canUseGoogleButtonHere() ? 'cargando' : 'redireccion',
  );
  const [redirecting, setRedirecting] = useState(false);
  const [working, setWorking] = useState(false);
  // Las funciones más recientes, sin volver a pintar el botón de Google.
  const cb = useRef({ onSignedIn, onError });
  cb.current = { onSignedIn, onError };

  useEffect(() => {
    if (mode === 'redireccion') return;
    let alive = true;
    (async () => {
      try {
        const [google, nonce] = await Promise.all([loadGsi(), makeNonce()]);
        if (!alive || !holder.current) return;
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: nonce.hashed,
          ux_mode: 'popup',
          auto_select: false,
          cancel_on_tap_outside: true,
          callback: async (resp: { credential?: string }) => {
            if (!resp?.credential) return;
            setWorking(true);
            const { data, error } = await supabase.auth.signInWithIdToken({
              provider: 'google',
              token: resp.credential,
              nonce: nonce.raw,
            });
            setWorking(false);
            if (error || !data.user) cb.current.onError('No pude entrar con Google. Intenta de nuevo.');
            else cb.current.onSignedIn(data.user);
          },
        });
        const width = Math.min(400, Math.max(200, Math.round(holder.current.getBoundingClientRect().width)));
        google.accounts.id.renderButton(holder.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'center',
          locale: 'es',
          width,
        });
        setMode('oficial');
      } catch {
        if (alive) setMode('redireccion');
      }
    })();
    return () => {
      alive = false;
    };
    // Una vez por montaje: el nonce va ligado al botón pintado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const redirect = async () => {
    setRedirecting(true);
    onBeforeRedirect?.();
    const err = await signInWithGoogle(redirectTo);
    if (err) {
      setRedirecting(false);
      onError(err);
    }
  };

  if (mode === 'redireccion') {
    return (
      <Button
        type="button"
        variant="outline"
        className={fallbackClassName ?? 'w-full'}
        disabled={disabled || redirecting}
        onClick={redirect}
      >
        {redirecting ? 'Abriendo Google...' : 'Continuar con Google'}
      </Button>
    );
  }

  return (
    <div className={`relative flex min-h-[44px] w-full justify-center ${disabled || working ? 'pointer-events-none opacity-60' : ''}`}>
      <div ref={holder} className="flex w-full justify-center" />
      {working && <span className="absolute inset-0 flex items-center justify-center rounded-md bg-white/90 text-sm text-gray-600">Entrando…</span>}
    </div>
  );
};
