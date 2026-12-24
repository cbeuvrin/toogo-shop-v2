import { useMemo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTenantSettings } from '@/hooks/useTenantSettings';
import { isLightSurface, logoForSurface, peekLogoForSurface, surfaceBehind, type SurfaceMode } from '@/utils/logoOnSurface';
import { useFitLogoText } from '@/lib/fitLogoText';

interface LogoDisplayProps {
  className?: string;
  fallbackText?: string;
  size?: 'sm' | 'md' | 'lg';
  customSize?: number;
  tenantId?: string;
  subtleShadow?: boolean;
  logoUrl?: string;
  logoSize?: number;          // desktop / fallback
  logoSizeMobile?: number;    // <768px override
  logoSizeTablet?: number;    // 768–1023px override
  /** Force a viewport mode (editor preview). Overrides window width. */
  forceDevice?: 'desktop' | 'tablet' | 'mobile';
  /**
   * When true, disables the internal useTenantSettings fetch.
   * Use this in public store templates where logo data already comes
   * from the store's RPC call — prevents cross-tenant logo leakage.
   */
  disableFetch?: boolean;
}

/** Lo más alto que llega el logo de la barra al crecer en monitores grandes (px). */
const LOGO_GROW_MAX = 76;

export const LogoDisplay = ({
  className = '',
  fallbackText = 'LOGO',
  size = 'md',
  customSize,
  tenantId,
  subtleShadow = false,
  logoUrl: propLogoUrl,
  logoSize: propLogoSize,
  logoSizeMobile,
  logoSizeTablet,
  forceDevice,
  disableFetch = false,
}: LogoDisplayProps) => {
  const shouldFetchSettings = !propLogoUrl && !propLogoSize && !disableFetch;
  const { settings, isLoading } = useTenantSettings(shouldFetchSettings ? tenantId : undefined);

  // Track viewport width so we can swap between per-device logo sizes live.
  const [vw, setVw] = useState<number>(typeof window !== 'undefined' ? window.innerWidth : 1024);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Pick the right size for the current device. forceDevice (editor preview)
  // overrides the actual window width; otherwise we read window.innerWidth.
  const baseHeight = useMemo(() => {
    if (customSize) return customSize;
    const device = forceDevice
      ?? (vw < 768 ? 'mobile' : vw < 1024 ? 'tablet' : 'desktop');
    const settingsSize = settings?.logo_size;
    const settingsSizeMobile = (settings as any)?.logo_size_mobile;
    const settingsSizeTablet = (settings as any)?.logo_size_tablet;
    const pickFromProps = device === 'mobile'
      ? (logoSizeMobile ?? propLogoSize)
      : device === 'tablet'
        ? (logoSizeTablet ?? propLogoSize)
        : propLogoSize;
    if (pickFromProps) return pickFromProps * 16;
    if (shouldFetchSettings) {
      const pickFromSettings = device === 'mobile'
        ? (settingsSizeMobile ?? settingsSize)
        : device === 'tablet'
          ? (settingsSizeTablet ?? settingsSize)
          : settingsSize;
      if (pickFromSettings) return pickFromSettings * 16;
    }
    const defaultHeights = { sm: 32, md: 48, lg: 64 };
    return defaultHeights[size];
  }, [settings?.logo_size, (settings as any)?.logo_size_mobile, (settings as any)?.logo_size_tablet, propLogoSize, logoSizeMobile, logoSizeTablet, forceDevice, vw, size, customSize, shouldFetchSettings]);

  // En monitores grandes (más de 1440 px de ancho) el logo crece con la pantalla,
  // hasta 1.6x: con altura fija se veía diminuto en una pantalla de 32".
  // Solo el logo de la barra (el que trae logoSize); en el editor (forceDevice),
  // con customSize, en el pie o en el checkout se respeta el tamaño exacto.
  // Al crecer no pasa de LOGO_GROW_MAX: hay barras de alto fijo (Pacífico y Premium
  // Brand miden 80 px) y logos encima de la barra; un logo de 80 px crecía a 128 y se
  // salía. Si ya mide más que eso, se queda como está (no crece).
  const logoHeight = useMemo(() => {
    if (!propLogoSize || customSize || forceDevice || vw <= 1440) return baseHeight;
    const grown = Math.round(baseHeight * Math.min(1.6, vw / 1440));
    return Math.min(grown, Math.max(baseHeight, LOGO_GROW_MAX));
  }, [baseHeight, propLogoSize, customSize, forceDevice, vw]);

  const device = forceDevice ?? (vw < 768 ? 'mobile' : vw < 1024 ? 'tablet' : 'desktop');
  const logoMaxWidth = device === 'mobile' ? (forceDevice ? '156px' : 'min(40vw, 160px)') : 'min(58vw, 420px)';

  // When disableFetch is true, ONLY use the prop — never fall through to settings
  const finalLogoUrl = disableFetch
    ? propLogoUrl || undefined
    : propLogoUrl || settings?.logo_url;

  // Logo de texto (la tienda no tiene logo de imagen): si el nombre choca con el
  // menú o los íconos, la letra se achica lo justo (ver fitLogoText).
  const textRef = useRef<HTMLDivElement>(null);
  const textFont = Math.round(logoHeight * 0.55);
  useFitLogoText(textRef, textFont, [fallbackText, finalLogoUrl, isLoading]);

  // El logo se ajusta a la barra donde va (ver logoOnSurface): un logo de antes con
  // su cuadro oscuro se muestra sin él sobre una barra clara, y las letras blancas
  // sobre barra clara (o negras sobre oscura) toman el color del fondo que tenía el
  // logo. El archivo guardado no cambia. Mientras se revisa (una vez por logo) se
  // esconde, para que no se vea primero de una forma y luego de otra.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [surface, setSurface] = useState<SurfaceMode | null>(null);
  const [shown, setShown] = useState<{ key: string; src: string | null } | null>(null);
  // Sin dependencias a propósito: el color de la barra puede cambiar sin que cambie
  // ninguna prop de aquí (en el editor). Solo actualiza si pasó de clara a oscura o al revés.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!wrapRef.current) return;
    const mode: SurfaceMode = isLightSurface(surfaceBehind(wrapRef.current.parentElement)) ? 'light' : 'dark';
    if (mode !== surface) setSurface(mode);
  });
  const shownKey = finalLogoUrl && surface ? `${surface}|${finalLogoUrl}` : '';
  useLayoutEffect(() => {
    if (!finalLogoUrl || !surface) return;
    const key = `${surface}|${finalLogoUrl}`;
    const known = peekLogoForSurface(finalLogoUrl, surface);
    if (known !== undefined) { setShown({ key, src: known }); return; }
    let alive = true;
    const giveUp = window.setTimeout(() => { if (alive) setShown((s) => (s?.key === key ? s : { key, src: null })); }, 1200);
    logoForSurface(finalLogoUrl, surface).then((src) => { if (alive) setShown({ key, src }); });
    return () => { alive = false; window.clearTimeout(giveUp); };
  }, [finalLogoUrl, surface]);
  const pending = !!finalLogoUrl && shown?.key !== shownKey;
  const logoSrc = shown?.key === shownKey && shown.src ? shown.src : finalLogoUrl;

  if (isLoading && shouldFetchSettings) {
    return (
      <div
        className={`bg-muted animate-pulse rounded ${className}`}
        style={{ height: `${logoHeight}px` }}
      >
        <div className="w-full h-full bg-muted-foreground/20 rounded"></div>
      </div>
    );
  }

  if (finalLogoUrl) {
    return (
      <div ref={wrapRef} className="flex items-center">
        <img
          src={logoSrc}
          alt="Logo"
          // Logos anchos (horizontales o solo texto): con la altura fija se salían del
          // encabezado en el celular. Con max-width + object-contain se encogen; los
          // cuadrados no llegan a ese ancho y se ven igual que antes.
          // En el celular, máximo 40vw (~156 px): en los diseños con el logo al centro y
          // íconos a los dos lados, más ancho se encimaba con la búsqueda.
          style={{ height: `${logoHeight}px`, maxWidth: logoMaxWidth, opacity: pending ? 0 : 1 }}
          className={`w-auto object-contain ${subtleShadow ? 'drop-shadow-sm' : ''} ${className}`}
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.style.display = 'none';
            const container = target.parentElement;
            const fallbackDiv = container?.querySelector('.logo-fallback') as HTMLElement;
            if (fallbackDiv) {
              fallbackDiv.style.display = 'flex';
            }
          }}
        />
        <div
          className="logo-fallback flex items-center justify-center whitespace-nowrap font-bold uppercase leading-none tracking-widest"
          style={{ display: 'none', height: `${logoHeight}px`, fontSize: `${Math.round(logoHeight * 0.55)}px` }}
        >
          {fallbackText}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={textRef}
      // whitespace-nowrap: un nombre largo se salía a dos líneas y se encimaba (altura fija).
      // A lo ancho lo cuida el ajuste de arriba (achica la letra si choca con los íconos).
      className={`flex items-center whitespace-nowrap font-bold uppercase leading-none tracking-widest ${className}`}
      style={{ height: `${logoHeight}px`, fontSize: `${textFont}px` }}
    >
      {fallbackText}
    </div>
  );
};