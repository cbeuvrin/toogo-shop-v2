import { supabase } from '@/integrations/supabase/client';
import type { StudioBrief } from './types';

// Toogi contesta dudas en medio del Estudio (función studio-toogi). La
// entrevista sigue siendo por pasos; esto solo entra cuando el vendedor
// pregunta algo o escribe algo que el paso no entiende.

export type ToogiAction = 'none' | 'idea' | 'goto' | 'estilo' | 'logo' | 'productos' | 'cobros' | 'tweak' | 'panel';

export interface ToogiAnswer {
  reply: string;
  action: ToogiAction;
  value: string;
}

// ¿Es una duda? Signos de interrogación o un arranque típico de pregunta.
// Se revisa ANTES que las respuestas de cada paso: «¿Mercado Pago cobra
// comisión?» lleva «mercado» pero no es elegir Mercado Pago.
const QUESTION_START =
  /^(y\s+)?(qu[eé]|c[oó]mo|cu[aá]nt[oa]s?|cu[aá]l(es)?|cu[aá]ndo|d[oó]nde|por\s*qu[eé]|para\s+qu[eé]|puedo|se\s+puede|hay|tiene[ns]?|tengo\s+que|necesito|debo|me\s+cobran|cobran|incluye|aceptan?|sirve|funciona|oye|una\s+pregunta|tengo\s+una\s+duda|duda)\b/i;

export const isQuestion = (text: string) => /[?¿]/.test(text) || QUESTION_START.test(text.trim());

// Tope por sesión: después de tantas dudas se sigue con las tarjetas.
export const MAX_QUESTIONS_PER_SESSION = 30;

export async function askStudioToogi(params: {
  message: string;
  step: string;
  done: string[];
  brief: StudioBrief;
  history: { from: 'toogi' | 'user'; text: string }[];
}): Promise<ToogiAnswer> {
  const { brief } = params;
  const { data, error } = await supabase.functions.invoke('studio-toogi', {
    body: {
      message: params.message,
      step: params.step,
      done: params.done,
      // Sin el logo en base64 ni la paleta: solo lo que Toogi necesita saber.
      brief: {
        idea: brief.idea,
        storeName: brief.storeName,
        subdomain: brief.subdomain,
        style: brief.style,
        paletteName: brief.paletteName,
        logoChoice: brief.logoChoice,
        productsChoice: brief.productsChoice ?? null,
        productsCount: brief.products?.length ?? 0,
        payments: brief.payments,
      },
      history: params.history.slice(-8),
    },
  });
  // 429/503 traen una respuesta amable en el cuerpo; se muestra tal cual.
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const body = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null;
    if (body?.reply) return { reply: String(body.reply), action: 'none', value: '' };
    throw error;
  }
  if (!data?.reply) throw new Error('Toogi no contestó');
  return { reply: String(data.reply), action: (data.action ?? 'none') as ToogiAction, value: String(data.value ?? '') };
}
