import { useMemo, useState } from 'react';
import { CHAT_FONT, Composer } from './ChatUI';
import { MASCOT_BURST_CLASS, TemplateBurst, burstResumeStyle } from './TemplateBurst';

// Pantalla inicial del Estudio (como Lovable: una sola caja grande). La usan
// /crear (arranque del Estudio) y la portada de toogo.store (arriba de la
// landing); en la portada la idea viaja a /crear y ahí sigue la plática.

export const IDEAS = [
  'Vendo velas artesanales de soya',
  'Ropa para mujer, estilo casual',
  'Café de Chiapas en grano',
  'Postres y pasteles por encargo',
  'Joyería de plata hecha a mano',
  'Accesorios para celular y gaming',
];

const TOOGO_PURPLE = '#7C3AED';

interface Props {
  onIdea: (idea: string) => void;
  /** Texto bajo el título (la portada lleva uno con más propuesta de valor). */
  subtitle?: string;
  /** Portada: alto de pantalla completa y aire arriba para la barra fija de la landing. */
  home?: boolean;
}

export const StudioStart = ({ onIdea, subtitle, home = false }: Props) => {
  const [input, setInput] = useState('');
  // Si la página llegó prerenderizada, la animación sigue donde iba (ver TemplateBurst).
  const resume = useMemo(() => burstResumeStyle(), []);
  // En la portada no se roba el foco en táctil: abriría el teclado al cargar.
  const autoFocus = useMemo(
    () => !home || (typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches),
    [home],
  );

  const send = () => {
    const text = input.trim();
    if (!text) return;
    setInput('');
    onIdea(text);
  };

  return (
    <section
      className={`studio-start relative flex w-full flex-col overflow-hidden bg-white ${home ? 'min-h-[100dvh] pt-[88px]' : 'flex-1'}`}
      style={CHAT_FONT}
    >
      {/* Brillo morado suave detrás de la caja */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(ellipse 55% 42% at 50% 58%, rgba(124,58,237,0.26) 0%, rgba(124,58,237,0.09) 45%, rgba(255,255,255,0) 72%)' }}
      />
      <div className="relative mx-auto flex w-full max-w-3xl flex-1 flex-col items-center px-5 pb-16 pt-6 text-center md:pt-10" style={resume}>
        {/* Toogi tiembla, estalla y las plantillas quedan flotando alrededor */}
        <TemplateBurst />
        <img
          src="/assets/toogo-mascot.png"
          alt="Toogi"
          className={`${MASCOT_BURST_CLASS} relative z-10 h-36 w-36 drop-shadow-[0_18px_30px_rgba(124,58,237,0.25)] md:h-48 md:w-48`}
          draggable={false}
        />
        <h1 className="relative z-10 mt-4 text-[32px] font-medium leading-tight tracking-tight text-gray-800 md:text-5xl">¿Qué tienda quieres crear?</h1>
        <p className="relative z-10 mt-3 text-sm text-gray-500 md:text-base">
          {subtitle ?? 'Cuéntamelo como se lo dirías a un amigo y la voy armando en vivo.'}
        </p>

        <div className="relative z-10 mt-8 w-full">
          <Composer
            value={input}
            onChange={setInput}
            onSend={send}
            brand={TOOGO_PURPLE}
            size="lg"
            autoFocus={autoFocus}
            placeholder="Ej: vendo velas de soya artesanales"
          />
        </div>

        <div className="relative z-10 mt-4 flex flex-wrap justify-center gap-1.5">
          {IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => onIdea(idea)}
              className="rounded-full bg-white px-3 py-1.5 text-xs text-gray-700 shadow-sm ring-1 ring-black/5 transition hover:bg-violet-50 hover:text-violet-800"
            >
              {idea}
            </button>
          ))}
        </div>

        <p className="relative z-10 mt-auto pt-10 text-[11px] text-gray-400">Gratis para empezar · Sin tarjeta · Tu tienda queda en tutienda.toogo.store</p>
      </div>
    </section>
  );
};
