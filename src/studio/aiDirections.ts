import { supabase } from '@/integrations/supabase/client';
import { styleById } from './designEngine';
import type { DesignProposal, StudioBrief } from './types';

// Direcciones creativas de la IA (función studio-directions). El Estudio las pide
// en segundo plano desde el paso Cobros; si llegan, reemplazan a las 3 propuestas
// del motor local, y si fallan o tardan se quedan las de siempre.

export interface CreativeLogo { mark: string; layout: string; concept: string; typography: string; reason: string }
export interface CreativePhoto { setting: string; lighting: string; mood: string; composition: string; banner_scene: string }
export interface BrandBrief { audience: string; personality: string[]; positioning: string; tone: string }

interface ApiDirection {
  direction: string;
  directionLabel: string;
  name: string;
  rationale: string;
  templateId: string;
  font: string;
  colors: { primary: string; secondary: string; background: string; navbar: string };
  heroTitleColor: string;
  heroTitle: string;
  heroMessage: string;
  logo: CreativeLogo;
  photo: CreativePhoto;
}

const TIMEOUT_MS = 30_000;

/** Lo que define las direcciones: si cambia, hay que pedirlas otra vez. */
export const directionsKey = (b: StudioBrief) =>
  JSON.stringify([b.idea.trim(), b.storeName, b.style, b.logoColors, (b.products ?? []).map((p) => p.title)]);

export async function fetchDirections(
  b: StudioBrief,
  opts: { count: 1 | 3; exclude?: string[]; excludeTemplates?: string[]; avoidColors?: string[] },
): Promise<{ brief: BrandBrief; directions: ApiDirection[] } | null> {
  try {
    const call = supabase.functions.invoke('studio-directions', {
      body: {
        idea: b.idea,
        storeName: b.storeName,
        style: b.style ? styleById(b.style).label : null,
        productTitles: b.productsChoice === 'lista' ? (b.products ?? []).map((p) => p.title) : [],
        logoColors: b.logoColors,
        exclude: opts.exclude ?? [],
        excludeTemplates: opts.excludeTemplates ?? [],
        avoidColors: opts.avoidColors ?? [],
        count: opts.count,
      },
    });
    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), TIMEOUT_MS));
    const res = await Promise.race([call, timeout]);
    if (!res || res.error || !Array.isArray(res.data?.directions) || res.data.directions.length === 0) return null;
    return res.data;
  } catch {
    return null;
  }
}

/**
 * Propuesta del Estudio a partir de una dirección. Productos, categorías y
 * barra de anuncio salen de la propuesta local (`base`), que ya sabe el giro y
 * la forma de cobro.
 */
export function directionToProposal(d: ApiDirection, brief: BrandBrief, base: DesignProposal): DesignProposal {
  return {
    ...base,
    id: `ia-${d.direction}-${d.templateId}`,
    name: d.name,
    rationale: d.rationale,
    templateId: d.templateId,
    colors: d.colors,
    heroTitleFont: d.font,
    heroTitleColor: d.heroTitleColor,
    heroTitle: d.heroTitle,
    heroMessage: d.heroMessage,
    source: 'ia',
    direction: d.direction,
    directionLabel: d.directionLabel,
    creative: { brand: brief, logo: d.logo, photo: d.photo },
  };
}
