// Environment constants
export const DEMO_STORE_ID = import.meta.env.VITE_DEMO_STORE_ID || '2d62ded6-0745-4ced-abdb-30b7b82e5686';

// Supabase configuration
export const SUPABASE_CONFIG = {
  url: import.meta.env.VITE_SUPABASE_URL || 'https://herqxhfmsstbteahhxpr.supabase.co',
  anonKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhlcnF4aGZtc3N0YnRlYWhoeHByIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTY5NjY0MjQsImV4cCI6MjA3MjU0MjQyNH0.3JMO6wjI7PhuWdIwWTzoWbJQcvJIWNCQMUSBsKx6klw'
};

// Google Analytics 4 - Centralized tracking for all tenants
export const GA4_MEASUREMENT_ID = 'G-XVVVECQHV9';
export const GA4_PROPERTY_ID = '507500067';

// Google (entrar con Google). El Client ID es público: Google lo muestra en
// cada inicio de sesión. Se puede cambiar por entorno con VITE_GOOGLE_CLIENT_ID.
export const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID || '290927585843-v62uo1kg1p040rojtt1j2p8ljbese0fk.apps.googleusercontent.com';

// Facebook Pixel - Platform-wide tracking
// El ID sale de VITE_FB_PIXEL_ID (vacío o sin definir = este valor). Para
// apagar el píxel en un entorno sin tocar código: VITE_FB_PIXEL_ID=off.
const FB_PIXEL_ID_FALLBACK = '1036124668611769';
const fbPixelEnv = (import.meta.env.VITE_FB_PIXEL_ID || '').trim();
export const FACEBOOK_PIXEL_ID = ['off', '0', 'false'].includes(fbPixelEnv.toLowerCase())
  ? ''
  : fbPixelEnv || FB_PIXEL_ID_FALLBACK;

// Únicos hostnames donde corre el píxel de plataforma (allowlist). Fuera de
// aquí (previews de Vercel, Lovable, localhost, tiendas de clientes) no se
// carga ni manda nada.
export const PLATFORM_PIXEL_HOSTS: readonly string[] = ['toogo.store', 'www.toogo.store'];

// Entornos que no son producción (blocklist). La usa el píxel del panel
// (platformPixel.ts), que no puede ir con allowlist porque el panel vive en
// el subdominio o dominio propio de cada tienda.
const NON_PRODUCTION_HOSTS: readonly string[] = ['localhost', '127.0.0.1'];
const NON_PRODUCTION_HOST_SUFFIXES: readonly string[] = [
  '.vercel.app',
  '.lovable.dev',
  '.lovableproject.com',
  '.lovable.app',
  // Dominio de pruebas propio: también cubre pruebatoogo.info a secas.
  '.pruebatoogo.info',
  '.local',
];

export const isNonProductionHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase();
  return (
    NON_PRODUCTION_HOSTS.includes(host) ||
    NON_PRODUCTION_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) || host === suffix.slice(1))
  );
};