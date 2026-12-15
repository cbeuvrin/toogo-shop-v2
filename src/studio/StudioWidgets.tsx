import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Crown, Leaf, Loader2, Minus, Newspaper, Plus, Smile, Zap, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TEMPLATES } from '@/lib/templatesCatalog';
import { HERO_FONT_OPTIONS } from '@/lib/heroFonts';
import { ALL_TEMPLATES, FONTS, PALETTES, STYLES, TEMPLATE_HINTS, isDarkPalette, paletteFromColor, paletteIdFor, suggestNames, templateLabel, toSubdomain, type Palette, type PaletteOption } from './designEngine';
import { RESERVED_SUBDOMAINS } from './studioCreate';
import { subdomainAvailable } from './studioAccount';
import { DashboardMock } from './DashboardMock';
import { ScaledBox } from './ScaledBox';
import { accentHex } from './dashboardDesign';
import { PRIMARY_BTN } from './ChatUI';
import type { DashboardDesign, DesignProposal, LogoChoice, PaymentsChoice, StyleId } from './types';

// Las "respuestas rápidas" que aparecen debajo de cada pregunta de Toogi.

// Tarjeta seleccionable (estilo, diseño, panel): borde oscuro cuando está elegida.
const CARD = 'rounded-xl border transition';
const CARD_ON = 'border-gray-900 ring-2 ring-gray-900/10';
const CARD_OFF = 'border-gray-200 bg-white hover:border-gray-400';

export const Chip = ({ children, onClick, active = false }: { children: React.ReactNode; onClick: () => void; active?: boolean }) => (
  <button
    onClick={onClick}
    className={`rounded-full border px-3 py-1.5 text-sm transition ${
      active ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-800 hover:border-gray-400'
    }`}
  >
    {children}
  </button>
);

// ── Nombre + dirección ────────────────────────────────────────────────────────
export const NameWidget = ({
  idea,
  initial,
  onDone,
}: {
  idea: string;
  initial: string;
  onDone: (name: string, subdomain: string) => void;
}) => {
  const [name, setName] = useState(initial);
  const [sub, setSub] = useState(toSubdomain(initial));
  const [editedSub, setEditedSub] = useState(false);
  const [status, setStatus] = useState<'idle' | 'checking' | 'ok' | 'taken' | 'invalid'>('idle');

  useEffect(() => {
    if (!editedSub) setSub(toSubdomain(name));
  }, [name, editedSub]);

  useEffect(() => {
    if (sub.length < 3 || RESERVED_SUBDOMAINS.has(sub)) {
      setStatus(sub ? 'invalid' : 'idle');
      return;
    }
    setStatus('checking');
    const t = setTimeout(async () => {
      const ok = await subdomainAvailable(sub);
      setStatus(ok === null ? 'idle' : ok ? 'ok' : 'taken');
    }, 450);
    return () => clearTimeout(t);
  }, [sub]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {suggestNames(idea).map((s) => (
          <Chip key={s} onClick={() => setName(s)} active={name === s}>{s}</Chip>
        ))}
      </div>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre de tu tienda" maxLength={40} autoFocus />
      <div className="flex items-center gap-1 rounded-lg bg-gray-50 px-3 py-2 text-sm">
        <input
          value={sub}
          onChange={(e) => { setEditedSub(true); setSub(toSubdomain(e.target.value)); }}
          className="min-w-0 flex-1 bg-transparent font-medium text-gray-900 outline-none"
          aria-label="Dirección de tu tienda"
        />
        <span className="text-gray-500">.toogo.store</span>
      </div>
      <p className="text-xs">
        {status === 'checking' && <span className="text-gray-500">Revisando si está libre…</span>}
        {status === 'ok' && <span className="text-green-700">✓ Disponible</span>}
        {status === 'taken' && <span className="text-red-600">Esa dirección ya la usa otra tienda. Prueba otra.</span>}
        {status === 'invalid' && <span className="text-red-600">Usa al menos 3 letras o números.</span>}
      </p>
      <Button
        className={PRIMARY_BTN}
        disabled={!name.trim() || status !== 'ok'}
        onClick={() => onDone(name.trim(), sub)}
      >
        Continuar
      </Button>
    </div>
  );
};

