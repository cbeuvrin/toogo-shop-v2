// Página de prueba de check.mjs: dibuja un diseño del catálogo con datos de
// muestra y colores guardados «malos» (los que deja otro diseño, el editor o
// el Estudio), para comprobar que el título de la portada se sigue leyendo.
// Parámetros: ?design=<id del catálogo>&caso=blanco|oscuro|fondo-oscuro|largo
// (y ?titulo=... para probar a mano un título cualquiera; \n corta la línea;
// ?tienda=... para el nombre de la tienda, que sin logo de imagen es el logo de texto)
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/components/AuthProvider';
import { TenantProvider } from '@/contexts/TenantContext';
import { CartProvider } from '@/contexts/CartContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TemplateRenderer } from '@/pages/Tienda';
import '@/index.css';

const query = new URLSearchParams(window.location.search);
const design = query.get('design') || 'default';
const caso = query.get('caso') || 'blanco';
const storeName = query.get('tienda') || 'Tienda de prueba';

// blanco: título blanco (el que el Estudio pone para la foto) con fondo claro.
// oscuro: título casi negro con fondo claro (sobre foto no se lee).
// fondo-oscuro: el vendedor oscureció la portada y el título quedó casi negro.
// largo: título con palabras largas (como «ZAPATOS MINIMALISTAS» que escribe la IA),
// para comprobar que no se sale de su lugar.
const CASOS: Record<string, { text: string; background: string; heroBg?: string; title?: string }> = {
  blanco: { text: '#FFFFFF', background: '#FFFFFF' },
  largo: { text: '#FFFFFF', background: '#FFFFFF', title: 'Título de prueba: electrodomésticos\nminimalistas en dos líneas' },
  oscuro: { text: '#1F2937', background: '#FFFFFF' },
  'fondo-oscuro': { text: '#1F2937', background: '#111111', heroBg: '#111111' },
};
const c = CASOS[caso] || CASOS.blanco;

const asset = '/assets/templates/demos/';
const pictures = ['bazar-chaqueta.webp', 'bazar-sueter.webp', 'bazar-jeans.webp', 'bazar-lentes.webp'];
const categories = ['Mujer', 'Hombre', 'Accesorios'].map((name, i) => ({ id: `cat-${i}`, name, slug: name.toLowerCase(), show_on_home: true, showOnHome: true }));
const products = ['Chaqueta', 'Suéter', 'Jeans', 'Lentes'].map((title, i) => ({
  id: `p-${i}`, title, name: title, slug: `p-${i}`, description: 'Producto de muestra.',
  price_mxn: 300 + i * 100, sale_price_mxn: null, stock: 10, product_type: 'simple', status: 'active',
  images: [{ url: asset + pictures[i], id: `img-${i}`, sort: 0 }], categories: [categories[i % 3]], variations: [],
}));
const settings = {
  template_id: design, store_name: storeName, logo_size: 3.5,
  primary_color: '#2671DE', secondary_color: '#FACC15', store_background_color: c.background,
};
const textStyle = { color: c.text };
const hero = {
  title: query.get('titulo')?.replace(/\\n/g, '\n') || c.title || 'Título de prueba\nen dos líneas',
  message: 'Un mensaje corto de prueba para la portada.',
  styles: { title: textStyle, eyebrow: textStyle, message: textStyle, subtitle: textStyle },
  sectionBg: c.heroBg ? { hero: c.heroBg } : {},
};
const banners = [0, 1].map((i) => ({ id: `banner-${i}`, sort: i, imageUrl: asset + 'bazar-hero.webp', image: asset + 'bazar-hero.webp', position: 'center center' }));

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <TooltipProvider><AuthProvider><TenantProvider><CartProvider><BrowserRouter>
      <TemplateRenderer
        effectiveSettings={settings} storeData={{ settings, tenant: { name: storeName } }}
        products={products} categories={categories} banners={banners} hero={hero} view="home"
        featuredProducts={products.map((p) => p.id)}
        contactData={{ email: 'hola@example.test', whatsapp: '', address: '', facebook: '', instagram: '' }}
        onProductClick={() => {}} navigate={() => {}}
      />
    </BrowserRouter></CartProvider></TenantProvider></AuthProvider></TooltipProvider>
  </QueryClientProvider>,
);
