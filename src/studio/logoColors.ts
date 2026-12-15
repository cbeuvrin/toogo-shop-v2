// Saca los 2 colores dominantes de un logo (en el navegador, sin IA): reduce la
// imagen a 64×64, agrupa colores parecidos e ignora transparentes, blancos,
// negros y grises (casi siempre son fondo o texto, no la marca).
export async function extractLogoColors(dataUrl: string): Promise<string[]> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max > 235 && min > 225) continue; // blanco
    if (max < 28) continue;               // negro
    if (max - min < 18) continue;          // gris
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const cur = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    buckets.set(key, { n: cur.n + 1, r: cur.r + r, g: cur.g + g, b: cur.b + b });
  }

  const ranked = [...buckets.values()]
    .sort((x, y) => y.n - x.n)
    .map(({ n, r, g, b }) => [Math.round(r / n), Math.round(g / n), Math.round(b / n)] as const);

  const out: (readonly [number, number, number])[] = [];
  for (const c of ranked) {
    if (out.every((o) => Math.abs(o[0] - c[0]) + Math.abs(o[1] - c[1]) + Math.abs(o[2] - c[2]) > 90)) out.push(c);
    if (out.length === 2) break;
  }
  return out.map((c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase());
}
