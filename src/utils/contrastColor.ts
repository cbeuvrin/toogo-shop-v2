// Decide whether a background hex color is "light" (so text on it should be dark).
// Used so footer text auto-adapts to the footer background the store owner picks —
// e.g. a white footer gets dark text instead of staying invisible white-on-white.
export function isLightBg(hex?: string | null): boolean {
  if (!hex || typeof hex !== 'string') return false;
  let c = hex.trim().replace('#', '');
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  // Perceived luminance (0–255). >160 ≈ light background.
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
}

// Readable footer text colors derived from the footer background.
export function footerTextColors(footerBgHex?: string | null) {
  const light = isLightBg(footerBgHex);
  return {
    light,
    text: light ? '#18181b' : '#ffffff',        // main text
    muted: light ? '#52525b' : '#a1a1aa',       // secondary/muted text
    border: light ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.15)',
  };
}

// Contraste WCAG entre dos colores hex (1 a 21).
const hexRgb = (hex: string): [number, number, number] | null => {
  let c = hex.trim().replace('#', '');
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(c)) return null;
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
};
const relLum = ([r, g, b]: [number, number, number]) => {
  const ch = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};
export function contrastRatio(a: string, b: string): number {
  const ra = hexRgb(a), rb = hexRgb(b);
  if (!ra || !rb) return 21;
  const [l1, l2] = [relLum(ra), relLum(rb)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// El mismo color, aclarado (fondo oscuro) u oscurecido (fondo claro) lo justo
// para que se lea sobre `bg`. Si ya se lee, se queda igual.
export function readableOn(fg: string, bg: string, min = 4.5): string {
  const f = hexRgb(fg), b = hexRgb(bg);
  if (!f || !b || contrastRatio(fg, bg) >= min) return fg;
  const target = relLum(b) < 0.4 ? 255 : 0;
  for (let t = 0.05; t <= 1; t += 0.05) {
    const mixed = f.map((v) => Math.round(v + (target - v) * t));
    const hex = '#' + mixed.map((v) => v.toString(16).padStart(2, '0')).join('');
    if (contrastRatio(hex, bg) >= min) return hex;
  }
  return target ? '#FFFFFF' : '#000000';
}
