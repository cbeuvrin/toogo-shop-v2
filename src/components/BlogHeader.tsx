import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Play } from 'lucide-react';

// Barra y pie del blog con el estilo de la portada (LandingNext): píldora
// blanca flotante, Toogi azul, letra Outfit y botón azul "Crear mi tienda".
// Las páginas que los usan llevan la clase tg-app (colores de Toogo) y
// <ToogoFont />. "/?crear=1" lo lee LandingNext y pone el cursor en el campo
// de Toogi.

const A = '/assets/l2';

const NAV = [
  { to: '/#incluido', label: 'Qué incluye' },
  { to: '/precios', label: 'Precios' },
  { to: '/blog', label: 'Blog' },
];

const linkCls =
  'relative font-medium no-underline after:absolute after:inset-x-0 after:-bottom-[3px] after:h-[1.5px] after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-300 hover:after:scale-x-100 focus-visible:after:scale-x-100';

export const CreateStoreButton = ({ className = '', label = 'Crear mi tienda' }: { className?: string; label?: string }) => (
  <Link
    to="/?crear=1"
    className={`group inline-flex h-[50px] items-center gap-3 whitespace-nowrap rounded-full bg-primary pl-6 pr-2 text-[15px] font-semibold text-white transition hover:bg-[#1D5CBD] active:scale-[0.98] ${className}`}
  >
    {label}
    <span className="grid h-[34px] w-[34px] place-items-center rounded-[10px] bg-white text-primary transition-transform duration-300 group-hover:translate-x-[3px]">
      <Play className="ml-px h-4 w-4" />
    </span>
  </Link>
);

export const BlogHeader = () => {
  const [menu, setMenu] = useState(false);
  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-3 md:top-4 md:px-4">
        <nav
          aria-label="Principal"
          className="pointer-events-auto flex h-[58px] w-full max-w-[960px] items-center justify-between gap-4 rounded-full bg-white/[0.92] pl-3.5 pr-1.5 shadow-[0_10px_30px_rgba(17,17,17,0.08)] backdrop-blur-[14px] md:h-[62px] md:pl-[18px] md:pr-2"
        >
          <Link to="/" className="flex items-center gap-1.5">
            <img src="/assets/toogo-mascot.png" alt="" className="-my-1 h-[34px] w-auto" />
            <img src={`${A}/toogo-wordmark.webp`} alt="Toogo" className="h-7 w-auto" />
          </Link>
          <ul className="hidden list-none gap-7 p-0 lg:flex">
            {NAV.map((n) => (
              <li key={n.to}>
                <Link to={n.to} className={`${linkCls} text-[15px] text-foreground`}>{n.label}</Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2.5">
            <Link to="/auth" className={`${linkCls} mx-2.5 hidden text-[15px] md:inline`}>Iniciar sesión</Link>
            <CreateStoreButton className="hidden md:inline-flex" />
            <button
              type="button"
              aria-label={menu ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
              className="flex h-11 w-11 flex-col items-center justify-center gap-[5px] lg:hidden"
            >
              <span className={`h-0.5 w-[22px] rounded bg-foreground transition-transform duration-300 ${menu ? 'translate-y-[7px] rotate-45' : ''}`} />
              <span className={`h-0.5 w-[22px] rounded bg-foreground transition-opacity ${menu ? 'opacity-0' : ''}`} />
              <span className={`h-0.5 w-[22px] rounded bg-foreground transition-transform duration-300 ${menu ? '-translate-y-[7px] -rotate-45' : ''}`} />
            </button>
          </div>
        </nav>
      </header>
      {menu && (
        <div className="fixed inset-x-4 top-[84px] z-[59] flex flex-col rounded-[20px] bg-white px-5 py-2 shadow-[0_16px_40px_rgba(17,17,17,0.14)] md:top-[88px] lg:hidden">
          {[...NAV, { to: '/auth', label: 'Iniciar sesión' }, { to: '/?crear=1', label: 'Crear mi tienda' }].map((n, i, all) => (
            <Link
              key={n.to}
              to={n.to}
              onClick={() => setMenu(false)}
              className={`py-3.5 font-medium ${i < all.length - 1 ? 'border-b border-border' : 'text-primary'}`}
            >
              {n.label}
            </Link>
          ))}
        </div>
      )}
    </>
  );
};

export const BlogFooter = () => (
  <footer className="mx-auto mt-10 max-w-[1320px] rounded-[28px] bg-white px-6 pb-6 pt-8 md:px-11 md:pb-6 md:pt-11">
    <div className="grid gap-8 border-t border-border pb-11 pt-7 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr] lg:gap-10">
      <div>
        <img src={`${A}/toogo-wordmark.webp`} alt="Toogo" className="h-[30px] w-auto" />
        <p className="mt-[18px] max-w-[22ch] text-[1.3rem] font-semibold leading-tight tracking-[-0.02em]">
          Tu tienda en línea, lista en minutos y manejada desde WhatsApp.
        </p>
      </div>
      <FooterCol title="Producto" links={[['/?crear=1', 'Crear mi tienda'], ['/precios', 'Precios'], ['/blog', 'Blog']]} />
      <div>
        <h4 className="mb-3.5 text-[15px] font-semibold">Soporte</h4>
        <Link to="/soporte" className="mb-2.5 block text-sm text-muted-foreground hover:text-foreground">Centro de ayuda</Link>
        <a href="mailto:soporte@toogo.store" className="mb-2.5 block text-sm text-muted-foreground hover:text-foreground">soporte@toogo.store</a>
      </div>
      <FooterCol title="Legal" links={[['/terminos-condiciones', 'Términos y condiciones'], ['/politica-privacidad', 'Política de privacidad']]} />
    </div>
    <div className="flex flex-col gap-2 border-t border-border pt-[22px] text-[13px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <span>Español · México</span>
      <span>© 2026 Toogo. Todos los derechos reservados.</span>
    </div>
  </footer>
);

const FooterCol = ({ title, links }: { title: string; links: [string, string][] }) => (
  <div>
    <h4 className="mb-3.5 text-[15px] font-semibold">{title}</h4>
    {links.map(([to, label]) => (
      <Link key={to} to={to} className="mb-2.5 block text-sm text-muted-foreground hover:text-foreground">{label}</Link>
    ))}
  </div>
);
