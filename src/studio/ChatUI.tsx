import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowUp } from 'lucide-react';
import { luminance, mixColors } from './designEngine';

// Piezas visuales de la conversación con Toogi (Estudio y Toogi fijo del panel):
// una pared de color suave con burbujas translúcidas, la bolsa de Toogi como
// avatar, burbujas blancas con colita, burbujas oscuras del vendedor y el
// composer en forma de píldora.

export const TOOGI_IMG = '/assets/toogo-mascot.png';
export const PRIMARY_BTN = 'h-11 w-full rounded-xl bg-gray-900 text-sm font-medium text-white shadow-sm hover:bg-black';

// Letra de la plática: la del sistema (SF en Apple, Roboto en Android, Segoe en
// Windows), ligera y sin descargas, en vez de Lato, que a 15 px se sentía pesada.
export const CHAT_FONT: React.CSSProperties = {
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
};

// Fondo de la plática: degradado del color de la marca aclarado.
export const wallStyle = (brand: string): React.CSSProperties => ({
  background: `linear-gradient(170deg, ${mixColors(brand, '#FFFFFF', 0.84)} 0%, ${mixColors(brand, '#FFFFFF', 0.64)} 100%)`,
});

// Color del botón de enviar: el de la marca, salvo que sea muy claro.
export const inkFor = (brand: string) => (luminance(brand) > 0.6 ? '#111827' : brand);

export const Bokeh = () => (
  <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
    <span className="absolute -left-14 top-14 h-44 w-44 rounded-full bg-white/35" />
    <span className="absolute right-5 top-[36%] h-12 w-12 rounded-full bg-white/45" />
    <span className="absolute -right-12 top-[52%] h-40 w-40 rounded-full bg-white/25" />
    <span className="absolute bottom-32 left-[28%] h-20 w-20 rounded-full bg-white/30" />
    <span className="absolute left-3 top-[64%] h-7 w-7 rounded-full bg-white/50" />
  </div>
);

export const ToogiAvatar = ({ className = 'h-10 w-10' }: { className?: string }) => (
  <span className={`flex shrink-0 items-center justify-center rounded-full bg-white shadow-md shadow-black/10 ring-1 ring-black/5 ${className}`}>
    <img src={TOOGI_IMG} alt="Toogi" className="h-[68%] w-[68%] object-contain" draggable={false} />
  </span>
);

export const TypingDots = ({ label }: { label?: string }) => (
  <span className="flex items-center gap-2 py-0.5">
    <span className="flex items-center gap-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-2 w-2 animate-bounce rounded-full bg-gray-400"
          style={{ animationDelay: `${i * 0.15}s`, animationDuration: '0.9s' }}
        />
      ))}
    </span>
    {label && <span className="text-xs text-gray-500">{label}</span>}
  </span>
);

interface BubbleProps {
  children?: ReactNode;
  /** Primera burbuja de una racha de Toogi: lleva avatar y colita. */
  first?: boolean;
  typing?: boolean;
  typingLabel?: string;
  dense?: boolean;
  /** «aviso»: un tono rojizo muy leve (p. ej. inventario bajo), sin alarmar. */
  tone?: 'normal' | 'aviso';
}

// Fondo de la burbuja: blanco, o rojizo muy leve para los avisos.
const BUBBLE_BG = { normal: '#ffffff', aviso: '#fdf0ef' } as const;

export const ToogiBubble = ({ children, first = true, typing = false, typingLabel, dense = false, tone = 'normal' }: BubbleProps) => (
  <div className="flex items-start gap-2 duration-300 animate-in fade-in slide-in-from-bottom-2 lg:gap-2.5">
    <div className="w-8 shrink-0 lg:w-10">{first && <ToogiAvatar className="h-8 w-8 lg:h-10 lg:w-10" />}</div>
    <div
      className={`relative max-w-[88%] whitespace-pre-wrap rounded-[22px] font-normal text-gray-800 shadow-[0_2px_12px_rgba(0,0,0,0.06)] ${
        dense ? 'px-3.5 py-2.5 text-[13px] leading-[1.6]' : 'px-4 py-3 text-sm leading-[1.65]'
      } ${first ? 'rounded-tl-lg' : ''}`}
      style={{ backgroundColor: BUBBLE_BG[tone] }}
    >
      {first && <span aria-hidden className="absolute -left-1.5 top-2.5 h-4 w-4 rounded-full" style={{ backgroundColor: BUBBLE_BG[tone] }} />}
      <span className="relative">{typing ? <TypingDots label={typingLabel} /> : children}</span>
    </div>
  </div>
);

export const UserBubble = ({ children, dense = false }: { children: ReactNode; dense?: boolean }) => (
  <div className="flex justify-end duration-300 animate-in fade-in slide-in-from-bottom-2">
    <div
      className={`max-w-[85%] whitespace-pre-wrap rounded-[22px] rounded-tr-lg bg-gray-900 font-normal text-white shadow-md shadow-black/15 ${
        dense ? 'px-3.5 py-2.5 text-[13px] leading-[1.6]' : 'px-4 py-3 text-sm leading-[1.65]'
      }`}
    >
      {children}
    </div>
  </div>
);

// Tarjeta con la pregunta/opciones del paso: va "pegada" a la última burbuja de Toogi.
export const WidgetCard = ({ children }: { children: ReactNode }) => (
  <div className="ml-10 rounded-[22px] bg-white p-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.06)] duration-300 animate-in fade-in slide-in-from-bottom-2 lg:ml-[50px]">
    {children}
  </div>
);

interface ComposerProps {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  placeholder?: string;
  brand: string;
  disabled?: boolean;
  /** Si no se da, se puede enviar cuando hay texto. */
  canSend?: boolean;
  left?: ReactNode;
  autoFocus?: boolean;
  size?: 'md' | 'lg';
}

export const Composer = ({ value, onChange, onSend, placeholder, brand, disabled, canSend, left, autoFocus, size = 'md' }: ComposerProps) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const big = size === 'lg';
  const ready = (canSend ?? !!value.trim()) && !disabled;

  // La caja crece con el texto (hasta ~5 líneas).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [value]);

  return (
    <div
      className={`flex items-end gap-1 rounded-[30px] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.10)] ring-1 ring-black/5 transition focus-within:ring-black/10 ${
        left ? 'pl-1.5' : big ? 'pl-5' : 'pl-4'
      } ${big ? 'py-2 pr-2' : 'py-1.5 pr-1.5'}`}
    >
      {left}
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (ready) onSend();
          }
        }}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        className={`max-h-[150px] flex-1 resize-none bg-transparent px-1 outline-none placeholder:text-gray-400 disabled:opacity-60 ${
          big ? 'min-h-[48px] py-3 text-base' : 'min-h-[40px] py-2.5 text-sm'
        }`}
      />
      <button
        onClick={onSend}
        disabled={!ready}
        className={`flex shrink-0 items-center justify-center rounded-full transition hover:brightness-110 active:scale-95 disabled:hover:brightness-100 disabled:active:scale-100 ${
          big ? 'h-12 w-12' : 'h-10 w-10'
        }`}
        style={{ backgroundColor: ready ? inkFor(brand) : '#ECEBE6' }}
        aria-label="Enviar"
      >
        <ArrowUp className={big ? 'h-6 w-6' : 'h-5 w-5'} strokeWidth={2.5} style={{ color: ready ? '#FFFFFF' : '#A8A6A0' }} />
      </button>
    </div>
  );
};
