// Texto de la portada (hero): corto, concreto y que se lea en el celular.
//
// Antes el prompt pedía «MUY corto (máx 3 líneas)» y nadie lo revisaba: salían
// títulos de 8 o 9 palabras («Tus marcas favoritas en la puerta de tu casa»),
// mensajes de 90 letras y frases prohibidas («hecha con amor»). Aquí se pone
// la regla en el prompt y se hace cumplir al guardar: si la IA se pasa, se
// recorta en un punto que se lea natural, nunca a media palabra.

import { BANNED_PHRASES } from './creativeDirection.ts';

export const HERO_TITLE_MAX = 28;   // letras del título, sin contar el salto de línea
export const HERO_TITLE_WORDS = 5;
export const HERO_LINE_MAX = 16;    // letras por renglón que caben en el celular
export const HERO_MESSAGE_MAX = 60;

/** Regla para los prompts (los dos que escriben el texto de la portada). */
export const HERO_COPY_RULES = `TEXTO DE LA PORTADA, corto y preciso:
- Título: de 2 a 4 palabras y máximo ${HERO_TITLE_MAX} letras, en 1 o 2 renglones (usa \\n para cortar). Dice qué vende con palabras concretas, no una lista de adjetivos.
- Mensaje: UNA frase de máximo ${HERO_MESSAGE_MAX} letras con un dato concreto de sus productos.
- Ejemplos de la forma (no los copies): "Café de\\norigen" con "Café en grano y molido para tu cafetera."; "Tenis para\\ncorrer" con "Modelos ligeros para entrenar a diario.".
- Título y mensaje hablan de lo mismo que muestra la foto del banner.`;

// Palabras con las que un texto no puede terminar (quedaría colgado).
const LOOSE = new Set([
  'a', 'al', 'como', 'con', 'de', 'del', 'desde', 'e', 'el', 'en', 'entre', 'hasta', 'la', 'las', 'lo', 'los',
  'mi', 'mis', 'muy', 'más', 'mas', 'o', 'para', 'por', 'que', 'sin', 'sobre', 'su', 'sus', 'tu', 'tus', 'u',
  'un', 'una', 'unas', 'unos', 'y', 'tan', 'cada', 'nuestro', 'nuestra', 'nuestros', 'nuestras',
]);

// Participios que piden complemento («diseñadas…», «hechos…»): tampoco cierran.
const DANGLING = /^(hech|diseñad|pensad|cread|elaborad|seleccionad|inspirad|fabricad|preparad|importad)[oa]s?$/;