// ── Estilo ────────────────────────────────────────────────────────────────────
const STYLE_ICONS: Record<StyleId, LucideIcon> = {
  minimalista: Minus, elegante: Crown, divertido: Smile, natural: Leaf, atrevido: Zap, editorial: Newspaper,
};
export const StyleWidget = ({ suggested, current, onPick }: { suggested: StyleId; current: StyleId | null; onPick: (s: StyleId) => void }) => (
  <div className="grid grid-cols-2 gap-2">
    {STYLES.map((s) => (
      <button
        key={s.id}
        onClick={() => onPick(s.id)}
        className={`relative ${CARD} p-3 text-left ${current === s.id ? CARD_ON : CARD_OFF}`}
      >
        {s.id === suggested && (
          <span className="absolute right-2 top-2 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">Sugerido</span>
        )}
        {/* Estilo ≠ color: icono y muestra de letra en neutro, sin paletas. */}
        <div className="mb-2 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-gray-800">
            {(() => { const Icon = STYLE_ICONS[s.id]; return <Icon className="h-4 w-4" />; })()}
          </span>
          <span className="text-xl leading-none text-gray-900" style={{ fontFamily: HERO_FONT_OPTIONS.find((f) => f.value === s.fonts[0])?.css }}>Aa</span>
        </div>
        <p className="text-sm font-semibold">{s.label}</p>
        <p className="text-[11px] leading-tight text-gray-500">{s.hint}</p>
      </button>
    ))}
  </div>
);

// ── Color de la marca ─────────────────────────────────────────────────────────
export const ColorWidget = ({
  style,
  value,
  onPick,
  onDone,
  onSkip,
}: {
  style: StyleId | null;
  value: Palette | null;
  /** Se ve en vivo al tocar un color. */
  onPick: (palette: Palette, name: string) => void;
  onDone: () => void;
  onSkip: () => void;
}) => {
  const colorRef = useRef<HTMLInputElement>(null);
  const light = PALETTES.filter((o) => !isDarkPalette(o.palette));
  const ofStyle = light.filter((o) => o.id.startsWith(`${style}-`));
  const rest = light.filter((o) => !o.id.startsWith(`${style}-`));
  const isOn = (pal: Palette) => !!value && value.primary.toUpperCase() === pal.primary.toUpperCase();
  const custom = !!value && !light.some((o) => isOn(o.palette));
  const swatch = (o: PaletteOption, big = false) => (
    <button
      key={o.id}
      title={o.name}
      aria-label={o.name}
      onClick={() => onPick(o.palette, o.name)}
      className={`relative rounded-full ring-2 ring-offset-1 transition hover:scale-110 ${big ? 'h-9 w-9' : 'h-8 w-8'} ${isOn(o.palette) ? 'ring-gray-900' : 'ring-transparent'}`}
      style={{ background: `linear-gradient(135deg, ${o.palette.primary} 50%, ${o.palette.secondary} 50%)`, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.08)' }}
    >
      {isOn(o.palette) && <Check className="absolute inset-0 m-auto h-4 w-4 text-white drop-shadow" strokeWidth={3} />}
    </button>
  );
  return (
    <div className="space-y-3">
      {ofStyle.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-gray-500">Van con tu estilo</p>
          <div className="flex flex-wrap gap-2">{ofStyle.map((o) => swatch(o, true))}</div>
        </div>
      )}
      <div>
        <p className="mb-1.5 text-xs font-medium text-gray-500">Más colores</p>
        <div className="flex flex-wrap gap-2">
          {rest.map((o) => swatch(o))}
          <button
            onClick={() => colorRef.current?.click()}
            title="Mi color"
            aria-label="Elegir mi color"
            className={`flex h-8 w-8 items-center justify-center rounded-full border border-dashed transition hover:border-gray-900 ${
              custom ? 'border-gray-900 text-white' : 'border-gray-400 text-gray-600'
            }`}
            style={custom ? { backgroundColor: value!.primary } : undefined}
          >
            <Plus className="h-4 w-4" />
          </button>
          <input
            ref={colorRef}
            type="color"
            className="sr-only"
            value={(value?.primary ?? '#7c3aed').toLowerCase()}
            onChange={(e) => onPick(paletteFromColor(e.target.value), 'Tu color')}
            aria-label="Color propio"
          />
        </div>
        <p className="mt-1.5 text-[11px] text-gray-400">Toca uno y míralo en vivo · con + eliges el tuyo exacto</p>
      </div>
      <Button className={PRIMARY_BTN} disabled={!value} onClick={onDone}>
        Me gusta este color
      </Button>
      <button className="w-full text-center text-xs text-gray-500 underline" onClick={onSkip}>
        Mejor sorpréndeme con 3 combinaciones
      </button>
    </div>
  );
};

