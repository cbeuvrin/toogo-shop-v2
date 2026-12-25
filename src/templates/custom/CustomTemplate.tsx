/* eslint-disable @typescript-eslint/no-explicit-any */
import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, CreditCard, Gift, Headphones, Heart, Search, ShoppingCart, Star, Truck, X } from 'lucide-react';
import { ProductCard } from '@/components/ui/ProductCard';
import { AutoCarousel } from '@/components/ui/AutoCarousel';
import { ContactSection } from '@/components/ui/ContactSection';
import { MobileBottomNav } from '@/components/ui/MobileBottomNav';
import { LogoDisplay } from '@/components/ui/LogoDisplay';
import { HamburgerButton } from '@/components/ui/HamburgerButton';
import { CartSidebar } from '@/components/cart/CartSidebar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useHideOnScroll } from '@/hooks/useHideOnScroll';
import { useCart } from '@/contexts/CartContext';
import { heroFontFamily } from '@/lib/heroFonts';
import { mixHex, normalizeSpec, readableOn, type BenefitIcon, type Height, type SpecSection, type TemplateSpec } from './spec';

// Plantilla propia: pinta la receta (TemplateSpec) con bloques. Recibe los
// mismos props que las otras plantillas (useToogoStore / vista previa) más
// `spec`. Si la receta trae algo raro, normalizeSpec la deja usable.

const RADIUS = {
  recto: { box: 'rounded-none', btn: 'rounded-none', chip: 'rounded-none' },
  suave: { box: 'rounded-xl', btn: 'rounded-lg', chip: 'rounded-lg' },
  redondo: { box: 'rounded-[28px]', btn: 'rounded-full', chip: 'rounded-full' },
} as const;

const HERO_H: Record<Height, string> = {
  bajo: 'min-h-[260px] md:min-h-[340px]',
  medio: 'min-h-[380px] md:min-h-[500px]',
  alto: 'min-h-[500px] md:min-h-[660px]',
};
const BANNER_H: Record<Height, string> = {
  bajo: 'aspect-[3/1] md:aspect-[5/1]',
  medio: 'aspect-[2/1] md:aspect-[3/1]',
  alto: 'aspect-[4/3] md:aspect-[2/1]',
};
const COLS: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-2 md:grid-cols-3',
  4: 'grid-cols-2 md:grid-cols-4',
};
const ICONS: Record<BenefitIcon, typeof Truck> = { envio: Truck, pago: CreditCard, calidad: BadgeCheck, soporte: Headphones, regalo: Gift, estrella: Star };

const imageOf = (p: any): string => {
  const first = Array.isArray(p?.images) ? p.images[0] : null;
  return (typeof first === 'string' ? first : first?.url) || p?.image || p?.image_url || '/placeholder.svg';
};

