import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TemplateRenderer } from '@/pages/Tienda';
import { buildCustomStoreProps, buildMockStoreProps, isCustomPayload, type AnyPreviewPayload } from './mockStore';
import { PREVIEW_MESSAGE, PREVIEW_READY } from './previewProtocol';

// /crear/preview — vive DENTRO del iframe del Estudio. Recibe la propuesta por
// postMessage (mismo origen) y pinta la plantilla real con datos de muestra.
// Nada aquí toca la base de datos: carrito, favoritos y navegación son de mentira.

const SESSION_KEY = 'toogo-studio:last-preview';

const noop = () => {};

const StudioPreviewPage = () => {
  const navigate = useNavigate();
  const [payload, setPayload] = useState<AnyPreviewPayload | null>(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as AnyPreviewPayload) : null;
    } catch {
      return null;
    }
  });
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isFavoritesModalOpen, setIsFavoritesModalOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type !== PREVIEW_MESSAGE || !e.data.payload) return;
      setPayload(e.data.payload);
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(e.data.payload));
      } catch { /* el logo puede no caber: no pasa nada */ }
    };
    window.addEventListener('message', onMessage);
    window.parent?.postMessage({ type: PREVIEW_READY }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Dos modos: propuesta del Estudio (datos de muestra) o plantilla propia (datos reales).
  const storeProps = useMemo(
    () => (payload ? (isCustomPayload(payload) ? buildCustomStoreProps(payload) : buildMockStoreProps(payload)) : null),
    [payload],
  );

  if (!storeProps) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-sm text-gray-400">
        Preparando vista previa…
      </div>
    );
  }

  return (
    <TemplateRenderer
      {...storeProps}
      favorites={favorites}
      toggleFavorite={(id: string) =>
        setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
      }
      isMobileMenuOpen={isMobileMenuOpen}
      setIsMobileMenuOpen={setIsMobileMenuOpen}
      isFavoritesModalOpen={isFavoritesModalOpen}
      setIsFavoritesModalOpen={setIsFavoritesModalOpen}
      productModalOpen={productModalOpen}
      setProductModalOpen={setProductModalOpen}
      selectedProduct={selectedProduct}
      setSelectedProduct={setSelectedProduct}
      addToCart={noop}
      toggleCart={noop}
      onProductClick={noop}
      navigate={navigate}
    />
  );
};

export default StudioPreviewPage;
