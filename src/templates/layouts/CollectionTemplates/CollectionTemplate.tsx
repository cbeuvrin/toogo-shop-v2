/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, Menu, Plus, Search, ShoppingBag, X } from 'lucide-react';
import { CartSidebar } from '@/components/cart/CartSidebar';
import { LogoDisplay } from '@/components/ui/LogoDisplay';
import { useCart } from '@/contexts/CartContext';
import { useCardStyle } from '@/contexts/CardStyleContext';
import { useFitLogoText } from '@/lib/fitLogoText';
import { heroFontFamily } from '@/lib/heroFonts';
import { readableOn as keepIfReadable } from '@/lib/heroStyleFor';
import { luminanceOf, mixHex } from '@/templates/custom/spec';
import './collection.css';

export type CollectionVariant = 'aurora' | 'terracota' | 'orbita' | 'bazar' | 'glow';
type Editable = (kind: string, id: string | number | undefined, node: ReactNode) => ReactNode;

interface CollectionTemplateProps {
  variant: CollectionVariant;
  renderEditable?: Editable;
  previewOnly?: boolean;
  deviceMode?: 'desktop' | 'tablet' | 'mobile';
  [key: string]: any;
}

const DESIGNS = {
  aurora: {
    name: 'Aurora', primary: '#69508A', secondary: '#E5DAF0', background: '#FAF8FD',
    eyebrow: 'TU RITUAL DIARIO', title: 'Un momento\npara ti.',
    message: 'Descubre una selección de esenciales para tus momentos de calma.',
    cta1: 'Explorar colección', sectionTitle1: 'Tus nuevos esenciales',
    featureTitle: 'Haz espacio para lo que te hace bien.',
    featureDescription: 'Encuentra esos pequeños detalles que hacen especial tu día.',
  },
  terracota: {
    name: 'Terracota', primary: '#A34F35', secondary: '#EFE3D1', background: '#FAF5EC',
    eyebrow: 'PIEZAS PARA TU HOGAR', title: 'Objetos con alma.\nEspacios con vida.',
    message: 'Una colección de objetos para habitar tu espacio a tu manera.',
    cta1: 'Descubrir piezas', sectionTitle1: 'La selección del taller',
    featureTitle: 'Lo cotidiano también puede ser especial.',
    featureDescription: 'Texturas, formas y detalles para hacer tuyo cada rincón.',
  },
  orbita: {
    name: 'Órbita', primary: '#2546DE', secondary: '#E1F584', background: '#F5F5ED',
    eyebrow: 'FUERA DE LO DE SIEMPRE', title: 'Dale otra vuelta\na lo de siempre.',
    message: 'Diseño, color y piezas para expresar tu propia forma de ver el mundo.',
    cta1: 'Explorar la colección', sectionTitle1: 'En nuestra órbita',
    featureTitle: 'Tu mundo. Tus reglas.',
    featureDescription: 'Combina tus favoritos y encuentra nuevas formas de expresarte.',
  },
  bazar: {
    name: 'Bazar Segunda Vida', primary: '#E0000B', secondary: '#F2F2F2', background: '#FFFFFF',
    eyebrow: '', title: 'LA MODA\nVUELVE.', message: '',
    cta1: 'Explorar prendas', sectionTitle1: 'Novedades',
    featureTitle: '', featureDescription: '',
  },
  glow: {
    name: 'Glow', primary: '#E50062', secondary: '#FFDD3B', background: '#FFFFFF',
    eyebrow: '', title: 'Dale color\na tus ideas',
    message: 'Papelería creativa que inspira, organiza y te acompaña todos los días.',
    cta1: 'Ver colección', sectionTitle1: 'Novedades',
    featureTitle: '', featureDescription: '',
  },
} as const;

