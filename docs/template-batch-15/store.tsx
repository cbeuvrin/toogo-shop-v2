import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/components/AuthProvider';
import { TenantProvider } from '@/contexts/TenantContext';
import { CartProvider } from '@/contexts/CartContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/toaster';
import { TemplateRenderer } from '@/pages/Tienda';
import { ProductDetailModal } from '@/templates/productDetail/ProductDetailModal';
import { getTemplateEditorConfig } from '@/templates/editorConfig';
import '@/index.css';

const asset = '/assets/templates/demos/';
const designs = ['aurora', 'terracota', 'orbita', 'bazar', 'glow'];
const art = (i: number, color = '#DACCB9') => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="${color}"/><ellipse cx="400" cy="825" rx="220" ry="32" fill="#000" opacity=".08"/><rect x="255" y="320" width="290" height="485" rx="75" fill="${['#8963A8', '#AA694E', '#2F51DF'][i % 3]}"/><rect x="340" y="220" width="120" height="125" rx="10" fill="#E5D6B7"/><rect x="292" y="455" width="216" height="175" rx="3" fill="#FAF5E9"/><text x="400" y="540" text-anchor="middle" fill="#3C322F" font-family="Georgia" font-size="32">TOOGO</text><text x="400" y="585" text-anchor="middle" fill="#3C322F" font-size="18">COLECCIÓN ${i + 1}</text></svg>`);

export default function LocalStore() {
  const location = useLocation(), navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const variant = designs.includes(query.get('design') || '') ? query.get('design')! : 'aurora';
  const glow = variant === 'glow', bazar = variant === 'bazar', reference = glow || bazar;
  const config = getTemplateEditorConfig(variant);
  const groups = glow ? ['Cuadernos', 'Plumas', 'Agendas'] : bazar ? ['Mujer', 'Hombre', 'Accesorios'] : ['Rostro', 'Cuerpo'];
  const pictures = glow ? ['glow-cuadernos.webp', 'glow-plumas.webp', 'glow-agendas.webp', 'glow-cuadernos.webp', 'glow-plumas.webp', 'glow-agendas.webp'] : ['bazar-chaqueta.webp', 'bazar-sueter.webp', 'bazar-jeans.webp', 'bazar-lentes.webp'];
  const categories = groups.map((name, i) => ({ id: 'cat-' + i, name, slug: name.toLowerCase(), show_on_home: true, showOnHome: true, ...(glow ? { imageUrl: asset + pictures[i] } : {}) }));
  const names = glow ? ['Cuaderno Ondas', 'Plumas Pastel', 'Agenda Nube', 'Cuaderno Floral', 'Set de plumas', 'Agenda de ideas'] : bazar ? ['Chaqueta de piel', 'Suéter tejido', 'Jeans vintage', 'Lentes de sol'] : ['Sérum esencial', 'Bálsamo suave', 'Kit de cuidado', 'Aceite botánico', 'Crema de manos', 'Jabón natural'];
  const products = names.map((title, i) => ({ id: variant + '-product-' + i, title, name: title, slug: 'pieza-' + i, description: glow ? 'Papelería para tus próximas ideas.' : bazar ? 'Una pieza seleccionada para darle otra vida a tu estilo.' : 'Una pieza de nuestra colección de muestra.', price_mxn: reference ? glow ? 149 + i * 40 : 349 + i * 100 : 120 + i * 90, sale_price_mxn: i === 1 ? glow ? 159 : bazar ? 399 : 150 : null, stock: 10, product_type: 'simple', status: 'active', images: [{ url: reference ? asset + pictures[i] : art(i), id: 'image-' + i, sort: 0 }], categories: [categories[i % categories.length]], variations: [] }));
  const [product, setProduct] = useState<(typeof products)[number] | null>(null);
  const storeName = glow ? 'glow' : bazar ? 'bazar segunda vida' : variant === 'orbita' ? 'ÓRBITA' : variant.toUpperCase();
  const settings = { template_id: variant, store_name: storeName, logo_size: 3.5 };
  const hero = { title: config.elements.title.defaultText, message: config.elements.message.defaultText, styles: {}, sectionBg: {} };
  const banners = reference ? [{ id: 'banner-0', sort: 0, imageUrl: asset + (glow ? 'glow-hero.webp' : 'bazar-hero.webp'), position: 'center center' }] : [{ id: 'banner-0', sort: 0, imageUrl: art(0, '#DAD2E7'), position: '50% 35%' }, { id: 'banner-1', sort: 1, imageUrl: art(1, '#E4D9C5'), position: 'center' }];
  const isCatalog = query.get('view') === 'catalog';
  const filtered = isCatalog ? products.filter(p => (!query.get('search') || p.title.toLowerCase().includes(query.get('search')!.toLowerCase())) && (!query.get('category') || p.categories.some(c => c.slug === query.get('category')))) : products;
  const catalogTitle = categories.find(c => c.slug === query.get('category'))?.name || (query.get('search') ? `Resultados para «${query.get('search')}»` : 'Catálogo');
  const localNavigate = (target: string) => {
    const next = new URL(target, window.location.origin);
    const params = new URLSearchParams({ design: variant, host: `preview-${variant}.example.test` });
    if (next.pathname === '/catalogo') params.set('view', 'catalog');
    for (const key of ['search', 'category']) if (next.searchParams.get(key)) params.set(key, next.searchParams.get(key)!);
    navigate(location.pathname + '?' + params);
    window.scrollTo(0, 0);
  };
  return <><TemplateRenderer effectiveSettings={settings} storeData={{ settings, tenant: { name: storeName } }} products={filtered} categories={categories} banners={banners} hero={hero} view={isCatalog ? 'catalog' : 'home'} catalogTitle={catalogTitle} catalogCount={filtered.length} featuredProducts={products.map(p => p.id)} contactData={{ email: 'hola@example.test', whatsapp: '', address: '', facebook: '', instagram: '' }} onProductClick={setProduct} navigate={localNavigate} /><ProductDetailModal open={!!product} product={product} effectiveSettings={settings} onOpenChange={open => { if (!open) setProduct(null); }} /><Toaster /></>;
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TooltipProvider><AuthProvider><TenantProvider><CartProvider><BrowserRouter><LocalStore /></BrowserRouter></CartProvider></TenantProvider></AuthProvider></TooltipProvider></QueryClientProvider>);
