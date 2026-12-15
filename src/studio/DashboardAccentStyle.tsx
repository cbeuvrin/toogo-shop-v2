import { mixColors } from './designEngine';
import { TOOGO_PURPLE } from './dashboardDesign';

// El dashboard usa clases fijas de Tailwind (bg-purple-600, text-purple-700…).
// Para el "color del panel" elegido en el Estudio se re-pintan esas clases
// dentro de .toogo-accent, sin tocar cada componente.
export const ACCENT_CLASS = 'toogo-accent';

export const DashboardAccentStyle = ({ color }: { color: string }) => {
  if (!color || color.toUpperCase() === TOOGO_PURPLE) return null;
  const dark = mixColors(color, '#000000', 0.15);
  const light = mixColors(color, '#FFFFFF', 0.92);
  const light2 = mixColors(color, '#FFFFFF', 0.85);
  const border = mixColors(color, '#FFFFFF', 0.7);
  const s = `.${ACCENT_CLASS}`;
  const css = `
${s} .bg-purple-600, ${s} .data-\\[state\\=active\\]\\:bg-purple-600[data-state=active] { background-color: ${color} !important; }
${s} .hover\\:bg-purple-700:hover { background-color: ${dark} !important; }
${s} .text-purple-600, ${s} .text-purple-700 { color: ${color} !important; }
${s} .bg-purple-50, ${s} .bg-\\[\\#F5F0FA\\] { background-color: ${light} !important; }
${s} .hover\\:bg-purple-100:hover { background-color: ${light2} !important; }
${s} .border-purple-200 { border-color: ${border} !important; }
${s} .border-b-purple-600 { border-bottom-color: ${color} !important; }
`;
  return <style>{css}</style>;
};
