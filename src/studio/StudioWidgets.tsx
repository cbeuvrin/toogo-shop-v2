import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Crown, Leaf, Loader2, Minus, Newspaper, Plus, Smile, X, Zap, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TEMPLATES } from '@/lib/templatesCatalog';
import { HERO_FONT_OPTIONS } from '@/lib/heroFonts';
import { ALL_TEMPLATES, FONTS, PALETTES, STYLES, TEMPLATE_HINTS, isDarkPalette, paletteIdFor, suggestNames, templateLabel, toSubdomain, type Palette } from './designEngine';
import { RESERVED_SUBDOMAINS } from './studioCreate';
import { subdomainAvailable } from './studioAccount';
import { DashboardMock } from './DashboardMock';
import { ScaledBox } from './ScaledBox';
import { accentHex } from './dashboardDesign';
import { PRIMARY_BTN } from './ChatUI';
import { MAX_LIST_TEXT, toPrice } from './productList';
import type { DashboardDesign, DesignProposal, LogoChoice, PaymentsChoice, StudioProduct, StyleId } from './types';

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
          <span className="absolute right-2 top-2 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">Sugerido</span>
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

// ── Productos: pega su lista (y la revisa) o le ponen unos de ejemplo ────────
const LIST_PLACEHOLDER = 'Playera blanca, $250\nGorra negra, $180\nTaza de barro, $120';

