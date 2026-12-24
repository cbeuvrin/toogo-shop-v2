
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { storefrontCategories } from "@/lib/storeCategories";
import { useErrorHandler } from "@/hooks/use-error-handler";
import { useCart } from "@/contexts/CartContext";
import { useTenantSettings } from "@/hooks/useTenantSettings";
import { useToast } from "@/hooks/use-toast";
import { useGA4Tracking } from "@/hooks/useGA4Tracking";
import { useFacebookPixel } from "@/hooks/useFacebookPixel";
import { useFavicon } from "@/hooks/useFavicon";
import { useStoreMeta } from "@/hooks/useStoreMeta";
import { useTenantByDomain } from "@/hooks/useTenantByDomain";
import { supabase } from "@/integrations/supabase/client";

export const useToogoStore = () => {
  console.log("useToogoStore hook initializing");

  // Determine tenant ID based on hostname and path
  const hostname = window.location.hostname;
  const pathname = window.location.pathname.replace(/\/$/, '');
  const searchParams = new URLSearchParams(window.location.search);
  const previewTenantId = searchParams.get('preview');
  const hostOverride = searchParams.get('host') || searchParams.get('domain');

  // Special case: demo tienda detection
  const isDemoTienda = !previewTenantId && ((hostname === 'toogo.store' || hostname === 'www.toogo.store') && pathname === '/tienda');
  const forcedTenantId = isDemoTienda ? '2d62ded6-0745-4ced-abdb-30b7b82e5686' : previewTenantId;

  const navigate = useNavigate();
  const { toast } = useToast();

  const {
    tenant,
    isLoading: tenantLoading,
    error: tenantError
  } = useTenantByDomain();

  // Redirect logic
  useEffect(() => {
    if (!forcedTenantId && !tenantLoading && tenantError === 'subdomain_not_found' && hostname.endsWith('.toogo.store')) {
      const subdomain = hostname.replace('.toogo.store', '');
      console.log('🏪 [Tienda] Redirecting non-existent subdomain to /subdomain-demo:', subdomain);
      window.location.href = '/subdomain-demo';
    }
  }, [forcedTenantId, tenantLoading, tenantError, hostname]);

  const { handleError, logAction } = useErrorHandler();
  const { addItem, toggleCart } = useCart();
  const finalTenantId = forcedTenantId || tenant?.id;

  const { settings } = useTenantSettings(finalTenantId || undefined);

  // State
  const [storeData, setStoreData] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [banners, setBanners] = useState<any[]>([]);
  const [contactData, setContactData] = useState<any>(null);
  const [announcement, setAnnouncement] = useState<any>(null);
  const [ticker, setTicker] = useState<any>(null);
  const [textBanner, setTextBanner] = useState<any>(null);
  const [hero, setHero] = useState<any>(null);
  const [featuredProducts, setFeaturedProducts] = useState<string[]>([]);
  const [featuredProducts2, setFeaturedProducts2] = useState<string[]>([]);
  // Plantilla propia (Mis plantillas) y testimonios: solo los lee la plantilla 'custom'.
  const [customTemplate, setCustomTemplate] = useState<any>(null);
  const [testimonialsData, setTestimonialsData] = useState<any>(null);
  const [storeLoading, setStoreLoading] = useState(true);
  const [checkoutConfig, setCheckoutConfig] = useState<any>(null);

  // UI State
  const [favorites, setFavorites] = useState<string[]>([]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isFavoritesModalOpen, setIsFavoritesModalOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);

  // Load favorites — keyed by tenant ID to avoid cross-store contamination
  const favoritesKey = `toogo-favorites-${finalTenantId || 'default'}`;

  useEffect(() => {
    const savedFavorites = localStorage.getItem(favoritesKey);
    if (savedFavorites) {
      try {
        setFavorites(JSON.parse(savedFavorites));
      } catch (error) {
        console.error('Error loading favorites:', error);
      }
    } else {
      // Reset when switching tenants
      setFavorites([]);
    }
  }, [favoritesKey]);

  useEffect(() => {
    localStorage.setItem(favoritesKey, JSON.stringify(favorites));
  }, [favorites, favoritesKey]);

  const effectiveSettings = useMemo(() => {
    return storeData?.settings || settings || {};
  }, [storeData?.settings, settings]);

  // Tracking
  const { trackPageView: trackGA4PageView, trackProductView: trackGA4ProductView, trackAddToCart: trackGA4AddToCart } = useGA4Tracking(finalTenantId);
  const { trackPageView: trackFBPageView, trackProductView: trackFBProductView, trackAddToCart: trackFBAddToCart } = useFacebookPixel(finalTenantId, effectiveSettings?.fb_pixel || null);

  useFavicon({
    logoUrl: effectiveSettings?.logo_url,
    plan: tenant?.plan
  });

  useStoreMeta({
    tenant: storeData?.tenant,
    settings: storeData?.settings
  });

  // Load Data
  useEffect(() => {
    const loadStoreData = async () => {
      try {
        setStoreLoading(true);
        console.log('🏪 [useToogoStore] RPC fetch iniciado');

        let result;
        if (forcedTenantId) {
          result = await supabase.rpc('get_public_store_data_demo', { p_tenant_id: forcedTenantId });
        } else {
          let effectiveHost = hostOverride || hostname;
          if (effectiveHost.startsWith('www.') && !effectiveHost.includes('toogo.store')) {
            effectiveHost = effectiveHost.replace('www.', '');
          }
          result = await supabase.rpc('get_public_store_data', { p_host: effectiveHost });
        }

        if (result.error) throw result.error;
        const data = result.data;

        if (!data?.ok) {
          // Handle not found
          setStoreLoading(false);
          return;
        }

        // Patch: Fetch template_id manually because RPC might not return it yet.
        // Start from whatever the RPC returned (if any), so we don't clobber a good
        // value when the table fetch fails due to RLS on anonymous visitors.
        // @ts-ignore
        let templateId: string | undefined = data.settings?.template_id;
        // La RPC ya trae template_id: solo si falta se pide aparte (era otro
        // viaje de red en fila antes de poder pintar la tienda).
        if (!templateId && data?.tenant?.id) {
          const { data: settingsData } = await supabase
            .from('tenant_settings')
            .select('template_id')
            .eq('tenant_id', data.tenant.id)
            .maybeSingle();

          // @ts-ignore
          if (settingsData?.template_id) {
            // @ts-ignore
            templateId = settingsData.template_id;
          }
        }

        // Merge template_id into settings only when we actually have one;
        // otherwise leave the RPC-provided value untouched.
        if (templateId) {
          if (data.settings) {
            data.settings.template_id = templateId;
          } else {
            data.settings = { template_id: templateId };
          }
        }

        setStoreData(data);

        // Process Products logic (duplicated from original Tienda.tsx for brevity, assumed correctly handled)
        // ... (Product normalization logic would go here - simplified for this hook extraction)
        // For this refactor, we assume data.products is usable or we copy the normalization logic

        // --- PRODUCT NORMALIZATION ---
        const rawProducts = data.products || [];
        // Variable products store price_mxn = 0 (base); the real prices live in the
        // variations' price_modifier. Compute the "Desde" price = lowest variation
        // price so the home shows it instead of "Desde $0" (mirrors Catalogo).
        const normalizedProducts = rawProducts.map((product: any) => {
          let finalPrice = product.price_mxn;
          // priceVaries = the variable product's options have DIFFERENT prices, so
          // "Desde" makes sense. If every option costs the same we show a flat price.
          let priceVaries = false;
          if (product.product_type === 'variable' && Array.isArray(product.variations) && product.variations.length > 0) {
            const prices = product.variations
              .map((v: any) => Number(v.price_modifier))
              .filter((p: number) => Number.isFinite(p) && p > 0);
            if (prices.length > 0) {
              finalPrice = Math.min(...prices);
              priceVaries = Math.max(...prices) !== Math.min(...prices);
            }
          }
          return { ...product, price_mxn: Number(finalPrice) || 0, priceVaries };
        });
        setProducts(normalizedProducts);
        // ----------------------------------------------

        // Sin «General» (la categoría vacía de las tiendas nuevas): ver storeCategories.
        setCategories(storefrontCategories(data.categories));

        // Process Visuals
        const visualData = data.visual || [];
        const contacts = visualData.filter((item: any) => item.element_type === 'contact');
        const contactPreferred = contacts.find((item: any) => item.element_id === 'store_contact')
          || contacts.sort((a: any, b: any) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())[0];
        setContactData(contactPreferred?.data || null);

        const bannersItems = visualData.filter((item: any) => item.element_type === 'banner');
        if (bannersItems.length > 0) {
          const sorted = bannersItems.sort((a: any, b: any) => (a.data?.sort || 0) - (b.data?.sort || 0))
            .map((item: any) => ({
              id: item.data?.id || item.element_id,
              image: item.data?.imageUrl || item.data?.image,
              imageTablet: item.data?.imageUrlTablet,
              imageMobile: item.data?.imageUrlMobile,
              title: item.data?.title,
              linkUrl: item.data?.linkUrl,
              position: item.data?.position,
              positionTablet: item.data?.positionTablet,
              positionMobile: item.data?.positionMobile,
              sort: item.data?.sort,
              // Foto de ejemplo hecha por la IA al crear la tienda: sigue siéndolo
              // mientras sea la misma imagen (si el dueño la cambia, ya no).
              demo: !!item.data?.demoUrl && item.data.demoUrl === (item.data?.imageUrl || item.data?.image),
            }));
          // Place each banner at its real slot index (`sort`) so templates that
          // read fixed slots (e.g. banners[3] = banner editorial) keep working even
          // when middle slots are empty — otherwise the array compresses and a
          // later banner is read as an earlier slot.
          const byIndex: any[] = [];
          sorted.forEach((b: any) => {
            const i = typeof b.sort === 'number' ? b.sort : byIndex.length;
            byIndex[i] = b;
          });
          setBanners(byIndex);
        }

        const announcementData = visualData.find((item: any) => item.element_type === 'announcement' && item.element_id === 'top_bar');
        if (announcementData) {
          setAnnouncement(announcementData.data);
        }

        const tickerData = visualData.find((item: any) => item.element_type === 'ticker' && item.element_id === 'ticker_bar');
        if (tickerData) {
          setTicker(tickerData.data);
        }

        const textBannerData = visualData.find((item: any) => item.element_type === 'text_banner' && item.element_id === 'main_text_banner');
        if (textBannerData) {
          setTextBanner(textBannerData.data);
        }

        const heroData = visualData.find((item: any) => item.element_type === 'hero' && item.element_id === 'main_hero');
        if (heroData) {
          setHero(heroData.data);
        }

        const featuredProductsData = visualData.find((item: any) => item.element_type === 'featured_products' && item.element_id === 'featured_grid');
        if (featuredProductsData) {
          setFeaturedProducts((featuredProductsData.data as any).productIds || []);
        }

        const featuredProducts2Data = visualData.find((item: any) => item.element_type === 'featured_products' && item.element_id === 'featured_grid_2');
        if (featuredProducts2Data) {
          setFeaturedProducts2((featuredProducts2Data.data as any).productIds || []);
        }

        const customTemplateRow = visualData.find((item: any) => item.element_type === 'custom_template' && item.element_id === 'active');
        setCustomTemplate(customTemplateRow?.data?.spec || null);

        const testimonialsRow = visualData.find((item: any) => item.element_type === 'testimonials' && item.element_id === 'main_testimonials');
        setTestimonialsData(testimonialsRow?.data || null);

      } catch (error) {
        console.error('❌ [useToogoStore] Error loading data:', error);
      } finally {
        setStoreLoading(false);
      }
    };
    loadStoreData();
  }, [forcedTenantId, hostname, hostOverride]);

  // Actions
  const toggleFavorite = (productId: string) => {
    setFavorites(prev => prev.includes(productId) ? prev.filter(id => id !== productId) : [...prev, productId]);
  };

  const addToCart = (product: any, variation?: any, quantity: number = 1) => {
    // Simplified addItem call
    const price = product.price_mxn || 0;
    const images = (Array.isArray(product.images) ? product.images : [product.image])
      .map((image: string | { url?: string }) => typeof image === 'string' ? image : image?.url)
      .filter(Boolean);
    addItem({
      id: product.id,
      title: product.title || product.name,
      price_mxn: price,
      images,
      stock: product.stock || 10
    });
    trackGA4AddToCart(product, quantity);
    trackFBAddToCart(product, quantity);
    toast({ title: "Producto agregado", description: `${product.title} agregado al carrito` });
  };

  return {
    // Data
    storeData,
    products,
    categories,
    banners,
    contactData,
    announcement,
    ticker,
    textBanner,
    hero,
    featuredProducts,
    featuredProducts2,
    customTemplate,
    testimonialsData,
    effectiveSettings,
    tenant: storeData?.tenant || tenant,
    isLoading: storeLoading,

    // UI State
    favorites,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    isFavoritesModalOpen,
    setIsFavoritesModalOpen,
    productModalOpen,
    setProductModalOpen,
    selectedProduct,
    setSelectedProduct,

    // Actions
    toggleFavorite,
    addToCart,
    toggleCart,
    navigate,

    // Meta (for Tienda.tsx fallback logic)
    forcedTenantId,
    hostname,
    hostOverride
  };
};
