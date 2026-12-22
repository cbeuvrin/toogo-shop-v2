// Director creativo del Estudio (/crear): brief de marca + direcciones creativas.
//
// Lo llaman visitantes sin cuenta (paso Diseño) con la llave anon, así que limita
// origen, largo de los datos y peticiones por IP. Una llamada de texto a Gemini
// Flash (~$0.005). Si algo falla, el Estudio usa su motor local de siempre.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { buildDirectionsPrompt, sanitizeDirections, type DirectionInput } from '../_shared/designDirections.ts';
import { parseLooseJson } from '../_shared/quickSetupPrompt.ts';

const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?toogo\.store$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const corsFor = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.some((r) => r.test(origin)) ? origin : 'https://www.toogo.store',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Vary': 'Origin',
});

// 3 propuestas al llegar a Diseño + algunos «otro diseño»: 12 por IP cada 10 min.
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 12;
const hits = new Map<string, number[]>();
const rateLimited = (ip: string) => {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_MAX;
};

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const ids = (v: unknown) => (Array.isArray(v) ? v.slice(0, 12).map((x) => clean(x, 30).replace(/[^a-z_]/g, '')).filter(Boolean) : []);

async function askGemini(prompt: string): Promise<unknown> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${Deno.env.get('GOOGLE_AI_API_KEY')}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.9, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 1024 } },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.find((p: any) => typeof p.text === 'string')?.text;
  if (!text) throw new Error('Gemini sin texto');
  return parseLooseJson(text.trim().replace(/^```json\s*/i, '').replace(/```\s*$/i, ''));
}

serve(async (req) => {
  const cors = corsFor(req.headers.get('origin'));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

  const ip = (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'unknown').split(',')[0].trim();
  if (rateLimited(ip)) return json({ error: 'rate' }, 429);

  try {
    const body = await req.json().catch(() => ({}));
    const input: DirectionInput = {
      idea: clean(body.idea, 400),
      storeName: clean(body.storeName, 60),
      style: clean(body.style, 30) || null,
      productTitles: Array.isArray(body.productTitles) ? body.productTitles.slice(0, 20).map((t: unknown) => clean(t, 80)).filter(Boolean) : [],
      logoColors: Array.isArray(body.logoColors) ? body.logoColors.slice(0, 3).filter((c: unknown) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) : [],
      exclude: ids(body.exclude),
      excludeTemplates: ids(body.excludeTemplates),
      avoidColors: Array.isArray(body.avoidColors) ? body.avoidColors.slice(0, 8).filter((c: unknown) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) : [],
      count: body.count === 1 ? 1 : 3,
    };
    if (input.idea.length < 3 || !input.storeName) return json({ error: 'faltan datos' }, 400);

    const started = Date.now();
    let out = { brief: null as unknown, directions: [] as unknown[] };
    for (let attempt = 0; attempt < 2 && out.directions.length === 0; attempt++) {
      try {
        out = sanitizeDirections(await askGemini(buildDirectionsPrompt(input)), input.exclude, input.excludeTemplates, input.avoidColors);
      } catch (e) {
        console.warn(`[studio-directions] intento ${attempt + 1}:`, String(e).slice(0, 200));
      }
    }
    console.log(`[studio-directions] ${out.directions.length}/${input.count} direcciones en ${Date.now() - started} ms`);
    if (out.directions.length === 0) return json({ error: 'sin direcciones' }, 502);
    return json(out);
  } catch (e) {
    console.error('[studio-directions]', e);
    return json({ error: 'error' }, 500);
  }
});
