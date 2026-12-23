# Bazar Segunda Vida y Glow

Dos plantillas añadidas al lote local: ahora hay **15 diseños**. Implementadas a partir de las dos referencias aportadas por el usuario, con fotografías de muestra nuevas y elementos reales de HTML/CSS editables.

[Integración actual con `origin/main` (`45ef187`) y resultados de comprobación](MAIN_SYNC.md).

| Plantilla | Tres pantallas | Ordenador | iPad | Celular |
| --- | --- | --- | --- | --- |
| Bazar Segunda Vida (`bazar`) | [Comparación](Bazar-en-tres-pantallas.png) | [Página completa](review/bazar-desktop.png) | [Ver](review/bazar-ipad.png) | [Ver](review/bazar-mobile.png) |
| Glow (`glow`) | [Comparación](Glow-en-tres-pantallas.png) | [Página completa](review/glow-desktop.png) | [Ver](review/glow-ipad.png) | [Ver](review/glow-mobile.png) |

[Galería de vistas previas](preview.html).

[Ver las cinco plantillas en local](local.html): Aurora, Terracota, Órbita, Bazar y Glow, con vistas interactivas de ordenador, iPad y celular. Con Vite activo en el puerto 8084: `http://127.0.0.1:8084/docs/template-batch-15/local.html`.

Bazar conserva la composición roja y editorial, con la foto a la derecha en ordenador/iPad y arriba del título en celular. Glow utiliza rosa, amarillo y menta, letra Fraunces, fotografía con transparencia y categorías en tarjetas: horizontales en ordenador, verticales en iPad y filas en celular.

## Editor e IA

Los dos diseños comparten con el lote el editor de textos, botones, fuentes, fondos, logo y foto principal, además del carrito, catálogo, búsqueda y detalle de producto. Glow añade el título editable de sus categorías favoritas. Sus imágenes de categorías se obtienen de las imágenes de categoría o de sus productos; el asistente sólo puede modificar los campos admitidos por sus herramientas.

Quick setup registra los 15 IDs exclusivamente en `_shared/quickSetupPrompt.ts`. Las propuestas de IA del Estudio también incluyen los nuevos diseños en `_shared/designDirections.ts`, y Fraunces está disponible en los controles de tipografía. Se conserva la versión de `origin/studio` de `ai-quick-setup/index.ts`, los helpers de generación de imágenes y `heroStyleFor.ts`.

La compatibilidad con las herramientas de IA se probó localmente con respuestas y base de datos simuladas; no se realizaron conversaciones con IA real ni cambios en tiendas.

## Verificación

- 14 tamaños simulados, desde 320 px hasta 1920 px, con iPad vertical/horizontal: **28 vistas y 263 comprobaciones** de los diseños nuevos. [Resultados](review/results.json).
- Editor de ordenador/tablet/celular, tipografía local, fotos, fondos, categorías, navegación, búsqueda, detalle, carrito y recorte PNG con transparencia.
- Compilación de ambas copias; 175 pruebas y comprobación de tipos del motor V2, 22 pruebas con herramientas IA simuladas y 59 comprobaciones de direcciones creativas. Regresiones del editor/lote anterior. Integración con `origin/studio` hasta `29ea40b`, preservando el catálogo por categoría, los logos y las nuevas direcciones creativas.
- Imágenes de muestra comprimidas en WebP y fuente local; los productos de ejemplo no se añaden a ninguna tienda real.

Para repetir la verificación: iniciar el servidor Vite local en `127.0.0.1:8084` y ejecutar `node docs/template-batch-15/verify.mjs`. La prueba crea una página temporal y la elimina al terminar. La galería se captura con `node docs/template-batch-15/capture-preview.mjs`.

[Recursos, rutas, prompts de generación y licencia de la fuente](ASSETS.md). Imágenes creadas con la herramienta integrada `image_gen`; las formas, títulos, botones y composiciones son código de la plantilla.

El lote de diseños está en `toogo-studio` y `toogo-design-engine-v2`; la actualización posterior con `origin/main` se integró en `toogo-studio`. **Sin push ni despliegues.** Antes de publicar, traer e integrar lo último de `origin/main`, comprobar su inclusión y obtener aprobación expresa del usuario.