// ── Logo ──────────────────────────────────────────────────────────────────────
export const LogoWidget = ({ onPick, onFile }: { onPick: (c: LogoChoice) => void; onFile: (f: File) => void }) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-2">
      <button onClick={() => input.current?.click()} className={`flex items-center gap-3 ${CARD} ${CARD_OFF} p-3 text-left`}>
        <span><span className="block text-sm font-semibold">Sí, lo subo</span><span className="text-xs text-gray-500">PNG o JPG, máximo 2 MB. Tomo sus colores.</span></span>
      </button>
      <button onClick={() => onPick('ia')} className={`flex items-center gap-3 ${CARD} ${CARD_OFF} p-3 text-left`}>
        <span><span className="block text-sm font-semibold">No, créalo con IA</span><span className="text-xs text-gray-500">Te diseño uno al crear la tienda.</span></span>
      </button>
      <button onClick={() => onPick('solo-nombre')} className={`flex items-center gap-3 ${CARD} ${CARD_OFF} p-3 text-left`}>
        <span><span className="block text-sm font-semibold">Por ahora, solo el nombre</span><span className="text-xs text-gray-500">Lo puedes subir después.</span></span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
};

// ── Cobros ────────────────────────────────────────────────────────────────────
export const PaymentsWidget = ({ onPick }: { onPick: (p: PaymentsChoice) => void }) => (
  <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <Chip onClick={() => onPick('mercadopago')}>Con tarjeta (Mercado Pago)</Chip>
      <Chip onClick={() => onPick('whatsapp')}>Pedidos por WhatsApp</Chip>
      <Chip onClick={() => onPick('ambos')}>Los dos</Chip>
    </div>
    <p className="text-xs text-gray-500">Lo conectas en un minuto desde tu panel, en Pagos.</p>
  </div>
);

