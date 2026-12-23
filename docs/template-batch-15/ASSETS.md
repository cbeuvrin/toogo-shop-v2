# Recursos de muestra para Bazar Segunda Vida y Glow

Las fotos se generaron con la herramienta integrada `image_gen`; no se utilizó CLI, una API externa propia ni claves del proyecto. Los dos mockups aportados por el usuario se usaron como referencias de estilo y composición. Las imágenes de muestra no añaden inventario a ninguna tienda.

Todos los recursos finales están guardados y sincronizados en `toogo-studio` y `toogo-design-engine-v2`, bajo `public/assets/templates/demos/`. Los PNG originales de generación siguen conservados en `/Users/cbeuvrin/.codex/generated_images/01a29f49-317d-7703-ab77-c6b7f4546ab1/`.

## Archivos finales

| Archivo | Dimensiones | Tamaño | Alfa |
| --- | --- | --- | --- |
| `bazar-hero.webp` | 1122 × 1402 | 214 KB | No |
| `glow-hero.webp` | 1000 × 1250 | 330 KB | Sí |
| `glow-hero.png` | 1122 × 1402 | 2737 KB | Sí |
| `glow-cuadernos.webp` | 600 × 600 | 19 KB | No |
| `glow-plumas.webp` | 600 × 600 | 12 KB | No |
| `glow-agendas.webp` | 600 × 600 | 17 KB | No |
| `bazar-chaqueta.webp` | 600 × 600 | 44 KB | No |
| `bazar-sueter.webp` | 600 × 600 | 47 KB | No |
| `bazar-jeans.webp` | 600 × 600 | 29 KB | No |
| `bazar-lentes.webp` | 600 × 600 | 8 KB | No |

Se aplicó únicamente redimensionado proporcional y codificación WebP/PNG mediante Sharp; no se modificaron escenas, personas, productos ni fondos fuera de la herramienta de generación. El WebP de Glow conserva alfa real para que el diseño añada la forma amarilla por CSS. El PNG de Glow queda como copia maestra local; la vista de tienda debe servir `glow-hero.webp`.

## Fuente local

