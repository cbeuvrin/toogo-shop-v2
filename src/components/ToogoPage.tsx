import type { ReactNode } from 'react';
import { ToogoFont } from './ToogoFont';

// Páginas de Toogo que no son de las tiendas (inicio de sesión, admin, ayuda,
// legales, soporte…): con el tema de Toogo, azul de Toogi y letra Outfit (ver
// src/styles/toogo-theme.css). El div no ocupa lugar (display: contents); solo
// activa el tema. Las páginas de las tiendas, su checkout incluido, no lo usan.
export const ToogoPage = ({ children }: { children: ReactNode }) => (
  <div className="tg-app contents">
    <ToogoFont />
    {children}
  </div>
);