export const CustomTemplate = (props: any) => {
  const spec: TemplateSpec = useMemo(() => normalizeSpec(props.spec), [props.spec]);
  const { storeData, products = [], categories = [], banners = [], contactData, effectiveSettings, favorites = [], toggleFavorite, toggleCart, navigate, isMobileMenuOpen, setIsMobileMenuOpen, isFavoritesModalOpen, setIsFavoritesModalOpen } = props;
  const { theme, header, footer } = spec;
  const R = RADIUS[theme.radius];
  const hideNav = useHideOnScroll();
  const { items: cartItems } = useCart();
  const cartCount = (cartItems || []).reduce((acc: number, it: any) => acc + (it.quantity || 0), 0);
  const [search, setSearch] = useState('');

  const go = (to: string) => { if (navigate) navigate(to); };
  const headingFont = heroFontFamily(theme.headingFont);
  const bodyFont = heroFontFamily(theme.bodyFont);
  const heading: CSSProperties = headingFont ? { fontFamily: headingFont } : {};
  const storeName = storeData?.tenant?.name || effectiveSettings?.store_name || 'Mi tienda';
  const primaryBtn: CSSProperties = { backgroundColor: theme.primary, color: readableOn(theme.primary) };

  const formatted = useMemo(() => (products || []).map((p: any) => ({
    id: p.id,
    name: p.title || p.name,
    title: p.title || p.name,
    slug: p.slug,
    price: p.price_mxn,
    price_mxn: p.price_mxn,
    sale_price_mxn: p.sale_price_mxn,
    product_type: p.product_type,
    image: imageOf(p),
    images: Array.isArray(p.images) && p.images.length ? p.images.map((i: any) => (typeof i === 'string' ? i : i?.url || '/placeholder.svg')) : [imageOf(p)],
    description: p.description || '',
    stock: p.stock || 0,
    features: p.features || [],
    variations: p.variations || [],
    categoryIds: (p.categories || []).map((c: any) => c.id),
    categoryNames: (p.categories || []).map((c: any) => (c.name || '').toLowerCase()),
  })), [products]);

  const visibleCategories = useMemo(() => (categories || []).filter((c: any) => c.show_on_home !== false), [categories]);

  const openProduct = (p: any) => {
    if (props.onProductClick) {
      const raw = (products || []).find((x: any) => x.id === p.id);
      props.onProductClick(raw || p);
    } else if (p.slug) {
      go(`/product/${p.slug}`);
    }
  };

  const productsFor = (s: Extract<SpecSection, { type: 'productos' }>) => {
    let list = formatted;
    if (s.source === 'destacados') {
      const ids: string[] = props.featuredProducts || [];
      const picked = ids.map((id) => formatted.find((p: any) => p.id === id)).filter(Boolean);
      list = picked.length ? picked : formatted;
    } else if (s.source === 'nuevos') {
      const marked = formatted.filter((p: any) => (p.features || []).includes('new_arrival'));
      list = marked.length ? marked : [...formatted].reverse();
    } else if (s.source === 'categoria' && s.categoria) {
      const wanted = s.categoria.toLowerCase();
      const cat = visibleCategories.find((c: any) => (c.name || '').toLowerCase() === wanted || c.slug === wanted);
      list = formatted.filter((p: any) => (cat && p.categoryIds.includes(cat.id)) || p.categoryNames.includes(wanted));
    }
    return list.slice(0, s.limit);
  };

  const cardProps = {
    onProductClick: openProduct,
    onToggleFavorite: toggleFavorite,
    favorites,
    hoverColor: theme.primary,
    cardBgColor: effectiveSettings?.product_card_bg_color || (readableOn(theme.background) === '#FFFFFF' ? mixHex(theme.background, '#FFFFFF', 0.08) : '#FFFFFF'),
  };

  const sectionTitle = (text: string, align: 'izquierda' | 'centro' = 'izquierda') =>
    text ? <h2 className={`mb-6 text-2xl font-bold tracking-tight md:text-3xl ${align === 'centro' ? 'text-center' : ''}`} style={heading}>{text}</h2> : null;

  const render = (s: SpecSection): ReactNode => {
    switch (s.type) {
      case 'anuncio': {
        const bg = s.bg || theme.primary;
        return <div key={s.id} className="px-4 py-2 text-center text-xs font-medium tracking-wide md:text-sm" style={{ backgroundColor: bg, color: readableOn(bg) }}>{s.text}</div>;
      }
      case 'hero':
        return <Fragment key={s.id}>{renderHero(s)}</Fragment>;
      case 'categorias':
        return <Fragment key={s.id}>{renderCategories(s)}</Fragment>;
      case 'productos': {
        const list = productsFor(s);
        if (!list.length) return null;
        if (s.variant === 'carrusel') {
          return (
            <section key={s.id} className="w-full px-4 py-10">
              <AutoCarousel title={s.title} products={list} onProductClick={openProduct} onToggleFavorite={toggleFavorite} favorites={favorites} hoverColor={theme.primary} cardBgColor={cardProps.cardBgColor} onViewMore={() => go('/catalogo')} titleStyle={heading} />
            </section>
          );
        }
        if (s.variant === 'destacado') {
          const [first, ...rest] = list;
          return (
            <section key={s.id} className="container mx-auto px-4 py-10">
              {sectionTitle(s.title)}
              <div className="grid gap-6 md:grid-cols-2">
                <button onClick={() => openProduct(first)} className={`group relative overflow-hidden text-left ${R.box}`} style={{ backgroundColor: theme.secondary }}>
                  <img src={first.image} alt={first.name} className="aspect-square w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-5 text-white">
                    <p className="text-lg font-semibold" style={heading}>{first.name}</p>
                    <p className="text-sm opacity-90">${Number(first.price || 0).toLocaleString('es-MX')}</p>
                  </div>
                </button>
                <div className="grid grid-cols-2 gap-4">
                  {rest.slice(0, 4).map((p: any) => <ProductCard key={p.id} product={p} {...cardProps} />)}
                </div>
              </div>
            </section>
          );
        }
        return (
          <section key={s.id} className="container mx-auto px-4 py-10">
            {sectionTitle(s.title)}
            <div className={`grid gap-4 md:gap-6 ${COLS[s.columns]}`}>
              {list.map((p: any) => <ProductCard key={p.id} product={p} {...cardProps} />)}
            </div>
          </section>
        );
      }
      case 'banner': {
        const b = banners?.[s.slot] || banners?.find?.(Boolean);
        if (!b?.image) return null;
        return (
          <section key={s.id} className="container mx-auto px-4 py-6">
            <div className={`w-full overflow-hidden bg-cover bg-center ${BANNER_H[s.height]} ${R.box}`} style={{ backgroundImage: `url(${b.image})`, backgroundPosition: b.position || 'center' }} role="img" aria-label={b.title || 'Banner'} />
          </section>
        );
      }
      case 'texto': {
        const bg = s.bg || undefined;
        const fg = bg ? readableOn(bg) : theme.text;
        return (
          <section key={s.id} className="px-4 py-14" style={{ backgroundColor: bg, color: fg }}>
            <div className={`container mx-auto max-w-3xl ${s.align === 'centro' ? 'text-center' : ''}`}>
              {s.title && <h2 className="mb-4 text-3xl font-bold tracking-tight md:text-4xl" style={heading}>{s.title}</h2>}
              {s.body && <p className="whitespace-pre-wrap text-base leading-relaxed opacity-90 md:text-lg">{s.body}</p>}
            </div>
          </section>
        );
      }
      case 'beneficios': {
        const bg = s.bg || mixHex(theme.background, readableOn(theme.background) === '#FFFFFF' ? '#FFFFFF' : '#000000', 0.04);
        const fg = readableOn(bg);
        return (
          <section key={s.id} className="px-4 py-12" style={{ backgroundColor: bg, color: fg }}>
            <div className={`container mx-auto grid gap-6 ${s.items.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
              {s.items.map((it, i) => {
                const Icon = ICONS[it.icon] || Star;
                return (
                  <div key={i} className="flex items-start gap-3">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center ${R.chip}`} style={primaryBtn}><Icon className="h-5 w-5" /></span>
                    <div>
                      <p className="font-semibold" style={heading}>{it.title}</p>
                      {it.text && <p className="text-sm opacity-80">{it.text}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      }
      case 'testimonios': {
        const t = props.testimonials;
        const list: any[] = Array.isArray(t?.list) ? t.list : [];
        if (t?.enabled === false || !list.length) return null;
        return (
          <section key={s.id} className="container mx-auto px-4 py-12">
            {sectionTitle(s.title, 'centro')}
            <div className="grid gap-5 md:grid-cols-3">
              {list.slice(0, 6).map((x: any) => (
                <blockquote key={x.id || x.author} className={`p-6 ${R.box}`} style={{ backgroundColor: mixHex(theme.secondary, theme.background, 0.5) }}>
                  <p className="text-sm leading-relaxed">“{x.text}”</p>
                  <footer className="mt-4 text-xs font-semibold opacity-80">{x.author}{x.role ? ` · ${x.role}` : ''}</footer>
                </blockquote>
              ))}
            </div>
          </section>
        );
      }
      case 'cinta': {
        const text = `${s.text}   ·   `;
        return (
          <div key={s.id} className="overflow-hidden whitespace-nowrap py-2.5 text-sm font-semibold uppercase tracking-widest" style={{ backgroundColor: theme.secondary, color: readableOn(theme.secondary) }}>
            <div className="inline-block" style={{ animation: 'toogo-marquee 28s linear infinite' }}>
              {Array.from({ length: 8 }).map((_, i) => <span key={i}>{text}</span>)}
            </div>
          </div>
        );
      }
      case 'contacto':
        return <ContactSection key={s.id} contactData={contactData} backgroundColor={footer.bg || theme.navbar} iconColor={footer.text || readableOn(footer.bg || theme.navbar)} iconScale={effectiveSettings?.footer_icon_scale} />;
    }
    return null;
  };

  // ----- bloques grandes (funciones, no componentes: así no se remontan en cada render) -----

  const renderHero = (s: Extract<SpecSection, { type: 'hero' }>) => {
    const img = banners?.find?.(Boolean)?.image || formatted[0]?.image;
    const alignCls = s.align === 'centro' ? 'items-center text-center' : 'items-start text-left';
    const cta = s.cta ? (
      <button onClick={() => go('/catalogo')} className={`mt-6 inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold shadow-sm transition hover:opacity-90 ${R.btn}`} style={primaryBtn}>
        {s.cta} <ArrowRight className="h-4 w-4" />
      </button>
    ) : null;

    if (s.variant === 'banner') {
      const dark = s.overlay || !img;
      return (
        <section className={`relative flex w-full overflow-hidden bg-cover bg-center ${HERO_H[s.height]}`} style={{ backgroundImage: img ? `url(${img})` : `linear-gradient(135deg, ${theme.primary}, ${theme.secondary})` }}>
          {s.overlay && img && <div className="absolute inset-0 bg-black/45" />}
          <div className={`container relative mx-auto flex flex-1 flex-col justify-center px-4 py-12 md:px-8 ${alignCls}`} style={{ color: dark ? '#FFFFFF' : theme.text }}>
            <h1 className="max-w-3xl text-4xl font-bold leading-[1.05] tracking-tight md:text-6xl" style={heading}>{s.title}</h1>
            {s.subtitle && <p className="mt-4 max-w-xl text-base opacity-90 md:text-lg">{s.subtitle}</p>}
            {cta}
          </div>
        </section>
      );
    }
    if (s.variant === 'dividido') {
      const bg = s.bg || theme.background;
      return (
        <section className="px-4 py-10 md:py-16" style={{ backgroundColor: bg, color: readableOn(bg) }}>
          <div className={`container mx-auto grid items-center gap-8 md:grid-cols-2 ${HERO_H[s.height]}`}>
            <div className={`flex flex-col ${alignCls}`}>
              <h1 className="text-4xl font-bold leading-[1.05] tracking-tight md:text-6xl" style={heading}>{s.title}</h1>
              {s.subtitle && <p className="mt-4 max-w-md text-base opacity-80 md:text-lg">{s.subtitle}</p>}
              {cta}
            </div>
            <div className={`overflow-hidden ${R.box}`} style={{ backgroundColor: theme.secondary }}>
              {img ? <img src={img} alt="" className="aspect-[4/3] w-full object-cover" /> : <div className="aspect-[4/3] w-full" />}
            </div>
          </div>
        </section>
      );
    }
    if (s.variant === 'editorial') {
      const bg = s.bg || theme.background;
      const strip = formatted.slice(0, 3);
      return (
        <section className="px-4 pb-8 pt-12 md:pt-20" style={{ backgroundColor: bg, color: readableOn(bg) }}>
          <div className={`container mx-auto flex flex-col ${alignCls}`}>
            <h1 className="text-5xl font-black uppercase leading-[0.95] tracking-tight md:text-7xl lg:text-8xl" style={heading}>{s.title}</h1>
            <div className={`mt-6 flex w-full flex-col gap-4 md:flex-row md:items-end ${s.align === 'centro' ? 'md:justify-center' : 'md:justify-between'}`}>
              {s.subtitle && <p className="max-w-md text-base opacity-80 md:text-lg">{s.subtitle}</p>}
              {cta}
            </div>
            {strip.length > 0 && (
              <div className="mt-10 grid w-full grid-cols-3 gap-3 md:gap-5">
                {strip.map((p: any) => (
                  <button key={p.id} onClick={() => openProduct(p)} className={`overflow-hidden ${R.box}`} style={{ backgroundColor: theme.secondary }}>
                    <img src={p.image} alt={p.name} className="aspect-[4/5] w-full object-cover transition duration-500 hover:scale-105" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      );
    }
    // texto
    const bg = s.bg || theme.secondary;
    return (
      <section className={`flex px-4 ${HERO_H[s.height]}`} style={{ backgroundColor: bg, color: readableOn(bg) }}>
        <div className={`container mx-auto flex flex-1 flex-col justify-center py-12 ${alignCls}`}>
          <h1 className="max-w-3xl text-4xl font-bold leading-[1.05] tracking-tight md:text-6xl" style={heading}>{s.title}</h1>
          {s.subtitle && <p className="mt-4 max-w-xl text-base opacity-80 md:text-lg">{s.subtitle}</p>}
          {cta}
        </div>
      </section>
    );
  };

  const renderCategories = (s: Extract<SpecSection, { type: 'categorias' }>) => {
    if (!visibleCategories.length) return null;
    const link = (c: any) => `/catalogo?category=${encodeURIComponent(c.slug || c.name)}`;
    const imageFor = (c: any) => formatted.find((p: any) => p.categoryIds.includes(c.id))?.image;
    return (
      <section className="container mx-auto px-4 py-10">
        {sectionTitle(s.title, s.variant === 'chips' ? 'centro' : 'izquierda')}
        {s.variant === 'chips' && (
          <div className="flex flex-wrap justify-center gap-2.5">
            {visibleCategories.map((c: any) => (
              <button key={c.id} onClick={() => go(link(c))} className={`border px-4 py-2 text-sm font-medium transition hover:opacity-80 ${R.chip}`} style={{ borderColor: mixHex(theme.text, theme.background, 0.75), color: theme.text }}>
                {c.name}
              </button>
            ))}
          </div>
        )}
        {s.variant === 'tarjetas' && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {visibleCategories.slice(0, 8).map((c: any) => {
              const img = imageFor(c);
              return (
                <button key={c.id} onClick={() => go(link(c))} className={`group relative aspect-[4/5] overflow-hidden text-left ${R.box}`} style={{ backgroundColor: theme.secondary }}>
                  {img && <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-4 text-base font-semibold text-white" style={heading}>{c.name}</span>
                </button>
              );
            })}
          </div>
        )}
        {s.variant === 'lista' && (
          <ul className="divide-y" style={{ borderColor: mixHex(theme.text, theme.background, 0.85) }}>
            {visibleCategories.map((c: any) => (
              <li key={c.id}>
                <button onClick={() => go(link(c))} className="flex w-full items-center justify-between py-4 text-left text-lg font-medium transition hover:opacity-70" style={heading}>
                  {c.name} <ArrowRight className="h-5 w-5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };

  // ----- encabezado -----

  const iconColor = effectiveSettings?.header_icon_color || readableOn(theme.navbar);
  const navLinks = header.showCategories ? visibleCategories.slice(0, 6) : [];
  const nav = navLinks.length > 0 && (
    <nav className="hidden items-center gap-5 md:flex">
      {navLinks.map((c: any) => (
        <Link key={c.id} to={`/catalogo?category=${encodeURIComponent(c.slug || c.name)}`} className="text-sm font-medium transition hover:opacity-70" style={{ color: readableOn(theme.navbar) }}>{c.name}</Link>
      ))}
    </nav>
  );
  const searchBox = header.showSearch && (
    <div className="relative hidden md:block">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: iconColor }} />
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && search.trim()) go(`/catalogo?search=${encodeURIComponent(search.trim())}`); }}
        placeholder="Buscar…"
        className={`h-9 w-44 border bg-transparent pl-9 pr-3 text-sm outline-none transition focus:w-60 ${R.chip}`}
        style={{ borderColor: mixHex(readableOn(theme.navbar), theme.navbar, 0.75), color: readableOn(theme.navbar) }}
      />
    </div>
  );
  const icons = (
    <div className="flex items-center gap-1">
      {searchBox}
      <button onClick={() => setIsFavoritesModalOpen?.(true)} className="relative p-2" aria-label="Favoritos">
        <Heart className="h-5 w-5" style={{ color: iconColor }} />
        {favorites.length > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{favorites.length}</span>}
      </button>
      <button onClick={toggleCart} className="relative hidden p-2 md:block" aria-label="Carrito">
        <ShoppingCart className="h-5 w-5" style={{ color: iconColor }} />
        {cartCount > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{cartCount}</span>}
      </button>
      <HamburgerButton isOpen={!!isMobileMenuOpen} onClick={() => setIsMobileMenuOpen?.(true)} count={props.hamburgerCount || 3} thickness={props.hamburgerThickness || 2} size={props.hamburgerSize || 20} color={iconColor} />
    </div>
  );
  const logo = (
    <LogoDisplay logoUrl={effectiveSettings?.logo_url} logoSize={effectiveSettings?.logo_size} tenantId={storeData?.tenant?.id} fallbackText={storeName} disableFetch={true} />
  );

  const favoriteProducts = formatted.filter((p: any) => favorites.includes(p.id));

  return (
    <div className="min-h-screen" style={{ backgroundColor: theme.background, color: theme.text, fontFamily: bodyFont }}>
      <style>{`@keyframes toogo-marquee { from { transform: translateX(0) } to { transform: translateX(-50%) } }`}</style>

      <header
        className={`${header.sticky ? 'sticky top-0' : 'relative'} z-50 border-b transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${header.sticky && hideNav ? '-translate-y-full opacity-0' : 'translate-y-0 opacity-100'}`}
        style={{ backgroundColor: props.sectionBg?.navbar || theme.navbar, borderColor: mixHex(readableOn(theme.navbar), theme.navbar, 0.9) }}
      >
        <div className="container mx-auto px-4">
          {header.style === 'centrado' ? (
            <div className="relative flex flex-col items-center gap-2 py-3">
              <div className="absolute right-0 top-1/2 -translate-y-1/2">{icons}</div>
              {logo}
              {nav}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-4 py-3">
              <div className="flex items-center gap-8">
                {logo}
                {header.style === 'clasico' && nav}
              </div>
              {icons}
            </div>
          )}
        </div>
      </header>

      {/* El menú va fuera del <header>: el header se esconde con transform y un
          elemento fixed adentro se mediría contra él, no contra la pantalla. */}
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-[60] bg-black/50" onClick={() => setIsMobileMenuOpen?.(false)}>
            <div className="fixed right-0 top-0 h-full w-80 max-w-[85vw] bg-white p-5 text-gray-900 shadow-lg" onClick={(e) => e.stopPropagation()}>
              <div className="mb-4 flex items-center justify-between">
                <span className="text-lg font-semibold" style={heading}>Menú</span>
                <button onClick={() => setIsMobileMenuOpen?.(false)} className="p-1" aria-label="Cerrar"><X className="h-5 w-5" /></button>
              </div>
              <nav className="space-y-1">
                <Link to="/catalogo" className="block border-b border-gray-100 py-3 text-base" onClick={() => setIsMobileMenuOpen?.(false)}>Catálogo</Link>
                {visibleCategories.map((c: any) => (
                  <Link key={c.id} to={`/catalogo?category=${encodeURIComponent(c.slug || c.name)}`} className="block border-b border-gray-100 py-3 text-base" onClick={() => setIsMobileMenuOpen?.(false)}>{c.name}</Link>
                ))}
                <a href="/terminos-condiciones" target="_blank" rel="noopener noreferrer" className="block border-b border-gray-100 py-3 text-sm text-gray-500">Términos y condiciones</a>
                <a href="/politica-privacidad" target="_blank" rel="noopener noreferrer" className="block py-3 text-sm text-gray-500">Política de privacidad</a>
              </nav>
            </div>
          </div>
        )}

      <CartSidebar checkoutConfig={null} />

      {spec.sections.map(render)}

      {/* Antes del pie, en la portada: las opiniones de la tienda (si las hay). */}
      {props.view !== 'catalog' && props.beforeFooter}

      <footer className="px-4 py-10" style={{ backgroundColor: footer.bg || theme.navbar, color: footer.text || readableOn(footer.bg || theme.navbar) }}>
        {footer.style === 'completo' ? (
          <div className="container mx-auto grid gap-8 md:grid-cols-3">
            <div>
              <p className="text-lg font-bold" style={heading}>{storeName}</p>
              {footer.note && <p className="mt-2 max-w-xs text-sm opacity-80">{footer.note}</p>}
            </div>
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest opacity-70">Categorías</p>
              <ul className="space-y-1.5 text-sm">
                {visibleCategories.slice(0, 6).map((c: any) => <li key={c.id}><Link to={`/catalogo?category=${encodeURIComponent(c.slug || c.name)}`} className="hover:opacity-70">{c.name}</Link></li>)}
                <li><Link to="/catalogo" className="hover:opacity-70">Todo el catálogo</Link></li>
              </ul>
            </div>
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest opacity-70">Contacto</p>
              <ul className="space-y-1.5 text-sm opacity-90">
                {contactData?.whatsapp && <li>WhatsApp: {contactData.whatsapp}</li>}
                {contactData?.email && <li>{contactData.email}</li>}
                {contactData?.address && <li>{contactData.address}</li>}
              </ul>
              <div className="mt-4 flex gap-4 text-xs opacity-70">
                <a href="/terminos-condiciones" target="_blank" rel="noopener noreferrer">Términos</a>
                <a href="/politica-privacidad" target="_blank" rel="noopener noreferrer">Privacidad</a>
              </div>
            </div>
          </div>
        ) : (
          <div className="container mx-auto flex flex-col items-center gap-3 text-center text-sm md:flex-row md:justify-between md:text-left">
            <p><span className="font-semibold" style={heading}>{storeName}</span> · {new Date().getFullYear()}{footer.note ? ` · ${footer.note}` : ''}</p>
            <div className="flex gap-4 text-xs opacity-70">
              <a href="/terminos-condiciones" target="_blank" rel="noopener noreferrer">Términos</a>
              <a href="/politica-privacidad" target="_blank" rel="noopener noreferrer">Privacidad</a>
            </div>
          </div>
        )}
      </footer>

      <Dialog open={!!isFavoritesModalOpen} onOpenChange={(o) => setIsFavoritesModalOpen?.(o)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>Tus favoritos</DialogTitle></DialogHeader>
          {favoriteProducts.length ? (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              {favoriteProducts.map((p: any) => <ProductCard key={p.id} product={p} {...cardProps} onProductClick={(x) => { setIsFavoritesModalOpen?.(false); openProduct(x); }} />)}
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-gray-500">Aún no has guardado favoritos.</p>
          )}
        </DialogContent>
      </Dialog>

      <MobileBottomNav contactData={contactData} cartItemsCount={cartCount} onCartClick={toggleCart} onSearchSubmit={(q: string) => go(`/catalogo?search=${encodeURIComponent(q)}`)} />
    </div>
  );
};

export default CustomTemplate;
