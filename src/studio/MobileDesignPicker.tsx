import { useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { HERO_FONT_OPTIONS } from '@/lib/heroFonts';
import { ALL_TEMPLATES, FONTS, PALETTES, TEMPLATE_HINTS, isDarkPalette, paletteIdFor, templateLabel, type Palette } from './designEngine';
import { ScaledBox } from './ScaledBox';
import { usePreviewFrame } from './PreviewCanvas';
import { PRIMARY_BTN } from './ChatUI';
import type { AnyPreviewPayload } from './mockStore';
import type { DesignProposal } from './types';

// Celular: el diseño se elige en el mismo teléfono de la vista previa. Flechas a
// los lados para cambiar de diseño y, arriba (donde en escritorio va Tienda /
// Tu panel), colores, letra y los sugeridos. En escritorio sigue la tarjeta de
// siempre (DesignsWidget).

// La tienda dentro de un marco de celular, escalada al espacio que haya.
export const PhoneFrame = ({ payload }: { payload: AnyPreviewPayload }) => {
  const { frame, push } = usePreviewFrame(payload);
  return (
    <ScaledBox width={390} height={844}>
      <div className="h-full w-full overflow-hidden rounded-[44px] border-[10px] border-gray-900 bg-white shadow-2xl">
        <iframe ref={frame} src="/crear/preview" title="Vista previa de tu tienda" className="h-full w-full" onLoad={push} />
      </div>
    </ScaledBox>
  );
};

type Tab = 'colores' | 'letra' | 'sugeridos';

const swatch = (primary: string, secondary: string) => ({ background: `linear-gradient(135deg, ${primary} 50%, ${secondary} 50%)` });

export const MobileDesignPicker = ({
  payload,
  bases,
  selected,
  current,
  onSelect,
  onTemplate,
  onPalette,
  onCustomColor,
  onFont,
  onConfirm,
  aiLoading = false,
}: {
  payload: AnyPreviewPayload;
  bases: DesignProposal[];
  selected: number;
  current: DesignProposal;
  onSelect: (i: number) => void;
  onTemplate: (templateId: string) => void;
  onPalette: (p: Palette) => void;
  onCustomColor: (hex: string) => void;
  onFont: (token: string) => void;
  onConfirm: () => void;
  aiLoading?: boolean;
}) => {
  const [tab, setTab] = useState<Tab>('colores');
  const colorRef = useRef<HTMLInputElement>(null);
  const tplIdx = Math.max(0, ALL_TEMPLATES.indexOf(current.templateId));
  const go = (d: number) => onTemplate(ALL_TEMPLATES[(tplIdx + d + ALL_TEMPLATES.length) % ALL_TEMPLATES.length]);
  const paletteId = paletteIdFor(current);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'colores', label: 'Colores' },
    { id: 'letra', label: 'Letra' },
    ...(bases.length || aiLoading ? [{ id: 'sugeridos' as const, label: 'Sugeridos' }] : []),
  ];
  const tabClass = (on: boolean) =>
    `rounded-full px-4 py-1.5 text-xs font-medium transition ${on ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'}`;
  const arrow = 'absolute top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white text-gray-800 shadow-md ring-1 ring-black/5 active:scale-95';

  return (
    <div className="flex h-full flex-col">
      {/* Arriba: colores, letra y sugeridos */}
      <div className="shrink-0">
        <div className="mx-auto flex w-fit rounded-full bg-gray-200/70 p-1">
          {tabs.map((t) => (
            <button key={t.id} className={tabClass(tab === t.id)} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="scrollbar-hide mt-2 flex h-12 items-center gap-2 overflow-x-auto px-4">
          {tab === 'colores' && (
            <>
              {PALETTES.map((o) => {
                const on = paletteId === o.id;
                return (
                  <button
                    key={o.id}
                    title={o.name}
                    aria-label={o.name}
                    onClick={() => onPalette(o.palette)}
                    className={`relative h-8 w-8 shrink-0 rounded-full ring-2 ring-offset-1 transition ${on ? 'ring-gray-900' : 'ring-transparent'}`}
                    style={{ ...swatch(o.palette.primary, o.palette.secondary), boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.08)' }}
                  >
                    {isDarkPalette(o.palette) && <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-gray-900 ring-1 ring-white" />}
                    {on && <Check className="absolute inset-0 m-auto h-4 w-4 text-white drop-shadow" strokeWidth={3} />}
                  </button>
                );
              })}
              <button
                onClick={() => colorRef.current?.click()}
                aria-label="Elegir mi color"
                className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-dashed ${
                  paletteId === null ? 'border-gray-900 text-white' : 'border-gray-400 text-gray-600'
                }`}
                style={paletteId === null ? { backgroundColor: current.colors.primary } : undefined}
              >
                <Plus className="h-4 w-4" />
              </button>
              <input
                ref={colorRef}
                type="color"
                className="sr-only"
                value={current.colors.primary.toLowerCase()}
                onChange={(e) => onCustomColor(e.target.value)}
                aria-label="Color propio"
              />
            </>
          )}

          {tab === 'letra' &&
            FONTS.map((f) => {
              const css = HERO_FONT_OPTIONS.find((o) => o.value === f.token)?.css;
              const on = current.heroTitleFont === f.token;
              return (
                <button
                  key={f.token}
                  onClick={() => onFont(f.token)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-left transition ${
                    on ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-800'
                  }`}
                >
                  <span className="block text-base leading-none" style={{ fontFamily: css }}>Aa</span>
                  <span className="block text-[10px] opacity-70">{f.label}</span>
                </button>
              );
            })}

          {tab === 'sugeridos' &&
            (bases.length ? (
              bases.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => onSelect(i)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${
                    selected === i ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-800'
                  }`}
                >
                  <span className="h-3.5 w-3.5 rounded-full ring-1 ring-black/10" style={swatch(p.colors.primary, p.colors.secondary)} />
                  {p.name}
                </button>
              ))
            ) : (
              <p className="mx-auto text-xs text-gray-400">Toogi está pensando direcciones para tu marca…</p>
            ))}
        </div>
      </div>

      {/* El celular, con flechas a los lados para cambiar de diseño */}
      <div className="relative min-h-0 flex-1 px-12 py-1">
        <PhoneFrame payload={payload} />
        <button onClick={() => go(-1)} aria-label="Diseño anterior" className={`${arrow} left-2`}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button onClick={() => go(1)} aria-label="Siguiente diseño" className={`${arrow} right-2`}>
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* Abajo: qué diseño es y confirmar */}
      <div className="shrink-0 px-4 pt-2 text-center" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        <p className="text-sm font-semibold leading-tight text-gray-900">{templateLabel(current.templateId)}</p>
        <p className="mb-2 truncate text-[11px] text-gray-500">
          {tplIdx + 1} de {ALL_TEMPLATES.length}
          {TEMPLATE_HINTS[current.templateId] ? ` · ${TEMPLATE_HINTS[current.templateId]}` : ''}
        </p>
        <button onClick={onConfirm} className={PRIMARY_BTN}>Me quedo con este diseño</button>
      </div>
    </div>
  );
};

// Lo que queda en la plática del celular en el paso Diseño: el diseño elegido y
// confirmar. Para cambiarlo se abre el celular con el botón azul de arriba.
export const MobileDesignCard = ({
  current,
  rationale,
  logoNote,
  aiLoading = false,
  onConfirm,
}: {
  current: DesignProposal;
  rationale: string | null;
  logoNote: string | null;
  aiLoading?: boolean;
  onConfirm: () => void;
}) => (
  <div className="space-y-3">
    <div>
      <p className="text-xs font-medium text-gray-500">Tu diseño</p>
      <p className="text-sm font-semibold text-gray-900">
        {templateLabel(current.templateId)}
        <span className="font-normal text-gray-500"> · {current.name}</span>
      </p>
      {rationale ? (
        <p className="mt-1 text-xs leading-relaxed text-gray-500">{rationale}</p>
      ) : aiLoading ? (
        <p className="mt-1 text-xs text-gray-400">Toogi está pensando direcciones para tu marca…</p>
      ) : null}
      {logoNote && <p className="mt-1 text-xs text-gray-400">{logoNote}</p>}
    </div>
    <button onClick={onConfirm} className={PRIMARY_BTN}>Me quedo con este diseño</button>
  </div>
);
