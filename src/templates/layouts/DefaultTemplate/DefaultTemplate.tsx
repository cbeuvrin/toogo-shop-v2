
// @ts-nocheck
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import Autoplay from "embla-carousel-autoplay";
import { ShoppingCart, Heart, Search, Menu, User, Star, ChevronLeft, ChevronRight, ArrowLeft, ArrowRight, MessageCircle, X } from "lucide-react";
import { Link } from "react-router-dom";
import { ProductImageGallery } from "@/components/ui/product-image-gallery";
import { ProductVariationSelector } from "@/components/ui/ProductVariationSelector";
import { ContactSection } from "@/components/ui/ContactSection";
import { ProductCard } from "@/components/ui/ProductCard";
import { AutoCarousel } from "@/components/ui/AutoCarousel";
import { MobileBottomNav } from "@/components/ui/MobileBottomNav";
import { LogoDisplay } from "@/components/ui/LogoDisplay";
import { HamburgerButton } from "@/components/ui/HamburgerButton";
import { CartSidebar } from "@/components/cart/CartSidebar";
import { useHideOnScroll } from "@/hooks/useHideOnScroll";
import { useCart } from "@/contexts/CartContext";
import { heroFontFamily } from "@/lib/heroFonts";
import { makeStyleFor } from "@/lib/heroStyleFor";
import { storeDisplayName } from "@/utils/storeDisplayName";
import { footerTextColors } from "@/utils/contrastColor";
import React, { useState, useEffect } from "react";

