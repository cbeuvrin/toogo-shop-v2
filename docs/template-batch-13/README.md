# Aurora, Terracota y Órbita

Tres diseños nuevos incorporados al catálogo existente: el lote pasa de 10 a 13 plantillas. Disponibles en las copias locales `toogo-studio` y `toogo-design-engine-v2`.

| Diseño | Estilo | Escritorio | Móvil |
| --- | --- | --- | --- |
| Aurora (`aurora`) | Lavanda, título centrado y fotografía panorámica. Belleza y bienestar. | [Vista](aurora-desktop.png) | [Vista](aurora-mobile.png) |
| Terracota (`terracota`) | Tonos cálidos, letra serif y collage de fotografías. Artesanal y hogar. | [Vista](terracota-desktop.png) | [Vista](terracota-mobile.png) |
| Órbita (`orbita`) | Azul y lima, bloques redondeados y tipografía grande. Marcas creativas. | [Vista](orbita-desktop.png) | [Vista](orbita-mobile.png) |

Las imágenes de las capturas son ilustraciones de muestra. Cada tienda utiliza sus productos, textos, fotos y colores.

## Sincronización con la otra sesión

[Merge de `origin/studio` y archivos protegidos](STUDIO_SYNC.md). Las tres entradas de quick setup están en `_shared/quickSetupPrompt.ts`; `ai-quick-setup/index.ts` conserva la versión de upstream.

## Integración

- Selector del panel, catálogo compartido, propuestas del Estudio y registros de IA.
- Portada de tienda, catálogo, temas de detalle de producto y carrito compartido.
- Editor visual: textos, botones, fuentes, visibilidad por dispositivo, fondos e imágenes con recorte.
- Las tres comparten la lógica comercial en `src/templates/layouts/CollectionTemplates/`, con composiciones propias por diseño.

## Revisión ampliada de pantallas

[Capturas y ajustes de celular, iPad y ordenador](responsive/README.md): 14 tamaños simulados, con vistas verticales y horizontales.

## Editor visual e IA

Las tres utilizan los mismos datos del editor y las herramientas de Toogi para plantilla, colores, logo, banners, textos, fuentes y fondos. El editor manual también ofrece ajustes por dispositivo y acciones de botones.

La IA recibe las posiciones reales de imágenes (Aurora y Órbita: una; Terracota: dos) y los bloques que estas plantillas no muestran. El catálogo del prompt se deriva del registro compartido para incluir siempre las plantillas disponibles.

Se aprobaron 21 pruebas locales de herramientas y propuestas con base de datos simulada. No se ha probado una conversación con IA real en esta integración. Falta desplegar el frontend y las funciones consumidoras actualizadas, entre ellas `whatsapp-ai-agent` y `design-from-inspiration`; también hay cambios locales en `studio-toogi` y `ai-quick-setup`.

Mover, añadir o reordenar secciones corresponde al motor V2 que sigue en desarrollo.

## Verificación local

- Compilación de producción aprobada en ambas copias.
- 175 pruebas del motor de diseño y comprobación de tipos del motor aprobadas.
- 85 comprobaciones en Chrome: escritorio, móvil, edición en contenedor móvil, navegación con `host`, búsqueda, categorías, detalle de producto, carrito con precio de oferta e imágenes, y nombres largos. [Resultados](browser-results.json).
- ESLint aprobado para el componente nuevo, catálogo, configuración del editor, temas de producto y formatos de imagen.

La prueba de navegador utiliza datos de muestra y respuestas de red simuladas. No crea tiendas ni ejecuta cobros.

Para repetirla desde `toogo-studio`, inicia `npm run dev -- --host 127.0.0.1 --port 8084 --strictPort` y ejecuta `node docs/template-batch-13/verify.mjs`. Requiere Google Chrome local; el script crea una página temporal de prueba y la elimina al terminar.

Cambios locales. No se ejecutaron migraciones ni despliegues.
