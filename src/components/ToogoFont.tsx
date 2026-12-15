import { Helmet } from 'react-helmet-async';

// Letra de la portada (Outfit) para las páginas con el tema de Toogo (.tg-app,
// ver src/styles/toogo-theme.css). Se pide aquí y no en index.html para que
// las tiendas de los clientes no la descarguen.
export const ToogoFont = () => (
  <Helmet>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  </Helmet>
);