const bare = (w: string) => w.toLowerCase().replace(/^[¡¿"'“”«»(]+|[.,;:!?"'“”«»)]+$/g, '');
const isLoose = (w: string) => LOOSE.has(bare(w));
const isDangling = (w: string) => isLoose(w) || DANGLING.test(bare(w));
// Las palabras chicas («de», «en», «tu») no cuentan para el límite de palabras.
const contentWords = (words: string[]) => words.filter((w) => !isLoose(w)).length;
const chars = (words: string[]) => words.join(' ').length;

function firstBanned(text: string): number {
  const low = text.toLowerCase();
  let at = -1;
  for (const p of BANNED_PHRASES) {
    const i = low.indexOf(p);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  return at;
}

/** Quita lo que deja colgado el final: palabras sueltas y signos. */
function tidyEnd(words: string[]): string[] {
  const out = [...words];
  while (out.length) {
    const last = out[out.length - 1].replace(/[,;:—–-]+$/, '');
    if (!last || isDangling(last)) { out.pop(); continue; }
    out[out.length - 1] = last;
    break;
  }
  return out;
}

/** Signos de admiración o pregunta sin pareja fuera. */
function balance(text: string): string {
  let t = text;
  if (t.includes('¡') !== t.includes('!')) t = t.replace(/[¡!]/g, '');
  if (t.includes('¿') !== t.includes('?')) t = t.replace(/[¿?]/g, '');
  return t.trim();
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Título ────────────────────────────────────────────────────────────────────
interface Tok { w: string; line: number }

function titleTokens(raw: string): Tok[] {
  const lines = raw.replace(/\\n/g, '\n').replace(/["“”«»]/g, '').split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return lines.flatMap((l, line) => l.split(' ').map((w) => ({ w, line })));
}

/** Corta antes de la primera frase prohibida. */
function cutBanned(toks: Tok[]): Tok[] {
  const at = firstBanned(toks.map((t) => t.w).join(' '));
  if (at < 0) return toks;
  const out: Tok[] = [];
  let pos = 0;
  for (const t of toks) {
    if (pos + t.w.length > at) break;
    out.push(t);
    pos += t.w.length + 1;
  }
  return out;
}

function fitsTitle(words: string[]): boolean {
  return words.length > 0 && contentWords(words) <= HERO_TITLE_WORDS - 1 && words.length <= HERO_TITLE_WORDS + 2
    && chars(words) <= HERO_TITLE_MAX
    && words.every((w) => w.length <= HERO_LINE_MAX);
}

/** Acomoda en 1 o 2 renglones: respeta los de la IA si caben; si no, parte parejo. */
function layout(toks: Tok[]): string {
  const words = toks.map((t) => t.w);
  const lines = new Map<number, string[]>();
  for (const t of toks) lines.set(t.line, [...(lines.get(t.line) ?? []), t.w]);
  const own = [...lines.values()];
  if (own.length <= 2 && own.every((l) => chars(l) <= HERO_LINE_MAX) && !(own.length === 2 && isLoose(own[0][own[0].length - 1]))) {
    return own.map((l) => l.join(' ')).join('\n');
  }
  if (chars(words) <= 14 || words.length === 1) return words.join(' ');
  let best = '';
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i);
    const b = words.slice(i);
    const score = Math.max(chars(a), chars(b)) + (isLoose(a[a.length - 1]) ? 6 : 0);
    if (score < bestScore) { bestScore = score; best = `${a.join(' ')}\n${b.join(' ')}`; }
  }
  return best;
}

/**
 * Título de la portada que cumple la regla, o null si no queda nada que sirva.
 * Prueba, en orden: el título entero, sus primeros renglones, su primera frase y
 * por último el tramo más largo de palabras que quepa.
 */
export function fitHeroTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const all = cutBanned(titleTokens(raw)).map((t) => ({ ...t, w: t.w.replace(/\.+$/, '') })).filter((t) => t.w);
  if (!all.length) return null;
  const lineCount = Math.max(...all.map((t) => t.line)) + 1;
  const sentenceEnd = all.findIndex((t, i) => i < all.length - 1 && /[.!?]$/.test(t.w));

  const candidates: Tok[][] = [all];
  if (lineCount > 2) candidates.push(all.filter((t) => t.line < 2));
  if (lineCount > 1) candidates.push(all.filter((t) => t.line < 1));
  if (sentenceEnd >= 0) candidates.push(all.slice(0, sentenceEnd + 1));
  for (let n = Math.min(all.length, HERO_TITLE_WORDS + 2); n > 0; n--) candidates.push(all.slice(0, n));

  for (const minWords of [2, 1]) {
    for (const c of candidates) {
      const words = tidyEnd(c.map((t) => t.w));
      if (words.length < minWords || !fitsTitle(words)) continue;
      if (minWords === 1 && words[0].length < 4) continue;
      const text = balance(layout(c.slice(0, words.length).map((t, i) => ({ ...t, w: words[i] }))));
      if (text) return text;
    }
  }
  return null;
}

// ── Mensaje ───────────────────────────────────────────────────────────────────
// Puntos donde una frase se puede cortar y seguir leyéndose bien.
const CLAUSE = /,\s|\s(?:y|e|para|con|que|desde|directo|directos|directas|sin|en)\s|\s[—–-]\s|;\s|:\s/gi;

function finish(text: string): string {
  const t = balance(text.replace(/[\s,;:—–-]+$/, ''));
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function fitsMessage(text: string): boolean {
  return text.split(' ').length >= 3 && text.length <= HERO_MESSAGE_MAX && firstBanned(text) < 0;
}

/**
 * Mensaje de la portada: una frase de máximo HERO_MESSAGE_MAX letras. Si la IA
 * se pasa, se corta en una coma o en un «y», «para», «con»… Si no hay corte que
 * sirva, el de respaldo (p. ej. sus categorías); si tampoco hay, null.
 */
export function fitHeroMessage(raw: unknown, fallback?: string | null): string | null {
  let text = typeof raw === 'string' ? raw.replace(/\\n/g, ' ').replace(/["“”«»]/g, '').replace(/\s+/g, ' ').trim() : '';
  // Una frase prohibida al inicio («Descubre nuestros…») se quita y sigue lo demás.
  for (let guard = 0; guard < 3 && text; guard++) {
    if (firstBanned(text) !== 0) break;
    const low = text.toLowerCase();
    const p = BANNED_PHRASES.filter((b) => low.startsWith(b)).sort((a, b) => b.length - a.length)[0];
    text = capitalize(text.slice(p.length).replace(/^[\s,:;]+/, ''));
  }
  const firstSentence = text.match(/^.+?[.!?](?=\s|$)/)?.[0];
  if (firstSentence && firstSentence.split(' ').length >= 3) text = firstSentence;

  if (text) {
    const cuts = [text.replace(/[.!?]+$/, '').length];
    for (const m of text.matchAll(CLAUSE)) {
      const at = m.index ?? 0;
      // Un «y» que cierra una lista («saludables, deliciosos y…») no es buen corte.
      if (/^\s[ye]\s$/i.test(m[0]) && /,\s*\S+(\s\S+)?$/.test(text.slice(0, at))) continue;
      cuts.push(at);
    }
    for (const at of [...new Set(cuts)].sort((a, b) => b - a)) {
      const words = tidyEnd(text.slice(0, at).split(' '));
      const candidate = finish(words.join(' '));
      if (fitsMessage(candidate)) return candidate;
    }
  }
  if (fallback) {
    const f = finish(fallback.replace(/\s+/g, ' ').trim());
    if (f.length <= HERO_MESSAGE_MAX && firstBanned(f) < 0) return f;
  }
  return null;
}

/** «Bolsas, fragancias y accesorios.» con las categorías que caben. */
export function categoriesLine(categories: unknown): string | null {
  const list = (Array.isArray(categories) ? categories : [])
    .filter((c): c is string => typeof c === 'string' && !!c.trim())
    .map((c) => c.trim().replace(/\.+$/, ''))
    .filter((c) => !/^(general|novedades|ofertas|lo más vendido|destacados|todo|otros)$/i.test(c));
  for (let n = Math.min(3, list.length); n >= 1; n--) {
    const items = list.slice(0, n).map((c, i) => (i === 0 ? capitalize(c) : c.charAt(0).toLowerCase() + c.slice(1)));
    const text = n === 1 ? items[0] : `${items.slice(0, -1).join(', ')} y ${items[n - 1]}`;
    if (text.length + 1 <= HERO_MESSAGE_MAX && (n > 1 || text.split(' ').length >= 3)) return `${text}.`;
  }
  return null;
}

/** Título de respaldo: su primera categoría, o el nombre de la tienda. */
export function fallbackTitle(categories: unknown, storeName: string): string {
  const first = Array.isArray(categories) ? categories.find((c) => typeof c === 'string' && c.trim()) : null;
  return fitHeroTitle(first ?? '') ?? fitHeroTitle(storeName) ?? (storeName.trim().slice(0, HERO_TITLE_MAX) || 'Bienvenido');
}

/** Título y mensaje listos para guardar: siempre cumplen la regla. */
export function fitHeroCopy(input: { title: unknown; message: unknown; categories?: unknown; storeName?: string }): { title: string; message: string } {
  const categories = input.categories ?? [];
  const title = fitHeroTitle(input.title) ?? fallbackTitle(categories, input.storeName ?? '');
  const message = fitHeroMessage(input.message, categoriesLine(categories)) ?? '';
  return { title, message };
}