export const DefaultTemplate = (props: any) => {
    // Destructure props from useToogoStore
    const {
        storeData,
        products,
        categories,
        banners,
        contactData,
        effectiveSettings,
        favorites,
        toggleFavorite,
        addToCart,
        toggleCart,
        navigate,

        // UI State
        isMobileMenuOpen, setIsMobileMenuOpen,
        isFavoritesModalOpen, setIsFavoritesModalOpen,
        productModalOpen, setProductModalOpen, // Note: mapped to isProductModalOpen in hook? Let's check hook return
        // In Hook: productModalOpen, setProductModalOpen
        // In Original: isProductModalOpen

        selectedProduct, setSelectedProduct,

        // Legal Modal state needs to be local or passed? 
        // Let's keep legal modal local here as it is purely UI
    } = props;

    // Local state for UI logic specific to this template
    const hideNav = useHideOnScroll();
    const { items: cartItems } = useCart();
    const cartItemsCount = cartItems.reduce((acc: number, item: any) => acc + item.quantity, 0);

    // Indico-level per-element styles (hero.styles[key]).
    const els = props.heroStyles || {};
    const styleFor = makeStyleFor(els, {});
    const [currentBanner, setCurrentBanner] = useState(0);
    const [currentPrice, setCurrentPrice] = useState(0);
    const [currentStock, setCurrentStock] = useState(0);
    const [canAddToCart, setCanAddToCart] = useState(false);
    const [selectedVariation, setSelectedVariation] = useState<any>(null);
    const [legalModalOpen, setLegalModalOpen] = useState<string | null>(null);
    const footerBg = props.sectionBg?.footer || effectiveSettings?.footer_bg_color || '#f9fafb';
    const footerCol = footerTextColors(footerBg);

    // Auto-slide banners
    useEffect(() => {
        if (banners && banners.length > 1) {
            const interval = setInterval(() => {
                setCurrentBanner(prev => (prev + 1) % banners.length);
            }, 5000);
            return () => clearInterval(interval);
        }
    }, [banners]);

    const nextBanner = () => setCurrentBanner(prev => (prev + 1) % banners.length);
    const prevBanner = () => setCurrentBanner(prev => (prev - 1 + banners.length) % banners.length);

    const handleSearchSubmit = (query: string) => {
        navigate(`/catalogo?search=${encodeURIComponent(query)}`);
    };

    const scrollToContact = () => {
        const contactSection = document.getElementById('contact-section');
        if (contactSection) {
            contactSection.scrollIntoView({ behavior: 'smooth' });
        }
        setIsMobileMenuOpen(false);
    };

    // Helper for products formatting (same as original)
    const formattedProducts = products?.map((product: any) => {
        return {
            id: product.id,
            name: product.title || product.name,
            title: product.title || product.name,
            sku: product.sku,
            price: product.price_mxn,
            price_mxn: product.price_mxn,
            sale_price_mxn: product.sale_price_mxn,
            product_type: product.product_type,
            image: Array.isArray(product.images) && product.images.length > 0 ? (typeof product.images[0] === 'string' ? product.images[0] : product.images[0]?.url || "/placeholder.svg") : "/placeholder.svg",
            images: Array.isArray(product.images) && product.images.length > 0 ? product.images.map(img => (typeof img === 'string' ? img : img?.url || "/placeholder.svg")) : ["/placeholder.svg"],
            description: product.description || "",
            stock: product.stock || 0,
            features: product.features || [],
            variations: product.variations || []
        };
    }) || [];

    // Vista de catálogo (/catalogo): misma barra y menú que la portada, sin el banner
    // de la portada; título con la categoría, filtros y la cuadrícula de productos.
    const isCatalog = props.view === 'catalog';
    const urlCategory = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('category') : null;
    const isActiveCat = (cat: any) => !!urlCategory && (urlCategory === cat.slug || urlCategory === cat.id || urlCategory === cat.name?.toLowerCase());
    const goCatalog = (cat?: any) => {
        const p = new URLSearchParams();
        const host = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('host') : null;
        if (host) p.set('host', host);
        if (cat) p.set('category', cat.slug || cat.name.toLowerCase());
        navigate(`/catalogo${p.toString() ? `?${p}` : ''}`);
    };

    // "Más vendidos": hand-picked featured products when chosen in the editor,
    // otherwise the first 8 products as fallback.
    const featuredIds = props.featuredProducts;
    const bestSellers = (featuredIds && featuredIds.length > 0)
        ? featuredIds.map((id: string) => formattedProducts.find((p: any) => p.id === id)).filter(Boolean)
        : formattedProducts.slice(0, 8);
    const categoriesWithProducts = categories?.filter((category: any) => category.show_on_home !== false).map((category: any) => ({
        id: category.id,
        name: category.name,
        slug: category.slug,
        products: formattedProducts.filter(product => {
            const productFromOriginal = products?.find(p => p.id === product.id);
            return productFromOriginal?.categories?.some((cat: any) => cat.id === category.id);
        }).slice(0, 8)
    })).filter(cat => cat.products.length > 0) || [];

    // Modal handlers
    const openProductModalLocal = (product: any) => {
        // Como las otras 9 plantillas: usar el ProductDetailModal compartido de
        // Tienda.tsx (descripción, precio, características, WhatsApp). Se le pasa
        // el producto original del RPC, no el formateado, para no perder campos
        // como cta_label o pricing_mode. El diálogo local de abajo queda solo
        // como respaldo si alguien renderiza esta plantilla sin onProductClick.
        if (props.onProductClick) {
            const raw = products?.find((p: any) => p.id === product.id);
            props.onProductClick(raw || product);
            return;
        }
        setSelectedProduct(product);
        setProductModalOpen(true);
        setSelectedVariation(null);
        if (product.product_type === 'variable') {
            setCurrentStock(0);
            setCurrentPrice(0);
            setCanAddToCart(false);
        } else {
            const initialStock = product.stock || 0;
            setCurrentStock(initialStock);
            setCurrentPrice(0);
            setCanAddToCart(initialStock > 0);
        }
    };

    const closeProductModalLocal = () => {
        setProductModalOpen(false);
        setSelectedProduct(null);
    };

    const getLegalContent = (type: string) => {
        const storeName = storeData?.tenant?.name || "Tienda";
        if (type === 'terms') {
            if (effectiveSettings?.terms_text) return <div className="text-sm text-gray-600 whitespace-pre-wrap">{effectiveSettings.terms_text}</div>;
            return <div className="space-y-4 text-sm text-gray-600"><p>Términos por defecto...</p></div>; // Simplified for brevity
        }
        if (type === 'privacy') {
            if (effectiveSettings?.privacy_text) return <div className="text-sm text-gray-600 whitespace-pre-wrap">{effectiveSettings.privacy_text}</div>;
            return <div className="space-y-4 text-sm text-gray-600"><p>Privacidad por defecto...</p></div>;
        }
        return null;
    };

    return (
        <div className="min-h-screen" style={{ backgroundColor: effectiveSettings?.store_background_color || '#ffffff' }}>
            <header className={`sticky top-0 z-50 border-b border-gray-200 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${hideNav ? '-translate-y-full opacity-0' : 'translate-y-0 opacity-100'}`} style={{ backgroundColor: props.sectionBg?.navbar || effectiveSettings?.navbar_bg_color || '#ffffff' }}>
                <div className="container mx-auto px-4 py-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-4">
                            <LogoDisplay logoUrl={effectiveSettings?.logo_url} logoSize={effectiveSettings?.logo_size} logoSizeMobile={(effectiveSettings as any)?.logo_size_mobile} logoSizeTablet={(effectiveSettings as any)?.logo_size_tablet} tenantId={storeData?.tenant?.id} fallbackText={storeData?.tenant?.name || "LOGO"} disableFetch={true} />
                        </div>
                        <div className="hidden md:flex items-center flex-1 max-w-md mx-8">
                            <div className="relative w-full">
                                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2" style={{ color: effectiveSettings?.header_icon_color || '#6b7280', width: `${20 * (effectiveSettings?.header_icon_scale || 1.0)}px`, height: `${20 * (effectiveSettings?.header_icon_scale || 1.0)}px` }} />
                                <Input placeholder={els?.searchBar?.text || "Buscar productos..."} className="border-2 pl-10" onKeyDown={(e) => { if (e.key === 'Enter') handleSearchSubmit(e.currentTarget.value); }}
                                    style={{
                                        height: `${40 * (effectiveSettings?.header_icon_scale || 1.0)}px`,
                                        fontSize: `${14 * (effectiveSettings?.header_icon_scale || 1.0)}px`,
                                        backgroundColor: 'transparent',
                                        ...styleFor('searchBar')
                                    }}
                                />
                            </div>
                        </div>
                        <div className="flex items-center space-x-3">
                            <Button variant="ghost" size="icon" className="relative" onClick={() => setIsFavoritesModalOpen(true)}>
                                <Heart style={{ color: effectiveSettings?.header_icon_color || '#6b7280', width: `${20 * (effectiveSettings?.header_icon_scale || 1.0)}px`, height: `${20 * (effectiveSettings?.header_icon_scale || 1.0)}px` }} />
                                {(favorites?.length ?? 0) > 0 && <Badge variant="destructive" className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs">{favorites?.length}</Badge>}
                            </Button>
                            <HamburgerButton
                                isOpen={isMobileMenuOpen}
                                onClick={() => setIsMobileMenuOpen(true)}
                                count={props.hamburgerCount || 3}
                                thickness={props.hamburgerThickness || 2}
                                size={(props.hamburgerSize || 20) * (effectiveSettings?.header_icon_scale || 1.0)}
                                color={effectiveSettings?.header_icon_color || '#6b7280'}
                            />
                        </div>
                    </div>
                </div>
            </header>

            {/* El menú va fuera del <header>: el header se esconde con transform y
                un elemento fixed adentro se mediría contra él, no contra la pantalla
                (el panel blanco se cortaba a la altura del header). */}
                {isMobileMenuOpen && <div className="fixed inset-0 z-[60] bg-black bg-opacity-50" onClick={() => setIsMobileMenuOpen(false)}>
                    <div className="fixed right-0 top-0 h-full w-80 max-w-[85vw] bg-white shadow-lg" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between p-4 border-b">
                            <h2 className="text-xl font-semibold text-gray-900">Menú</h2>
                            <Button variant="ghost" size="icon" onClick={() => setIsMobileMenuOpen(false)}><X className="h-5 w-5" /></Button>
                        </div>
                        <div className="p-4">
                            <nav className="space-y-4">
                                <Link to="/catalogo" className="block py-3 text-lg text-gray-700 hover:text-gray-900 border-b border-gray-100" onClick={() => setIsMobileMenuOpen(false)}>Catálogo</Link>
                                <button onClick={scrollToContact} className="block py-3 text-lg text-gray-700 hover:text-gray-900 border-b border-gray-100 w-full text-left">Contacto</button>
                                <a href="/terminos-condiciones" target="_blank" rel="noopener noreferrer" className="block py-3 text-lg text-gray-700 hover:text-gray-900 border-b border-gray-100 w-full text-left">Términos y Condiciones</a>
                                <a href="/politica-privacidad" target="_blank" rel="noopener noreferrer" className="block py-3 text-lg text-gray-700 hover:text-gray-900 border-b border-gray-100 w-full text-left">Política de Privacidad</a>
                            </nav>
                        </div>
                    </div>
                </div>}

            {/* checkoutConfig=null es correcto: CheckoutModal carga la config de pago
                desde el RPC público cuando no recibe una precargada (funciona para compradores anónimos). */}
            <CartSidebar checkoutConfig={null} />

            <div className="hidden md:block fixed bottom-4 right-4 z-40">
                <Button onClick={toggleCart} className="w-12 h-12 rounded-full bg-black hover:bg-gray-800 text-white shadow-lg flex items-center justify-center relative">
                    <ShoppingCart className="w-5 h-5" />
                    {cartItemsCount > 0 && (
                        <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] min-w-5 h-5 px-1 flex items-center justify-center rounded-full font-bold">
                            {cartItemsCount}
                        </span>
                    )}
                </Button>
            </div>

            {!isCatalog && banners && banners.length > 0 && <section className="relative w-full aspect-[4/3] sm:aspect-[16/10] lg:aspect-[8/3] overflow-hidden bg-gray-100">
                <div className="relative w-full h-full">
                    {banners.map((banner: any, index: number) => <div key={banner.id} className={`absolute inset-0 transition-opacity duration-500 bg-no-repeat bg-center bg-cover ${index === currentBanner ? "opacity-100" : "opacity-0"}`} style={{ backgroundImage: `url(${banner.image})`, backgroundPosition: banner.position || 'center' }} />)}
                </div>
                {banners.length > 1 && <>
                    <Button variant="ghost" size="icon" className="absolute left-4 top-1/2 transform -translate-y-1/2 bg-white/20 hover:bg-white/40 text-white" onClick={prevBanner}><ChevronLeft className="w-6 h-6" /></Button>
                    <Button variant="ghost" size="icon" className="absolute right-4 top-1/2 transform -translate-y-1/2 bg-white/20 hover:bg-white/40 text-white" onClick={nextBanner}><ChevronRight className="w-6 h-6" /></Button>
                </>}
            </section>}

            {/* Products area — background editable via sectionBg.section1 */}
            {isCatalog && <div style={{ backgroundColor: props.sectionBg?.section1 || undefined }}>
                <main className="container mx-auto px-4 py-8 md:py-12 min-h-[60vh]">
                    <h1 className="text-3xl md:text-4xl font-bold mb-2" style={styleFor('sectionTitle1')}>{props.catalogTitle || 'Catálogo'}</h1>
                    <p className="text-sm text-gray-500 mb-6">{formattedProducts.length === 1 ? '1 producto' : `${formattedProducts.length} productos`}</p>
                    <div className="flex flex-wrap gap-2 mb-8">
                        <button onClick={() => goCatalog()} className={`rounded-full border px-4 py-1.5 text-sm transition ${!urlCategory ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-gray-500'}`}>Todos</button>
                        {categories?.filter((cat: any) => !cat.parent_id && cat.show_on_home !== false).map((cat: any) => (
                            <button key={cat.id} onClick={() => goCatalog(cat)} className={`rounded-full border px-4 py-1.5 text-sm transition ${isActiveCat(cat) ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-gray-500'}`}>{cat.name}</button>
                        ))}
                    </div>
                    {formattedProducts.length > 0 ? (
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                            {formattedProducts.map((product: any) => (
                                <ProductCard key={product.id} product={product} onProductClick={openProductModalLocal} onToggleFavorite={toggleFavorite} favorites={favorites} hoverColor={effectiveSettings?.product_card_hover_color} cardBgColor={effectiveSettings?.product_card_bg_color} />
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-20 text-gray-500">
                            <p className="text-lg">No se encontraron productos.</p>
                            <button onClick={() => goCatalog()} className="mt-2 text-sm underline">Ver todo el catálogo</button>
                        </div>
                    )}
                </main>
            </div>}

            {!isCatalog && <div style={{ backgroundColor: props.sectionBg?.section1 || undefined }}>
                {bestSellers.length > 0 && <div className="relative -mt-8 md:-mt-20 z-10 w-full px-4 pt-8 pb-4">
                    <AutoCarousel title="Más vendidos" products={bestSellers} isBestSellers={true} onProductClick={openProductModalLocal} onToggleFavorite={toggleFavorite} favorites={favorites} hoverColor={effectiveSettings?.product_card_hover_color} cardBgColor={effectiveSettings?.product_card_bg_color} />
                </div>}

                <main className="container mx-auto px-4 py-8 space-y-12">
                    {categoriesWithProducts.map(category => <AutoCarousel key={category.name} title={els?.[`sectionTitle_${category.id}`]?.text || category.name} products={category.products} onProductClick={openProductModalLocal} onViewMore={() => navigate(`/catalogo?category=${category.slug || category.name}`)} onToggleFavorite={toggleFavorite} favorites={favorites} hoverColor={effectiveSettings?.product_card_hover_color} cardBgColor={effectiveSettings?.product_card_bg_color} titleStyle={styleFor(`sectionTitle_${category.id}`)} viewMoreText={els?.viewMore?.text || undefined} viewMoreStyle={styleFor('viewMore')} />)}
                </main>
            </div>}

            {/* Modals */}
            <Dialog open={productModalOpen} onOpenChange={closeProductModalLocal}>
                <DialogContent className="w-[95%] sm:w-[80%] lg:max-w-4xl max-h-[90vh] overflow-y-auto rounded-[15px]">
                    {selectedProduct && (
                        <div className="grid md:grid-cols-2 gap-8">
                            {/* Product Variation Logic & Details here... simplified for artifact size limit, but full logic must exist */}
                            <div className="space-y-4">
                                <ProductImageGallery images={selectedProduct.images} productName={selectedProduct.name} />
                            </div>
                            <div className="space-y-6">
                                <h3 className="font-bold text-gray-900 text-xl">{selectedProduct.name}</h3>
                                <ProductVariationSelector productId={selectedProduct.id} variations={selectedProduct.variations} onPriceChange={setCurrentPrice} onStockChange={setCurrentStock} onVariationComplete={setCanAddToCart} onVariationChange={setSelectedVariation} />
                                {/* Add to Cart Button Logic */}
                                <Button onClick={() => addToCart(selectedProduct, selectedVariation)} disabled={selectedProduct.product_type === 'variable' && !canAddToCart} className="w-full">
                                    {selectedProduct.product_type === 'variable' && !canAddToCart ? 'Selecciona opciones' : 'Agregar al carrito'}
                                </Button>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {/* Antes del pie, en la portada: las opiniones de la tienda (si las hay). */}
            {!isCatalog && props.beforeFooter}

            {/* Pie también en celular (antes estaba oculto y la tienda terminaba sin
                contacto ni avisos legales). */}
            <footer style={{ backgroundColor: footerBg }}>
                <ContactSection contactData={contactData} backgroundColor={props.sectionBg?.footer || effectiveSettings?.footer_bg_color} iconColor={effectiveSettings?.footer_icon_color} iconScale={effectiveSettings?.footer_icon_scale} />
                <div className="container mx-auto px-4 py-6 border-t flex flex-col md:flex-row items-center justify-between gap-3 text-xs" style={{ color: footerCol.muted, borderColor: footerCol.border }}>
                    <p className="text-center md:text-left">© {new Date().getFullYear()} {storeDisplayName(effectiveSettings, storeData)}. Todos los derechos reservados.</p>
                    <div className="flex gap-5">
                        <a href="/terminos-condiciones" target="_blank" rel="noopener noreferrer" className="hover:opacity-70">Términos</a>
                        <a href="/politica-privacidad" target="_blank" rel="noopener noreferrer" className="hover:opacity-70">Privacidad</a>
                    </div>
                </div>
            </footer>
            <MobileBottomNav contactData={contactData} cartItemsCount={cartItemsCount} onCartClick={toggleCart} onSearchSubmit={handleSearchSubmit} />
        </div>
    );
}
