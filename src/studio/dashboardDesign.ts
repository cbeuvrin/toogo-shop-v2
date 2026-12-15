import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { DashboardAccent, DashboardDesign } from './types';

// Diseño del panel elegido en el Estudio. Se guarda en visual_editor_data
// (element_type libre, sin migración): dashboard / prefs.

// Azul de Toogi: el color del panel por defecto (antes era morado, #7C3AED).
export const TOOGO_BLUE = '#2671DE';

export interface StoredDashboardDesign extends DashboardDesign {
  accentColor: string; // ya resuelto a hex
}

export function accentHex(accent: DashboardAccent, brandColor: string): string {
  if (accent === 'negro') return '#111827';
  if (accent === 'marca') return brandColor;
  return TOOGO_BLUE;
}

// Las preferencias guardadas antes del cambio traen el morado ya resuelto en
// accentColor: "toogo" siempre es el azul actual.
function normalize(d: StoredDashboardDesign): StoredDashboardDesign {
  if (d.accent === 'toogo' || !d.accentColor) {
    return { ...d, accentColor: TOOGO_BLUE };
  }
  return d;
}

export async function saveDashboardDesign(tenantId: string, d: DashboardDesign, brandColor: string) {
  const data: StoredDashboardDesign = { ...d, accentColor: accentHex(d.accent, brandColor) };
  const { error } = await supabase.from('visual_editor_data').upsert(
    { tenant_id: tenantId, element_type: 'dashboard', element_id: 'prefs', data: data as any },
    { onConflict: 'tenant_id,element_type,element_id' },
  );
  if (error) console.error('[Estudio] saveDashboardDesign:', error);
}

/**
 * Diseño del panel de la tienda actual. Sin preferencia guardada el panel se
 * ve como siempre (clásico, azul de Toogi) — salvo que venga del Estudio (?studio=1).
 */
export function useDashboardDesign(tenantId: string | null | undefined) {
  const fromStudio = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('studio');
  const [design, setDesign] = useState<StoredDashboardDesign | null>(
    fromStudio ? { layout: 'toogi-lado', accent: 'toogo', accentColor: TOOGO_BLUE } : null,
  );

  useEffect(() => {
    if (!tenantId) return;
    let alive = true;
    supabase
      .from('visual_editor_data')
      .select('data')
      .eq('tenant_id', tenantId)
      .eq('element_type', 'dashboard')
      .eq('element_id', 'prefs')
      .maybeSingle()
      .then(({ data }) => {
        if (alive && data?.data) setDesign(normalize(data.data as unknown as StoredDashboardDesign));
      });
    return () => { alive = false; };
  }, [tenantId]);

  const update = async (patch: Partial<StoredDashboardDesign>) => {
    if (!tenantId) return;
    const next = normalize({ ...(design ?? { layout: 'clasico', accent: 'toogo', accentColor: TOOGO_BLUE }), ...patch } as StoredDashboardDesign);
    setDesign(next);
    await supabase.from('visual_editor_data').upsert(
      { tenant_id: tenantId, element_type: 'dashboard', element_id: 'prefs', data: next as any },
      { onConflict: 'tenant_id,element_type,element_id' },
    );
  };

  return { design, update };
}
