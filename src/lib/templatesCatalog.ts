// Catálogo único de plantillas: lo consumen el selector del dashboard
// (TemplateSelector) y el carrusel de la landing (Index). Al agregar una
// plantilla nueva aquí, aparece en ambos lados automáticamente.
//
// DISEÑO NUEVO: antes de publicarlo, corre `npm run check:legibilidad`. Revisa
// todos los diseños de este catálogo (el nuevo también, sin tocar nada más) con
// colores guardados de otros diseños, en computadora y celular, y falla si el
// título de la portada no se lee o si `heroText` no coincide con lo que se ve.
// Para pasarla, el diseño debe filtrar los colores guardados con makeStyleFor
// (src/lib/heroStyleFor.ts) o una regla equivalente: un color solo se respeta si
// se lee sobre su fondo.
export interface TemplateInfo {
    id: string;
    name: string;
    description: string;
    thumbnail: string;
    tags: string[];
    requires: string[];
    /**
     * Dónde va el título de la portada: 'sobre_foto' (encima de la foto),
     * 'fondo_liso' (sobre un fondo de color, aunque haya foto al lado) o
     * 'sin_titulo'. El Estudio pone el título en blanco solo en 'sobre_foto'.
     */
    heroText: 'sobre_foto' | 'fondo_liso' | 'sin_titulo';
}

export const TEMPLATES: TemplateInfo[] = [
    {
        id: 'default',
        heroText: 'sin_titulo',
        name: 'Atlántico (original)',
        description: 'Diseño limpio y equilibrado. Ideal para cualquier tipo de tienda.',
        thumbnail: '/assets/templates/atlantico.png',
        tags: ['Versátil', 'Clásico'],
        requires: []
    },
    {
        id: 'simple_live',
        heroText: 'sobre_foto',
        name: 'Pacífico',
        description: 'Energía y movimiento. Diseño dinámico con grandes visuales. Inspirado en marcas deportivas.',
        thumbnail: '/assets/templates/pacifico.png',
        tags: ['Deporte', 'Dinámico', 'Moderno'],
        requires: []
    },
    {
        id: 'minimal',
        heroText: 'sobre_foto',
        name: 'Mediterráneo',
        description: 'Sofisticación y espacio en blanco. Para marcas de alta gama.',
        thumbnail: '/assets/templates/mediterraneo.png',
        tags: ['Lujo', 'Moda'],
        requires: []
    },
    {
        id: 'fashion',
        heroText: 'fondo_liso',
        name: 'Adriático',
        description: 'Diseño moderno estilo revista. Ideal para marcas de ropa con fuerte identidad visual.',
        thumbnail: '/assets/templates/adriatico.png',
        tags: ['Moda', 'Editorial', 'Moderno'],
        requires: []
    },
    {
        id: 'fashion_hero',
        heroText: 'fondo_liso',
        name: 'Índico',
        description: 'Hero dividido: foto a la izquierda, texto a la derecha. Sin banner superior. Elegante y minimalista.',
        thumbnail: '/assets/templates/indico.png',
        tags: ['Moda', 'Hero Foto', 'Split Layout'],
        requires: []
    },
    {
        id: 'trendy_fashion',
        heroText: 'fondo_liso',
        name: 'Caribe',
        description: 'Hero con foto en forma orgánica a la derecha y texto elegante a la izquierda. Ideal para marcas de moda premium.',
        thumbnail: '/assets/templates/caribe.png',
        tags: ['Moda', 'Elegante', 'Premium'],
        requires: []
    },
    {
        id: 'nature',
        heroText: 'sobre_foto',
        name: 'Nature & Earth',
        description: 'Diseño natural y orgánico con un layout limpio y elegante. Ideal para marcas ecológicas, outdoor o sustentables.',
        thumbnail: '/assets/templates/nature.png',
        tags: ['Ecológico', 'Outdoor', 'Limpio'],
        requires: []
    },
    {
        id: 'premium_brand',
        heroText: 'sobre_foto',
        name: 'Premium Brand',
        description: 'Plantilla de alta conversión con colores oscuros, ideal para mostrar múltiples características y recomendaciones.',
        thumbnail: '/assets/templates/premium_brand.svg',
        tags: ['Premium', 'Café', 'Oscuro'],
        requires: []
    },
    {
        id: 'bauhaus',
        heroText: 'fondo_liso',
        name: 'Bauhaus',
        description: 'Editorial con geometría y colores primarios. Tipografía masiva y layout asimétrico. Ideal para marcas de arte, diseño y productos creativos.',
        thumbnail: '/assets/templates/bauhaus.svg',
        tags: ['Editorial', 'Arte', 'Geométrico'],
        requires: []
    },
    {
        id: 'cyber',
        heroText: 'fondo_liso',
        name: 'Cyber',
        description: 'Modo oscuro futurista con acentos neón, glassmorphism y tipografía monoespacio. Ideal para tech, gaming, streetwear o productos digitales.',
        thumbnail: '/assets/templates/cyber.svg',
        tags: ['Tech', 'Dark', 'Neón'],
        requires: []
    },
    {
        id: 'aurora',
        heroText: 'fondo_liso',
        name: 'Aurora',
        description: 'Calma visual con tonos suaves, títulos centrados y fotografías amplias. Ideal para belleza, bienestar y cuidado personal.',
        thumbnail: '/assets/templates/aurora.svg',
        tags: ['Belleza', 'Bienestar', 'Suave'],
        requires: []
    },
    {
        id: 'terracota',
        heroText: 'fondo_liso',
        name: 'Terracota',
        description: 'Tipografía serif, tonos cálidos y fotografías en una composición asimétrica. Para artesanías, decoración y objetos para el hogar.',
        thumbnail: '/assets/templates/terracota.svg',
        tags: ['Artesanal', 'Hogar', 'Cálido'],
        requires: []
    },
    {
        id: 'orbita',
        heroText: 'fondo_liso',
        name: 'Órbita',
        description: 'Color, tipografía de gran tamaño y bloques redondeados. Un diseño expresivo para marcas creativas, papelería y accesorios.',
        thumbnail: '/assets/templates/orbita.svg',
        tags: ['Creativo', 'Colorido', 'Moderno'],
        requires: []
    },
    {
        id: 'bazar',
        heroText: 'fondo_liso',
        name: 'Bazar Segunda Vida',
        description: 'Rojo intenso, titulares grandes y fotografía editorial en blanco y negro. Un diseño directo para moda, vintage y prendas de segunda mano.',
        thumbnail: '/assets/templates/bazar.webp',
        tags: ['Moda', 'Vintage', 'Editorial'],
        requires: []
    },
    {
        id: 'glow',
        heroText: 'fondo_liso',
        name: 'Glow',
        description: 'Rosa, amarillo y formas orgánicas con categorías en tarjetas de color. Para papelería, regalos y marcas creativas.',
        thumbnail: '/assets/templates/glow.webp',
        tags: ['Papelería', 'Colorido', 'Creativo'],
        requires: []
    },
];
