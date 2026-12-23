# Revisión de celular, iPad y ordenador

Revisión de Aurora, Terracota y Órbita en Chrome local con tamaños de pantalla y controles táctiles simulados. Las capturas utilizan productos e ilustraciones de muestra; no se realizaron cobros. No sustituye una comprobación en un iPad físico con Safari.

## Capturas finales

| Plantilla | Celular 320 px | Celular 390 px | iPad vertical 820 px | iPad horizontal 1180 px | Ordenador 1440 px |
| --- | --- | --- | --- | --- | --- |
| Aurora | [Ver](aurora-phone-small.png) | [Ver](aurora-phone.png) | [Ver](aurora-ipad-air.png) | [Ver](aurora-ipad-air-landscape.png) | [Ver](aurora-desktop.png) |
| Terracota | [Ver](terracota-phone-small.png) | [Ver](terracota-phone.png) | [Ver](terracota-ipad-air.png) | [Ver](terracota-ipad-air-landscape.png) | [Ver](terracota-desktop.png) |
| Órbita | [Ver](orbita-phone-small.png) | [Ver](orbita-phone.png) | [Ver](orbita-ipad-air.png) | [Ver](orbita-ipad-air-landscape.png) | [Ver](orbita-desktop.png) |

También se revisaron anchos de 375, 430, 768, 1024, 1280, 1366 y 1920 px, con distintas alturas y orientaciones: 14 combinaciones en total y 42 vistas principales.

## Ajustes aplicados

- Controles principales con áreas táctiles de al menos 44 × 44 px.
- Texto y precios más legibles en celular y tablet; buscador de 16 px y teclado de búsqueda.
- Cabecera adaptable y tamaño de logo móvil independiente; menú compacto en iPad vertical.
- Imagen cuadrada de Órbita conservada cuando aumenta la altura del texto.
- Precios con descuento agrupados y botones de las tarjetas alineados.
- Carrito con lista desplazable, total y botón de pago visibles incluso con seis productos y en horizontal.
- Detalles de Aurora y Órbita con esquinas de 24 px y cierre táctil amplio.

El problema del carrito se reprodujo antes del cambio: a 390 × 844 px, el botón de pago terminaba a 1018 px, fuera de pantalla. [Antes](cart-six-before.png) · [Después](cart-six-phone.png) · [Pantalla horizontal](cart-six-phone-landscape.png).

## Evidencia y repetición

**511 comprobaciones aprobadas**, más 85 comprobaciones funcionales del lote. [Resultados completos](results.json). Incluyen geometría, recortes por dispositivo, legibilidad, menú táctil, editor con anchos de tablet, carrito y detalle de producto.

Desde `toogo-studio`, con el servidor local en el puerto 8084, ejecutar `node docs/template-batch-13/verify-responsive.mjs`. La prueba crea y elimina su página temporal. Las pruebas funcionales del lote se repiten con `node docs/template-batch-13/verify.mjs`.
