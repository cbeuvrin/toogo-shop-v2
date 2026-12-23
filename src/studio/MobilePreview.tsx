import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { X } from 'lucide-react';

// En el celular no cabe la tienda al lado del chat, y partir la pantalla
// estorbaba: la vista previa sube desde abajo (MobilePreviewSheet). En el paso
// Diseño sube sola y ahí mismo se elige el diseño (MobileDesignPicker); después
// se vuelve a abrir con el botón debajo de la barra de avance. Se cierra con la
// X, tocando fuera o deslizando.

// Desde qué ancho el Estudio usa el diseño de escritorio (lg de Tailwind).
const DESKTOP_QUERY = '(min-width: 1024px)';

export const useIsDesktop = () => {
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches);
  useEffect(() => {
    const mql = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setDesktop(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return desktop;
};

// Botón fijo debajo de la barra de avance: no tapa el chat (el chat se recorre
// un poco) y sube la vista previa completa.
export const MobilePreviewButton = ({ onOpen, label = 'Mira cómo va tu tienda' }: { onOpen: () => void; label?: string }) => (
  <div className="relative px-4 pb-3 pt-2">
    <button
      onClick={onOpen}
      className="flex h-11 w-full items-center justify-center rounded-full text-sm font-semibold text-white shadow-md active:scale-[0.99]"
      style={{ backgroundColor: '#2671DE' }} // azul de Toogi
    >
      {label}
    </button>
  </div>
);

export const MobilePreviewSheet = ({ onClose, children, label = 'Vista previa de tu tienda' }: { onClose: () => void; children: ReactNode; label?: string }) => {
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);

  // Deslizar hacia abajo desde la manija cierra la hoja.
  const onTouchStart = (e: TouchEvent) => { startY.current = e.touches[0].clientY; };
  const onTouchMove = (e: TouchEvent) => {
    if (startY.current == null) return;
    setDragY(Math.max(0, e.touches[0].clientY - startY.current));
  };
  const onTouchEnd = () => {
    if (dragY > 90) onClose();
    else setDragY(0);
    startY.current = null;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div className="absolute inset-0 bg-black/40 duration-200 animate-in fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-label={label}
        className="absolute inset-x-0 bottom-0 top-[5dvh] flex flex-col overflow-hidden rounded-t-3xl bg-background shadow-2xl duration-300 animate-in slide-in-from-bottom"
        style={{ transform: dragY ? `translateY(${dragY}px)` : undefined, transition: startY.current == null ? 'transform .2s' : 'none' }}
      >
        <div
          className="relative flex shrink-0 touch-none items-center justify-center pb-1 pt-2.5"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          <span aria-hidden className="h-1.5 w-10 rounded-full bg-gray-300" />
          <button onClick={onClose} className="absolute right-3 top-2 rounded-full bg-white p-1.5 shadow" aria-label="Cerrar">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    </div>
  );
};
