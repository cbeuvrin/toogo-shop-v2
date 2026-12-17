import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { X } from 'lucide-react';
import { usePreviewFrame } from './PreviewCanvas';
import type { AnyPreviewPayload } from './mockStore';

// En el celular no cabe la tienda al lado del chat. Dos piezas:
// - MobileLivePreview: en el paso Diseño, la tienda real queda fija arriba de
//   los controles y cada color, letra o diseño se ve al instante.
// - MobilePreviewSheet + MobilePreviewTab: en los pasos siguientes, una pestaña
//   abajo sube la vista previa; se cierra con la X, tocando fuera o deslizando.

const PHONE_W = 390;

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

export const MobileLivePreview = ({ payload, onExpand }: { payload: AnyPreviewPayload; onExpand: () => void }) => {
  const { frame, push } = usePreviewFrame(payload);
  const box = useRef<HTMLDivElement>(null);
  const [dim, setDim] = useState({ w: PHONE_W, h: 280 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDim({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // En un celular se pinta a 390 px (con sus breakpoints) y se escala al ancho
  // disponible; en una tableta, al ancho real, sin dejar espacio vacío.
  const logicalW = Math.max(PHONE_W, dim.w);
  const scale = dim.w > 0 ? dim.w / logicalW : 1;

  return (
    <div className="relative px-4 pt-2">
      <div
        ref={box}
        className="relative h-[clamp(170px,32dvh,340px)] overflow-hidden rounded-2xl border border-black/10 bg-white shadow-sm"
      >
        <iframe
          ref={frame}
          src="/crear/preview"
          title="Vista previa de tu tienda"
          onLoad={push}
          className="absolute left-0 top-0 border-0"
          style={{ width: logicalW, height: dim.h / scale, transform: `scale(${scale})`, transformOrigin: 'top left' }}
        />
        <button
          onClick={onExpand}
          className="absolute bottom-2 right-2 rounded-full bg-gray-900/85 px-3 py-1 text-[11px] font-medium text-white shadow backdrop-blur"
        >
          Ampliar
        </button>
      </div>
    </div>
  );
};

export const MobilePreviewTab = ({ onOpen, label = 'Ver mi tienda' }: { onOpen: () => void; label?: string }) => (
  <div className="relative px-3 pt-1">
    <button
      onClick={onOpen}
      className="flex w-full flex-col items-center gap-1 rounded-2xl border border-black/5 bg-white/90 py-2 text-xs font-medium text-gray-800 shadow-sm backdrop-blur"
    >
      <span aria-hidden className="h-1 w-8 rounded-full bg-gray-300" />
      {label}
    </button>
  </div>
);

export const MobilePreviewSheet = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => {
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
        aria-label="Vista previa de tu tienda"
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