const imageOf = (product: any): string | undefined => {
  const first = Array.isArray(product?.images) ? product.images[0] : undefined;
  return (typeof first === 'string' ? first : first?.url) || product?.image || product?.image_url;
};
// Choose the stronger text/background contrast, including medium brand colors.
const readableOn = (background: string): '#111827' | '#FFFFFF' => {
  const luminance = luminanceOf(background);
  const darkContrast = (luminance + 0.05) / (luminanceOf('#111827') + 0.05);
  const whiteContrast = 1.05 / (luminance + 0.05);
  return darkContrast >= whiteContrast ? '#111827' : '#FFFFFF';
};
const colorsOn = (background: string) => {
  const text = readableOn(background);
  return { text, border: text === '#FFFFFF' ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)' };
};
const money = (amount: unknown) => Number(amount || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });

/** Catalog designs share commerce and editing, with individual compositions. */
export const CollectionTemplate = (props: CollectionTemplateProps) => {
  const { variant, previewOnly = false, deviceMode, renderEditable } = props;
  const design = DESIGNS[variant];
  const isReference = variant === 'bazar' || variant === 'glow';
  const settings = props.effectiveSettings || props.storeData?.settings || {};
  const products: any[] = props.products || [];
  const isCatalog = props.view === 'catalog';
  const categories: any[] = (props.categories || []).filter((c: any) => !c.parent_id && (isCatalog || c.show_on_home !== false));
  const banners: any[] = props.banners || [];
  const styles = props.heroStyles || {};
  const sectionBg = props.sectionBg || {};
  const contact = props.contactData || props.contact;
  const primary = settings.primary_color || design.primary;
  const secondary = settings.secondary_color || design.secondary;
  const background = settings.store_background_color || design.background;
  const headerBg = sectionBg.navbar || settings.navbar_bg_color || background;
  const heroBg = sectionBg.hero || (variant === 'glow' ? '#FDE5EE' : background);
  const productBg = sectionBg.section1 || background;
  const storyBg = sectionBg.section2 || (variant === 'orbita' ? primary : mixHex(background, secondary, 0.45));
  const footerBg = sectionBg.footer || settings.footer_bg_color || background;
  const headerColors = colorsOn(headerBg);
  const productColors = colorsOn(productBg);
  const footerColors = colorsOn(footerBg);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const cart = useCart();
  const cardStyle = useCardStyle();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchQuery = searchParams.get('search') || '';
  const [query, setQuery] = useState(searchQuery);
  useEffect(() => setQuery(searchQuery), [searchQuery]);
  const SectionHeading = isCatalog ? 'h1' : 'h2';
  const storeName = settings.store_name || props.storeData?.tenant?.name || (isReference ? design.name : 'Mi tienda');
  const cartCount = cart.items.reduce((count, item) => count + item.quantity, 0);

  const edit = (kind: string, id: string | number | undefined, node: ReactNode) =>
    renderEditable ? renderEditable(kind, id, node) : node;
  const shown = (key: string) => styles[key]?.enabled !== false;
  const text = (key: string, fallback: string) => styles[key]?.text ?? fallback;
  // En estos diseños el texto de la portada va sobre fondo liso, junto a la foto
  // (en Órbita, sobre su caja de color). Un color guardado para otro diseño —el
  // título blanco que va encima de la foto— no se lee aquí: igual que en los
  // demás diseños (makeStyleFor), solo se respeta si se lee sobre su fondo.
  const heroTextBg = variant === 'orbita' ? secondary : heroBg;
  const surfaceOf = (key: string): string => {
    if (key === 'navMenu') return headerBg;
    if (key === 'sectionTitle1') return productBg;
    if (key === 'sectionTitle2') return sectionBg.section2 || background;
    if (key.startsWith('feature')) return storyBg;
    if (key.startsWith('footer')) return footerBg;
    if (key === 'cta1') return primary;
    return heroTextBg;
  };
  const elementStyle = (key: string): CSSProperties => {
    const value = styles[key] || {};
    const color = value.color ? keepIfReadable(value.color, value.bgColor || surfaceOf(key)) : undefined;
    return {
      ...(value.fontFamily ? { fontFamily: heroFontFamily(value.fontFamily) } : {}),
      ...(value.fontSize ? { fontSize: `${value.fontSize}px` } : {}),
      ...(color ? { color } : {}),
      ...(value.bgColor ? { backgroundColor: value.bgColor } : {}),
    };
  };
  // Títulos con el color de la marca (Bazar, Glow): si la marca es muy clara para
  // su fondo, negro o blanco según se lea mejor.
  const brandTextOn = (surface: string) => keepIfReadable(primary, surface) ?? readableOn(surface);
  const go = (path: string, params: Record<string, string> = {}) => {
    if (previewOnly) return;
    const url = new URL(path, window.location.origin);
    const host = searchParams.get('host');
    if (host) url.searchParams.set('host', host);
    Object.entries(params).forEach(([key, value]) => { if (value) url.searchParams.set(key, value); });
    (props.navigate || navigate)(`${url.pathname}${url.search}${url.hash}`);
    setMenuOpen(false);
  };
  const openProduct = (product: any) => {
    if (props.onProductClick) props.onProductClick(product);
    else if (!previewOnly) go(`/product/${encodeURIComponent(product.slug || product.id)}`);
  };
  const ctaClick = (key: string) => {
    if (previewOnly) return;
    const cta = styles[key] || {};
    if (cta.action === 'link' && cta.customUrl) {
      try {
        const url = new URL(cta.customUrl, window.location.origin);
        if (url.protocol === 'https:' || url.protocol === 'http:') window.open(url.href, '_blank', 'noopener,noreferrer');
      } catch { /* An invalid custom link remains inert until it is edited. */ }
    } else go('/catalogo', cta.action === 'category' && cta.categorySlug ? { category: cta.categorySlug } : {});
  };
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    go('/catalogo', { search: query.trim() });
  };
  const searchForm = (instance: 'header' | 'catalog') => (
    <form className="collection-search" role="search" onSubmit={submitSearch}>
      <label className="sr-only" htmlFor={`collection-search-${variant}-${instance}`}>Buscar productos</label>
      <Search size={18} aria-hidden="true" />
      <input id={`collection-search-${variant}-${instance}`} type="search" enterKeyHint="search" autoCapitalize="none" autoCorrect="off" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar en la tienda" />
      <button type="submit" aria-label="Buscar"><ArrowRight size={19} /></button>
    </form>
  );
  const buttons = (
    <div className="collection-actions">
      {shown('cta1') && edit('hero_element', 'cta1',
        <button className="collection-button collection-button-primary" onClick={() => ctaClick('cta1')} style={{ backgroundColor: primary, color: readableOn(primary), ...elementStyle('cta1') }}>
          {props.cta1Label || text('cta1', design.cta1)}{variant === 'bazar' ? <ArrowRight size={24} aria-hidden="true" /> : variant !== 'glow' && <ArrowUpRight size={18} aria-hidden="true" />}
        </button>)}
      {shown('cta2') && (!isReference || props.cta2Label || styles.cta2?.text || styles.cta2?.enabled === true) && edit('hero_element', 'cta2',
        <button className="collection-button collection-button-secondary" onClick={() => ctaClick('cta2')} style={elementStyle('cta2')}>
          {props.cta2Label || text('cta2', 'Ver catálogo')}<ArrowRight size={17} aria-hidden="true" />
        </button>)}
    </div>
  );
  const heroTitle = String(props.welcomeTitle || settings.welcome_title || text('title', design.title));
  const heroMessage = props.welcomeMessage || settings.welcome_message || text('message', design.message);
  const eyebrow = props.eyebrowText || text('eyebrow', design.eyebrow);
  const glowTitleParts = heroTitle.match(/^([\s\S]*?)(\S+)\s*$/);
  const heroCopy = (
    <div className="collection-hero-copy">
      {shown('eyebrow') && (!isReference || eyebrow) && edit('hero_element', 'eyebrow', <p className="collection-eyebrow" style={elementStyle('eyebrow')}>{eyebrow}</p>)}
      {shown('title') && edit('hero_element', 'title', <h1 className="collection-title" style={{ ...(isReference ? { color: brandTextOn(heroTextBg) } : {}), ...elementStyle('title') }}>{variant === 'glow' && glowTitleParts ? <>{glowTitleParts[1]}<span className="collection-glow-highlight" style={{ backgroundColor: secondary }}>{glowTitleParts[2]}</span></> : heroTitle}</h1>)}
      {shown('message') && (!isReference || heroMessage) && edit('hero_element', 'message', <p className="collection-hero-message" style={elementStyle('message')}>{heroMessage}</p>)}
      {buttons}
    </div>
  );
  const photo = (slot: number, className: string) => {
    const banner = banners[slot];
    const bannerSrc = banner?.imageUrl || banner?.image;
    const sampleSrc = variant === 'bazar' ? '/assets/templates/demos/bazar-hero.webp' : variant === 'glow' ? '/assets/templates/demos/glow-hero.webp' : undefined;
    const src = bannerSrc || sampleSrc || imageOf(products[slot]);
    const sampleHero = Boolean(sampleSrc && (!bannerSrc || bannerSrc === sampleSrc || (variant === 'glow' && /\/assets\/templates\/demos\/glow-hero\.(?:png|webp)(?:[?#]|$)/.test(bannerSrc))));
    const samplePosition = variant === 'bazar' ? 'center top' : 'bottom center';
    const position = sampleHero && (!banner?.position || /^(center(?: center)?|50% 50%)$/.test(banner.position)) ? samplePosition : banner?.position || (sampleHero ? samplePosition : 'center center');
    return edit('banners', slot,
      <div className={`collection-photo ${className}`} data-sample-hero={sampleHero ? 'true' : undefined} style={{ backgroundColor: variant === 'glow' ? 'transparent' : secondary }}>
        {src ? <img src={src} alt={banner?.alt || (slot === 0 ? storeName : 'Detalle de la colección')} style={{ objectPosition: position }} loading={slot === 0 ? 'eager' : 'lazy'} onError={(event) => { if (event.currentTarget.src.endsWith('/assets/templates/demos/glow-hero.webp')) { event.currentTarget.src = '/assets/templates/demos/glow-hero.png'; return; } event.currentTarget.onerror = null; event.currentTarget.src = '/placeholder.svg'; }} /> : (
          <div className={`collection-art collection-art-${variant}`} aria-hidden="true">
            <span className="collection-art-one" /><span className="collection-art-two" /><span className="collection-art-three" />
          </div>
        )}
      </div>);
  };
  const categoryImage = (category: any): string => {
    const image = category.imageUrl || category.image_url || category.image;
    if (typeof image === 'string' && image) return image;
    const product = products.find((p) => (p.categories || []).some((c: any) => c.id === category.id || c.slug === category.slug));
    const productImage = imageOf(product);
    if (productImage) return productImage;
    const name = String(category.name || '').toLowerCase();
    if (/cuaderno|libreta|notebook/.test(name)) return '/assets/templates/demos/glow-cuadernos.webp';
    if (/pluma|bol[ií]grafo|l[aá]piz|escritura/.test(name)) return '/assets/templates/demos/glow-plumas.webp';
    if (/agenda|planner|calendario/.test(name)) return '/assets/templates/demos/glow-agendas.webp';
    return '/placeholder.svg';
  };
  // El letrero de Glow (sin logo de imagen) se cortaba con «…» y su caja se metía en
  // el botón de búsqueda del celular: ahora la letra se achica para que el nombre
  // quepa completo entre los íconos (ver fitLogoText).
  const glowWordmarkRef = useRef<HTMLSpanElement>(null);
  useFitLogoText(glowWordmarkRef, null, [storeName, settings.logo_url, variant, deviceMode]);
  const brand = !settings.logo_url && variant === 'bazar' && /^bazar(?:\s+segunda\s+vida)?$/i.test(storeName.trim())
    ? <span className="collection-bazar-wordmark"><span>bazar</span><span>segunda vida</span></span>
    : !settings.logo_url && variant === 'glow'
      ? <span ref={glowWordmarkRef} className="collection-glow-wordmark">{storeName.toLowerCase() === 'glow' ? 'glow' : storeName}</span>
      : <LogoDisplay disableFetch logoUrl={settings.logo_url} fallbackText={storeName} logoSize={settings.logo_size} logoSizeMobile={settings.logo_size_mobile ?? Math.min(settings.logo_size || 3.5, 2.5)} logoSizeTablet={settings.logo_size_tablet} forceDevice={deviceMode} className="collection-logo-text" />;
  const homeProducts = Array.isArray(props.featuredProducts) && props.featuredProducts.length
    ? props.featuredProducts.map((id: string) => products.find((p) => p.id === id)).filter(Boolean)
    : products.slice(0, variant === 'terracota' ? 6 : 8);
  const displayProducts = isCatalog ? products : homeProducts;

  const productCard = (product: any, index: number) => {
    const price = Number(product.price_mxn ?? product.price ?? 0);
    const sale = Number(product.sale_price_mxn || 0);
    const isService = product.product_type === 'service';
    const quote = isService && product.pricing_mode === 'quote';
    const from = (isService && product.pricing_mode === 'starting_from') || product.product_type === 'variable' || product.priceVaries;
    const hasSale = !isService && sale > 0 && sale < price;
    const hasVariations = product.product_type === 'variable' || (Array.isArray(product.variations) && product.variations.length > 0);
    const canQuickAdd = !isService && !hasVariations && Number(product.stock || 0) > 0;
    const image = imageOf(product) || '/placeholder.svg';
    return (
      <article className="collection-product" key={product.id} data-product-id={product.id}>
        <button className="collection-product-photo" onClick={() => openProduct(product)} aria-label={`Ver ${product.title || product.name}`} style={{ backgroundColor: mixHex(secondary, '#FFFFFF', variant === 'orbita' ? 0.2 : 0.65) }}>
          <img src={image} alt={product.title || product.name} loading={index < 2 ? 'eager' : 'lazy'} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = '/placeholder.svg'; }} />
          {hasSale && <span className="collection-sale" style={{ backgroundColor: primary, color: readableOn(primary) }}>−{Math.round((1 - sale / price) * 100)}%</span>}
          <span className="collection-product-arrow" aria-hidden="true"><ArrowUpRight size={20} /></span>
        </button>
        <div className="collection-product-info">
          <button className="collection-product-title" onClick={(event) => {
            if (cardStyle.isEditorMode && cardStyle.onEditText) { event.stopPropagation(); cardStyle.onEditText(); }
            else openProduct(product);
          }} style={cardStyle.style}>{product.title || product.name}</button>
          <p className="collection-price" style={cardStyle.style?.fontFamily ? { fontFamily: cardStyle.style.fontFamily } : undefined}>
            {quote ? 'A cotizar' : <><span className="collection-current-price">{from ? 'Desde ' : ''}{money(hasSale ? sale : price)} <span className="collection-currency">MXN</span></span>{hasSale && <del>{money(price)}</del>}</>}
          </p>
          <button className="collection-product-action" onClick={() => {
            if (previewOnly) return;
            if (canQuickAdd) {
              const images = (Array.isArray(product.images) ? product.images : [image]).map((entry: any) => typeof entry === 'string' ? entry : entry?.url).filter(Boolean);
              cart.addItem({
                id: product.id,
                title: product.title || product.name,
                price_mxn: hasSale ? sale : price,
                images: images.length ? images : [image],
                stock: Number(product.stock),
              });
            }
            else openProduct(product);
          }}>
            {canQuickAdd ? 'Agregar al carrito' : hasVariations ? 'Ver opciones' : isService ? 'Ver servicio' : 'Ver producto'}{canQuickAdd ? <Plus size={15} /> : <ArrowRight size={15} />}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div data-template-id={variant} className={`collection-store collection-${variant}${deviceMode ? ` collection-device-${deviceMode}` : ''}`} style={{ backgroundColor: background, color: readableOn(background), '--collection-primary': primary, '--collection-secondary': secondary } as CSSProperties}>
      {props.announcement?.enabled !== false && props.announcement?.text && edit('announcement', undefined,
        <div className="collection-announcement" style={{ backgroundColor: props.announcement.bgColor || primary, color: props.announcement.textColor || readableOn(props.announcement.bgColor || primary) }}>{props.announcement.text}</div>)}
      {edit('section_bg', 'navbar',
        <header className="collection-header" style={{ backgroundColor: headerBg, color: headerColors.text, borderColor: headerColors.border }}>
          <div className="collection-header-inner">
            {edit('logo', undefined, <button className="collection-logo" onClick={() => go('/tienda')} aria-label={`Inicio de ${storeName}`}>{brand}</button>)}
            {edit('hero_element', 'navMenu', <nav className="collection-nav" aria-label="Menú principal" style={elementStyle('navMenu')}><button onClick={() => go('/catalogo')}>{isReference ? 'Tienda' : 'Catálogo'}</button>{categories.slice(0, 3).map((category) => <button key={category.id || category.name} onClick={() => go('/catalogo', { category: category.slug || category.name.toLowerCase() })}>{category.name}</button>)}</nav>)}
            <div className="collection-tools">
              <button className="collection-icon-button" aria-label="Abrir buscador" aria-expanded={searchOpen} onClick={() => setSearchOpen(!searchOpen)}><Search size={20} /></button>
              <button className="collection-icon-button collection-cart-button" aria-label={`Abrir carrito, ${cartCount} productos`} onClick={() => { if (!previewOnly) cart.toggleCart(); }}><ShoppingBag size={20} />{cartCount > 0 && <span style={{ backgroundColor: primary, color: readableOn(primary) }}>{cartCount}</span>}</button>
              <button className="collection-icon-button collection-menu-button" aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuOpen} aria-controls={`collection-menu-${variant}`} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
            </div>
          </div>
          {searchOpen && <div className="collection-search-container">{searchForm('header')}</div>}
          {menuOpen && <nav className="collection-mobile-nav" id={`collection-menu-${variant}`} aria-label="Menú móvil" style={elementStyle('navMenu')}><button onClick={() => go('/catalogo')}>Todo el catálogo<ArrowUpRight size={16} /></button>{categories.map((category) => <button key={category.id || category.name} onClick={() => go('/catalogo', { category: category.slug || category.name.toLowerCase() })}>{category.name}<ArrowUpRight size={16} /></button>)}</nav>}
        </header>)}

      <main>
        {!isCatalog && edit('section_bg', 'hero',
          <section className="collection-hero" style={{ backgroundColor: heroBg, color: readableOn(heroBg) }} aria-label="Presentación de la colección">
            {variant === 'bazar' ? <div className="collection-hero-inner">{heroCopy}<div className="collection-bazar-visual">{photo(0, 'collection-main-photo')}</div></div>
              : variant === 'glow' ? <div className="collection-hero-inner"><div className="collection-glow-ribbons" aria-hidden="true"><span /><span /></div><div className="collection-glow-copy"><span className="collection-glow-burst" aria-hidden="true"><i /><i /><i /></span>{heroCopy}</div><div className="collection-glow-visual">{photo(0, 'collection-main-photo')}</div></div>
              : variant === 'aurora' ? <div className="collection-hero-inner">{heroCopy}<div className="collection-aurora-visual">{photo(0, 'collection-main-photo')}<span className="collection-orbit-line" aria-hidden="true" /><span className="collection-aurora-mark" aria-hidden="true">✳</span></div></div>
              : variant === 'terracota' ? <div className="collection-hero-inner">{heroCopy}<div className="collection-terracota-collage">{photo(0, 'collection-main-photo')}{photo(1, 'collection-detail-photo')}<span className="collection-collage-line" aria-hidden="true" /></div></div>
                : <div className="collection-hero-inner"><div className="collection-orbita-copy" style={{ backgroundColor: secondary, color: readableOn(secondary) }}>{heroCopy}<span className="collection-orbita-flower" aria-hidden="true">✳</span></div><div className="collection-orbita-visual">{photo(0, 'collection-main-photo')}<span className="collection-orbita-sticker" style={{ backgroundColor: primary, color: readableOn(primary) }} aria-hidden="true"><ArrowDown size={35} /></span></div></div>}
          </section>)}

        {!isCatalog && variant === 'glow' && categories.length > 0 && edit('section_bg', 'section2',
          <section className="collection-glow-favorites" style={{ backgroundColor: sectionBg.section2 || background }}>
            <div className="collection-content-width">
              {shown('sectionTitle2') && edit('hero_element', 'sectionTitle2', <h2 className="collection-glow-favorites-heading" style={{ color: brandTextOn(sectionBg.section2 || background), ...elementStyle('sectionTitle2') }}>{text('sectionTitle2', 'Nuestros favoritos')}</h2>)}
              <div className="collection-glow-category-grid">
                {categories.slice(0, 3).map((category, index) => {
                  const image = categoryImage(category);
                  const sampleBackgrounds: Record<string, string> = {
                    '/assets/templates/demos/glow-cuadernos.webp': '#FEF2BD',
                    '/assets/templates/demos/glow-plumas.webp': '#FFE5EE',
                    '/assets/templates/demos/glow-agendas.webp': '#C7F4E9',
                  };
                  const sampleBackground = sampleBackgrounds[image];
                  return <button className="collection-glow-category" data-category-id={category.id || category.slug || category.name} key={category.id || category.slug || category.name} onClick={() => go('/catalogo', { category: category.slug || category.name.toLowerCase() })} style={{ backgroundColor: sampleBackground || [mixHex(secondary, '#FFFFFF', 0.72), mixHex(primary, '#FFFFFF', 0.9), '#D5F3ED'][index] }}>
                    <img src={image} alt="" loading="lazy" style={sampleBackground ? { mixBlendMode: 'normal' } : undefined} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = '/placeholder.svg'; }} />
                    <span className="collection-glow-category-name">{category.name}</span>
                    <span className="collection-glow-category-arrow" style={{ backgroundColor: primary, color: readableOn(primary) }} aria-hidden="true"><ArrowRight size={20} /></span>
                  </button>;
                })}
              </div>
            </div>
          </section>)}

        {edit('section_bg', 'section1',
          <section className="collection-products" style={{ backgroundColor: productBg, color: productColors.text }}>
            <div className="collection-content-width">
              <div className="collection-section-heading">
                {(isCatalog || shown('sectionTitle1')) && edit('hero_element', 'sectionTitle1', <SectionHeading style={elementStyle('sectionTitle1')}>{isCatalog ? props.catalogTitle || 'Catálogo' : text('sectionTitle1', design.sectionTitle1)}</SectionHeading>)}
                {!isCatalog && <button onClick={() => go('/catalogo')} className="collection-all-products">Ver todo<ArrowUpRight size={18} /></button>}
              </div>
              {isCatalog && <div className="collection-catalog-toolbar">{searchForm('catalog')}{categories.length > 0 && <nav className="collection-category-chips" aria-label="Categorías del catálogo"><button onClick={() => go('/catalogo')}>Todo</button>{categories.map((category) => <button key={category.id || category.name} onClick={() => go('/catalogo', { category: category.slug || category.name.toLowerCase() })}>{category.name}</button>)}</nav>}</div>}
              {edit('featured_products', undefined, displayProducts.length > 0 ? <div className="collection-product-grid">{displayProducts.map(productCard)}</div> : <p className="collection-empty">{isCatalog ? 'No encontramos productos para esta búsqueda.' : 'Próximamente encontrarás nuestra colección aquí.'}</p>)}
            </div>
          </section>)}

        {!isCatalog && (!isReference || (shown('featureTitle') && text('featureTitle', '')) || (shown('featureDescription') && text('featureDescription', ''))) && (shown('featureTitle') || shown('featureDescription')) && edit('section_bg', 'section2',
          <section className="collection-story" style={{ backgroundColor: storyBg, color: readableOn(storyBg) }}>
            <div className="collection-content-width collection-story-inner">
              <span className="collection-story-symbol" aria-hidden="true">{variant === 'terracota' ? '◌' : variant === 'aurora' ? '✳' : '↗'}</span>
              <div>{shown('featureTitle') && (!isReference || text('featureTitle', '')) && edit('hero_element', 'featureTitle', <h2 style={elementStyle('featureTitle')}>{text('featureTitle', design.featureTitle)}</h2>)}{shown('featureDescription') && (!isReference || text('featureDescription', '')) && edit('hero_element', 'featureDescription', <p style={elementStyle('featureDescription')}>{text('featureDescription', design.featureDescription)}</p>)}</div>
            </div>
          </section>)}
      </main>

      {/* Antes del pie, en la portada: las opiniones de la tienda (si las hay). */}
      {!isCatalog && props.beforeFooter}

      {edit('section_bg', 'footer',
        <footer className="collection-footer" style={{ backgroundColor: footerBg, color: footerColors.text, borderColor: footerColors.border }}>
          <div className="collection-content-width collection-footer-grid">
            <div className="collection-footer-about"><p className="collection-footer-name">{storeName}</p>{shown('footerAbout') && edit('hero_element', 'footerAbout', <p className="collection-footer-description" style={elementStyle('footerAbout')}>{text('footerAbout', 'Descubre nuestra colección y encuentra tus próximos favoritos.')}</p>)}</div>
            <div>{shown('footerHeading1') && edit('hero_element', 'footerHeading1', <h3 style={elementStyle('footerHeading1')}>{text('footerHeading1', 'Tienda')}</h3>)}<button onClick={() => go('/catalogo')}>Ver catálogo</button>{categories.slice(0, 4).map((category) => <button key={category.id || category.name} onClick={() => go('/catalogo', { category: category.slug || category.name.toLowerCase() })}>{category.name}</button>)}</div>
            <div>{shown('footerHeading2') && edit('hero_element', 'footerHeading2', <h3 style={elementStyle('footerHeading2')}>{text('footerHeading2', 'Contacto')}</h3>)}{edit('contact', undefined, <div className="collection-contact-links">{contact?.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}{contact?.whatsapp && <a href={`https://wa.me/${String(contact.whatsapp).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">WhatsApp<ArrowUpRight size={14} /></a>}{contact?.address && <p>{contact.address}</p>}{!contact?.email && !contact?.whatsapp && !contact?.address && previewOnly && <p>Agrega tus datos de contacto</p>}</div>)}</div>
          </div>
          <div className="collection-content-width collection-footer-bottom" style={{ borderColor: footerColors.border }}><span>© {new Date().getFullYear()} {storeName}</span><a href="https://toogo.store" target="_blank" rel="noopener noreferrer">Creado con Toogo<ArrowUpRight size={13} /></a></div>
        </footer>)}
      {!previewOnly && <CartSidebar checkoutConfig={props.checkoutConfig || null} />}
    </div>
  );
};
