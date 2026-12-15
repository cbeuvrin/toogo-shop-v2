import { TOOGO_BLUE } from './dashboardDesign';

// El panel se pinta con el color principal del tema de Toogo (--primary, ver
// src/styles/toogo-theme.css): bg-primary, text-primary, bg-primary/10…
// Si en el Estudio eligieron otro color para el panel (negro o el de su
// marca), aquí solo se cambia esa variable.
export const ACCENT_CLASS = 'tg-app';

// "#RRGGBB" -> "H S% L%", el formato de las variables del tema
function hslVar(hex: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

// Luminancia relativa: con colores de marca claros (amarillo, menta…) el texto
// encima va oscuro para que se lea.
function isLight(hex: string): boolean {
  const n = parseInt(hex.replace('#', ''), 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.45;
}

export const DashboardAccentStyle = ({ color }: { color: string }) => {
  if (!color || color.toUpperCase() === TOOGO_BLUE) return null;
  const hsl = hslVar(color);
  if (!hsl) return null;
  const fg = isLight(color) ? '0 0% 7%' : '0 0% 100%';
  return <style>{`html:has(.tg-app){--primary:${hsl};--ring:${hsl};--primary-foreground:${fg};}`}</style>;
};
