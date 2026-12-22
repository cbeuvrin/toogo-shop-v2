// Analítica del paso Diseño del Estudio, sin datos personales: qué se sugirió,
// qué eligió el vendedor y cuántos ajustes pidió. Viaja con ai-quick-setup y se
// guarda en su registro (whatsapp_logs, event_type ai_quick_setup).
export interface StudioDesignMeta {
  business_kind: string;
  style: string | null;
  suggested: string[];
  chosen_index: number;
  final_template: string;
  final_palette: string;
  final_font: string | null;
  /** Ajustes rápidos (más claro, otro diseño…) por tipo. */
  tweaks: Record<string, number>;
  /** Cambios a mano en la tarjeta (diseño, paleta, color propio, letra). */
  manual: Record<string, number>;
}

export const bump = (o: Record<string, number>, k: string) => {
  o[k] = (o[k] ?? 0) + 1;
};