// ── Diseño: sugerencias, carrusel de plantillas, paletas y letra ─────────────
export const DesignsWidget = ({
  bases,
  selected,
  current,
  onSelect,
  onTemplate,
  onPalette,
  onCustomColor,
  onFont,
  onConfirm,
}: {
  /** Los 3 diseños sugeridos tal como se propusieron (para poder regresar a ellos). */
  bases: DesignProposal[];
  selected: number;
  current: DesignProposal;
  onSelect: (i: number) => void;
  onTemplate: (templateId: string) => void;
  onPalette: (p: Palette) => void;
  onCustomColor: (hex: string) => void;
  onFont: (token: string) => void;
  onConfirm: () => void;
}) => {
  const tplIdx = Math.max(0, ALL_TEMPLATES.indexOf(current.templateId));
  const tpl = TEMPLATES.find((t) => t.id === current.templateId);
  const go = (d: number) => onTemplate(ALL_TEMPLATES[(tplIdx + d + ALL_TEMPLATES.length) % ALL_TEMPLATES.length]);
  const paletteId = paletteIdFor(current);
  const colorRef = useRef<HTMLInputElement>(null);
  const swatch = (primary: string, secondary: string) => ({ background: `linear-gradient(135deg, ${primary} 50%, ${secondary} 50%)` });

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-xs font-medium text-gray-500">Sugeridos para ti</p>
        <div className="flex flex-wrap gap-1.5">
          {bases.map((p, i) => (
            <button
              key={p.id}
              onClick={() => onSelect(i)}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                selected === i ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-800 hover:border-gray-400'
              }`}
            >
              <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={swatch(p.colors.primary, p.colors.secondary)} />
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium text-gray-500">Plantilla</span>
          <span className="text-gray-400">{tplIdx + 1} de {ALL_TEMPLATES.length}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => go(-1)} aria-label="Plantilla anterior" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 transition hover:border-gray-900">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="relative min-w-0 flex-1 overflow-hidden rounded-xl border border-gray-900 bg-gray-100 ring-2 ring-gray-900/10">
            {tpl && <img key={tpl.id} src={tpl.thumbnail} alt="" className="aspect-[16/10] w-full object-cover object-top duration-300 animate-in fade-in" />}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-7 text-white">
              <p className="text-sm font-semibold leading-tight">{templateLabel(current.templateId)}</p>
              <p className="truncate text-[11px] opacity-90">{TEMPLATE_HINTS[current.templateId]}</p>
            </div>
          </div>
          <button onClick={() => go(1)} aria-label="Siguiente plantilla" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 transition hover:border-gray-900">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-2 flex justify-center gap-1">
          {ALL_TEMPLATES.map((id, i) => (
            <button
              key={id}
              onClick={() => onTemplate(id)}
              aria-label={templateLabel(id)}
              title={templateLabel(id)}
              className={`h-1.5 rounded-full transition-all ${i === tplIdx ? 'w-4 bg-gray-900' : 'w-1.5 bg-gray-300 hover:bg-gray-500'}`}
            />
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium text-gray-500">Colores</p>
        <div className="flex flex-wrap gap-1.5">
          {PALETTES.map((o) => {
            const on = paletteId === o.id;
            return (
              <button
                key={o.id}
                title={o.name}
                aria-label={o.name}
                onClick={() => onPalette(o.palette)}
                className={`relative h-7 w-7 rounded-full ring-2 ring-offset-1 transition hover:scale-110 ${on ? 'ring-gray-900' : 'ring-transparent'}`}
                style={{ ...swatch(o.palette.primary, o.palette.secondary), boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.08)' }}
              >
                {isDarkPalette(o.palette) && <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-gray-900 ring-1 ring-white" />}
                {on && <Check className="absolute inset-0 m-auto h-3.5 w-3.5 text-white drop-shadow" strokeWidth={3} />}
              </button>
            );
          })}
          <button
            onClick={() => colorRef.current?.click()}
            title="Mi color"
            aria-label="Elegir mi color"
            className={`relative flex h-7 w-7 items-center justify-center rounded-full border border-dashed transition hover:border-gray-900 ${
              paletteId === null ? 'border-gray-900 text-white' : 'border-gray-400 text-gray-600'
            }`}
            style={paletteId === null ? { backgroundColor: current.colors.primary } : undefined}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <input
            ref={colorRef}
            type="color"
            className="sr-only"
            value={current.colors.primary.toLowerCase()}
            onChange={(e) => onCustomColor(e.target.value)}
            aria-label="Color propio"
          />
        </div>
        <p className="mt-1.5 text-[11px] text-gray-400">
          {paletteId ? PALETTES.find((o) => o.id === paletteId)?.name : 'Tu color'} · el punto negro es fondo oscuro · con + eliges el tuyo
        </p>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium text-gray-500">Letra del título</p>
        <div className="flex flex-wrap gap-1.5">
          {FONTS.map((f) => {
            const css = HERO_FONT_OPTIONS.find((o) => o.value === f.token)?.css;
            const on = current.heroTitleFont === f.token;
            return (
              <button
                key={f.token}
                onClick={() => onFont(f.token)}
                className={`rounded-lg border px-2.5 py-1 text-left transition ${
                  on ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-800 hover:border-gray-400'
                }`}
              >
                <span className="block text-base leading-none" style={{ fontFamily: css }}>Aa</span>
                <span className="block text-[10px] opacity-70">{f.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Button className={PRIMARY_BTN} onClick={onConfirm}>
        Me quedo con este diseño
      </Button>
      <p className="text-center text-[11px] leading-snug text-gray-500">
        Lo puedes cambiar cuando quieras desde tu panel. Con cualquier plan, puedes crear tu propia plantilla.
      </p>
    </div>
  );
};

// ── Diseño del panel ──────────────────────────────────────────────────────────
export const PanelWidget = ({
  value,
  brandColor,
  storeName,
  proposal,
  onChange,
  onConfirm,
}: {
  value: DashboardDesign;
  brandColor: string;
  storeName: string;
  proposal: DesignProposal;
  onChange: (d: DashboardDesign) => void;
  onConfirm: () => void;
}) => {
  const accent = accentHex(value.accent, brandColor);
  const option = (layout: DashboardDesign['layout'], title: string, hint: string, badge?: string) => (
    <button
      onClick={() => onChange({ ...value, layout })}
      className={`relative overflow-hidden ${CARD} text-left ${value.layout === layout ? CARD_ON : CARD_OFF}`}
    >
      {badge && (
        <span className="absolute left-2 top-2 z-10 rounded-full bg-violet-600 px-1.5 py-0.5 text-[10px] font-medium text-white">{badge}</span>
      )}
      <div className="h-24 bg-gray-50">
        <ScaledBox width={1200} height={760}>
          <DashboardMock layout={layout} accent={accent} storeName={storeName} emoji={proposal.emoji} products={proposal.products} />
        </ScaledBox>
      </div>
      <div className="p-2">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-[11px] leading-tight text-gray-500">{hint}</p>
      </div>
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {option('toogi-lado', 'Toogi a tu lado', 'Tu asistente fijo a la derecha', 'Recomendado')}
        {option('clasico', 'Clásico', 'Toogi aparece cuando lo llamas')}
      </div>
      <div>
        <p className="mb-1.5 text-xs font-medium text-gray-500">Color del panel</p>
        <div className="flex flex-wrap gap-2">
          {([
            ['toogo', 'Morado Toogo', accentHex('toogo', brandColor)],
            ['marca', 'El de mi marca', brandColor],
            ['negro', 'Negro', accentHex('negro', brandColor)],
          ] as const).map(([id, label, color]) => (
            <button
              key={id}
              onClick={() => onChange({ ...value, accent: id })}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
                value.accent === id ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'
              }`}
            >
              <span className="h-3.5 w-3.5 rounded-full border border-white/40" style={{ backgroundColor: color }} />
              {label}
            </button>
          ))}
        </div>
      </div>
      <Button className={PRIMARY_BTN} onClick={onConfirm}>
        Así lo quiero
      </Button>
    </div>
  );
};

export const Spinner = () => <Loader2 className="h-4 w-4 animate-spin" />;
