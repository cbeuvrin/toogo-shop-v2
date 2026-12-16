// ¿Esta página es una tienda (lo que ve el cliente de un vendedor)?
// Misma regla que el script de <head> en index.html, que pone la clase
// .tg-store para que la primera pantalla de carga no lleve la marca TOOGO.
const APP_HOST = /^(www\.)?toogo\.store$|^localhost$|^127\.0\.0\.1$|\.vercel\.app$|\.lovable(project\.com|\.app)$/;

export const isStorefront = (loc: Pick<Location, 'hostname' | 'pathname'> = window.location): boolean => {
  if (/^\/(admin|dashboard)(\/|$)/.test(loc.pathname)) return false;
  return !APP_HOST.test(loc.hostname) || /^\/tienda(\/|$)/.test(loc.pathname);
};
