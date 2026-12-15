import { useEffect, useRef, useState, type ReactNode } from 'react';

// Pinta `children` a un tamaño fijo (p. ej. 1280×800, como una pantalla real) y
// lo escala para que quepa en el contenedor. Así la vista previa respeta los
// breakpoints de escritorio aunque el espacio disponible sea más chico.
export const ScaledBox = ({
  width,
  height,
  children,
  className = '',
}: {
  width: number;
  height: number;
  children: ReactNode;
  className?: string;
}) => {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const s = Math.min(el.clientWidth / width, el.clientHeight / height);
      setScale(s > 0 ? Math.min(s, 1) : 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);

  return (
    <div ref={outer} className={`relative flex h-full w-full items-center justify-center overflow-hidden ${className}`}>
      <div style={{ width: width * scale, height: height * scale }} className="relative shrink-0">
        <div
          style={{ width, height, transform: `scale(${scale})`, transformOrigin: 'top left' }}
          className="absolute left-0 top-0"
        >
          {children}
        </div>
      </div>
    </div>
  );
};