export const ProductsWidget = ({
  draft,
  initialText,
  openList,
  onOpenList,
  onList,
  onExamples,
  onConfirm,
  onEditList,
}: {
  /** Lo que Toogi leyó de la lista, para revisarlo (null = aún no pega nada). */
  draft: StudioProduct[] | null;
  initialText: string;
  /** Mostrar ya la cajita para pegar (eligió «Sí, te pego la lista» o lo dijo en el chat). */
  openList: boolean;
  onOpenList: () => void;
  onList: (text: string) => void;
  onExamples: () => void;
  onConfirm: (products: StudioProduct[]) => void;
  onEditList: () => void;
}) => {
  const [text, setText] = useState(initialText);
  if (draft) return <ProductsReview draft={draft} onConfirm={onConfirm} onEditList={onEditList} />;
  if (!openList) {
    return (
      <div className="grid gap-2">
        <button onClick={onOpenList} className={`flex items-center gap-3 ${CARD} ${CARD_OFF} p-3 text-left`}>
          <span><span className="block text-sm font-semibold">Sí, te pego la lista</span><span className="text-xs text-gray-500">Con nombre y precio, como la tengas.</span></span>
        </button>
        <button onClick={onExamples} className={`flex items-center gap-3 ${CARD} ${CARD_OFF} p-3 text-left`}>
          <span><span className="block text-sm font-semibold">Pon unos de ejemplo</span><span className="text-xs text-gray-500">Los cambias por los tuyos en tu panel.</span></span>
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={LIST_PLACEHOLDER}
        maxLength={MAX_LIST_TEXT}
        rows={6}
        autoFocus
        aria-label="Tu lista de productos"
        className="block max-h-64 min-h-[132px] w-full resize-y rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none placeholder:text-gray-400 focus:border-gray-400"
      />
      <p className="text-xs text-gray-500">Uno por renglón, o como lo tengas en tus notas, WhatsApp o Excel.</p>
      <Button className={PRIMARY_BTN} disabled={!text.trim()} onClick={() => onList(text.trim())}>
        Listo
      </Button>
      <button onClick={onExamples} className="block w-full text-center text-xs text-gray-500 hover:text-gray-800">
        Mejor pon unos de ejemplo
      </button>
    </div>
  );
};

// Lo que Toogi leyó, en renglones que se pueden corregir o quitar.
const ProductsReview = ({
  draft,
  onConfirm,
  onEditList,
}: {
  draft: StudioProduct[];
  onConfirm: (products: StudioProduct[]) => void;
  onEditList: () => void;
}) => {
  const [rows, setRows] = useState(() => draft.map((p) => ({ ...p, priceText: p.price != null ? String(p.price) : '' })));
  const patch = (i: number, change: Partial<(typeof rows)[number]>) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...change } : r)));
  const kept = rows.filter((r) => r.title.trim());
  const missing = kept.filter((r) => toPrice(r.priceText) == null).length;
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-gray-500">{kept.length === 1 ? '1 producto' : `${kept.length} productos`}</p>
      <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <input
              value={r.title}
              onChange={(e) => patch(i, { title: e.target.value })}
              maxLength={100}
              aria-label={`Nombre del producto ${i + 1}`}
              className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2.5 text-sm outline-none focus:border-gray-400"
            />
            <label className="flex h-9 w-[84px] shrink-0 items-center gap-0.5 rounded-lg border border-gray-200 bg-white px-2 text-sm focus-within:border-gray-400">
              <span className="text-gray-400">$</span>
              <input
                value={r.priceText}
                onChange={(e) => patch(i, { priceText: e.target.value.replace(/[^\d.,]/g, '') })}
                inputMode="decimal"
                placeholder="Precio"
                aria-label={`Precio de ${r.title || `el producto ${i + 1}`}`}
                className="w-full min-w-0 bg-transparent outline-none placeholder:text-gray-400"
              />
            </label>
            <button
              onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
              aria-label={`Quitar ${r.title || `el producto ${i + 1}`}`}
              className="flex h-9 w-7 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
      {missing > 0 && (
        <p className="text-xs text-gray-500">
          {missing === 1 ? 'El que quede sin precio se guarda oculto' : 'Los que queden sin precio se guardan ocultos'} hasta que se lo pongas en tu panel.
        </p>
      )}
      <Button
        className={PRIMARY_BTN}
        disabled={!kept.length}
        onClick={() => onConfirm(kept.map((r) => ({ title: r.title.trim(), price: toPrice(r.priceText), description: r.description })))}
      >
        Así están bien
      </Button>
      <button onClick={onEditList} className="block w-full text-center text-xs text-gray-500 hover:text-gray-800">
        Pegar otra lista
      </button>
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
  aiLoading = false,
  logoNote = null,
}: {
  /** La IA está preparando direcciones creativas (se muestran las locales mientras). */
  aiLoading?: boolean;
  /** Aviso sobre el logo de la vista previa (p. ej. que el símbolo se dibuja al crear la tienda). */
  logoNote?: string | null;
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
        <div className="scrollbar-hide -mx-1 flex gap-1.5 overflow-x-auto px-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
          {bases.map((p, i) => (
            <button
              key={p.id}
              onClick={() => onSelect(i)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                selected === i ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-800 hover:border-gray-400'
              }`}
            >
              <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={swatch(p.colors.primary, p.colors.secondary)} />
              {p.name}
            </button>
          ))}
        </div>
        {current.source === 'ia' && current.rationale ? (
          <p className="mt-2 text-xs leading-relaxed text-gray-500">
            <span className="font-medium text-gray-700">{current.directionLabel}.</span> {current.rationale}
          </p>
        ) : aiLoading ? (
          <p className="mt-2 text-xs text-gray-400">Toogi está pensando direcciones para tu marca…</p>
        ) : null}
        {logoNote && <p className="mt-1 text-xs text-gray-400">{logoNote}</p>}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium text-gray-500">Diseño</span>
          <span className="text-gray-400">{tplIdx + 1} de {ALL_TEMPLATES.length}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => go(-1)} aria-label="Diseño anterior" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 transition hover:border-gray-900">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="relative hidden min-w-0 flex-1 overflow-hidden rounded-xl border border-gray-900 bg-gray-100 ring-2 ring-gray-900/10 lg:block">
            {tpl && <img key={tpl.id} src={tpl.thumbnail} alt="" className="aspect-[16/10] w-full object-cover object-top duration-300 animate-in fade-in" />}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-7 text-white">
              <p className="text-sm font-semibold leading-tight">{templateLabel(current.templateId)}</p>
              <p className="truncate text-[11px] opacity-90">{TEMPLATE_HINTS[current.templateId]}</p>
            </div>
          </div>
          {/* Celular: la tienda real ya se ve arriba; aquí solo el nombre del diseño */}
          <div className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-center lg:hidden">
            <p className="text-sm font-semibold leading-tight text-gray-900">{templateLabel(current.templateId)}</p>
            <p className="truncate text-[11px] text-gray-500">{TEMPLATE_HINTS[current.templateId]}</p>
          </div>
          <button onClick={() => go(1)} aria-label="Siguiente diseño" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 transition hover:border-gray-900">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-2 hidden justify-center gap-1 lg:flex">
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
        <div className="scrollbar-hide -mx-1 flex gap-1.5 overflow-x-auto px-1 py-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:py-0">
          {PALETTES.map((o) => {
            const on = paletteId === o.id;
            return (
              <button
                key={o.id}
                title={o.name}
                aria-label={o.name}
                onClick={() => onPalette(o.palette)}
                className={`relative h-7 w-7 shrink-0 rounded-full ring-2 ring-offset-1 transition hover:scale-110 ${on ? 'ring-gray-900' : 'ring-transparent'}`}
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
            className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed transition hover:border-gray-900 ${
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
          {paletteId ? PALETTES.find((o) => o.id === paletteId)?.name : 'Tu color'}<span className="hidden lg:inline"> · el punto negro es fondo oscuro · con + eliges el tuyo</span>
        </p>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium text-gray-500">Letra del título</p>
        <div className="scrollbar-hide -mx-1 flex gap-1.5 overflow-x-auto px-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
          {FONTS.map((f) => {
            const css = HERO_FONT_OPTIONS.find((o) => o.value === f.token)?.css;
            const on = current.heroTitleFont === f.token;
            return (
              <button
                key={f.token}
                onClick={() => onFont(f.token)}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-left transition ${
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
      {/* En el celular no cabe: Toogi ya lo dice en el chat */}
      <p className="hidden text-center text-[11px] leading-snug text-gray-500 lg:block">
        Estos mismos diseños los tienes en tu panel, para cambiarlo cuando quieras. Con cualquier plan, puedes crear el tuyo a la medida de tu marca.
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
        <span className="absolute left-2 top-2 z-10 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium text-white">{badge}</span>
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