`public/assets/fonts/Fraunces.ttf` es la fuente variable original de [Google Fonts](https://github.com/google/fonts/tree/main/ofl/fraunces), con ejes `SOFT`, `WONK`, `opsz` y `wght`. Su [licencia SIL Open Font License 1.1](https://raw.githubusercontent.com/google/fonts/main/ofl/fraunces/OFL.txt) y copyright se incluyen en `Fraunces-OFL.txt`. Ambos archivos se guardaron en las dos copias del proyecto. No se requieren solicitudes a Google Fonts en tiempo de ejecución.

## Prompts de generación

### bazar-hero

Use case: photorealistic-natural. Asset type: a standalone fashion editorial photograph for the right-hand hero panel of a real website, NOT a website mockup. The supplied image is a mood/composition reference only: use the fashion photo visible inside its computer/tablet screens as guidance. Generate a new portrait 4:5 photograph, approximately 1200x1500. Two adult fashion models wearing vintage black leather jackets in front of brutalist concrete architecture. Woman in the foreground with short tousled dark hair and hoop earrings, looking confidently toward camera from slightly above the camera; adult man behind and to her right with curly dark hair, sunglasses and layered casual hoodie beneath leather jacket, looking away. Crop at upper hips. Low-angle street-style editorial fashion photography, high-contrast BLACK AND WHITE only, believable natural faces, skin texture and leather grain, soft overcast daylight, strong composition usable in a responsive crop. Image fills entire canvas edge to edge. No typography, no logos, no text, no device frames, no UI, no collage, no borders, no watermark.

### glow-hero

Use case: photorealistic-natural. Asset type: transparent PNG cutout photo for a cheerful stationery store hero. The attached mockup is a mood and wardrobe/composition reference ONLY; generate a NEW standalone subject cutout, not a website or screen. One adult woman age 25-30 with wavy curly brown hair in a loose updo, pink sunglasses resting on her head, warm authentic happy smile, pink-and-cream wide-striped chunky knit sweater. She hugs a pink spiral notebook with a large simple cream-and-yellow daisy on the cover and a yellow spiral notebook, and holds a small fan of pastel mint/pink/yellow pens. Pose three-quarter angle, head slightly tilted, photographed waist-up including both elbows/forearms and full top of hair and sunglasses, generous transparent margin around subject. Charming expressive lifestyle/catalog photography with real skin and knit texture, soft clean studio lighting. Genuinely transparent background and clean alpha edges, preserve all flyaway curls, no yellow blob or any background; website CSS will add its own background shape later. Portrait 4:5 composition. No lettering anywhere on notebook covers, no logos, no UI, no device frames, no typography, no watermarks.

### glow-cuadernos

Use case: product-mockup. Asset type: real e-commerce category/product photograph, not a website/mockup, square 1:1 composition. One coherent studio image, high-quality photorealistic textures, diffuse soft light and restrained natural grounding shadow. Entire product visible with ample margin to all edges, centered in canvas. No text, no lettering, no labels, no brand/logo, no UI/device/frame, no watermark. A single pink spiral notebook viewed from slightly above, tilted about 12degrees counterclockwise. Black metal wire binding on left, cream page edges, cheerful two-tone lightpink/deeppink flowing wave pattern on front cover, no writing. Background uniform very pale buttery yellow #FFF1BE. Friendly colorful stationery catalog style matching the reference category photo.

### glow-plumas

Use case: product-mockup. Asset type: real e-commerce category/product photograph, not a website/mockup, square 1:1 composition. One coherent studio image, high-quality photorealistic textures, diffuse soft light and restrained natural grounding shadow. Entire product visible with ample margin to all edges, centered in canvas. No text, no lettering, no labels, no brand/logo, no UI/device/frame, no watermark. Four pastel retractable ballpoint pens, mint turquoise, pink, sunshine yellow, lavender, arranged parallel like a gently spread fan at a diagonal from lowerleft to upperright. Pen tips point down. Clean matte pastel plastic and precise small clips, full pens visible. Uniform very pale blush-pink #FDE4EC background. Cheerful stationery catalog style.

### glow-agendas

Use case: product-mockup. Asset type: real e-commerce category/product photograph, not a website/mockup, square 1:1 composition. One coherent studio image, high-quality photorealistic textures, diffuse soft light and restrained natural grounding shadow. Entire product visible with ample margin to all edges, centered in canvas. No text, no lettering, no labels, no brand/logo, no UI/device/frame, no watermark. One spiral-bound planner notebook, black wire binding at left and pink elastic closure band running vertically near right edge. Cover features a stylish checkerboard patchwork of pastel mint green, cream, butter yellow and very light peach blocks, blank cover with no writing. Slight clockwise tilt, photographed from above. Uniform pale mint #D3F3EA background. Cheerful colorful stationery catalog photo.

### bazar-chaqueta

Use case: product-mockup. Asset type: real e-commerce category/product photograph, not a website/mockup, square 1:1 composition. One coherent studio image, high-quality photorealistic textures, diffuse soft light and restrained natural grounding shadow. Entire product visible with ample margin to all edges, centered in canvas. No text, no lettering, no labels, no brand/logo, no UI/device/frame, no watermark. A single vintage black leather motorcycle jacket, photographed straight-on in a tidy flat-lay like an online second-hand fashion catalog. Silver asymmetric zipper, wide lapels, long sleeves, slightly worn leather grain. No person or hanger visible. Uniform very light warm gray #F3F1EF background. Jacket dominates central canvas while every cuff and hem remains visible.

### bazar-sueter

Use case: product-mockup. Asset type: real e-commerce category/product photograph, not a website/mockup, square 1:1 composition. One coherent studio image, high-quality photorealistic textures, diffuse soft light and restrained natural grounding shadow. Entire product visible with ample margin to all edges, centered in canvas. No text, no lettering, no labels, no brand/logo, no UI/device/frame, no watermark. One cream ivory cable-knit long-sleeve crew-neck sweater in a tidy symmetrical flat-lay, chunky braided cable texture and ribbed cuffs/neck/hem. No person or hanger. Uniform very light warm gray #F3F1EF background, gentle grounding shadow. High-end second-hand clothing catalog photo, all sleeves and hem fully visible.

### bazar-jeans

Use case: product-mockup. Asset type: real e-commerce category/product photograph, not a website/mockup, square 1:1 composition. One coherent studio image, high-quality photorealistic textures, diffuse soft light and restrained natural grounding shadow. Entire product visible with ample margin to all edges, centered in canvas. No text, no lettering, no labels, no brand/logo, no UI/device/frame, no watermark. A single pair of faded black straight-leg vintage jeans, tidily arranged as a full-length flat-lay with legs relaxed slightly apart, classic five pockets and dark seams, natural worn charcoal denim texture. No person/hanger. Uniform very light warm gray #F3F1EF background. Whole jeans including waistband and both hems visible, no cropped edges.

### bazar-lentes

Use case: product-mockup. Asset type: real e-commerce category/product photograph, not a website/mockup, square 1:1 composition. One coherent studio image, high-quality photorealistic textures, diffuse soft light and restrained natural grounding shadow. Entire product visible with ample margin to all edges, centered in canvas. No text, no lettering, no labels, no brand/logo, no UI/device/frame, no watermark. One pair of sleek black cat-eye sunglasses with thick polished acetate frame and smoky dark lenses. Product photographed from a shallow three-quarter angle, arms extending naturally behind frame. Uniform very light warm gray #F3F1EF background and gentle studio grounding shadow. Premium vintage accessory catalog photo.
