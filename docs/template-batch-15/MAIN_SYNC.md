# Integración local con main — 23 de diciembre de 2026

Trabajo guardado en `studio` mediante el commit `3961b8a`, sin usar stash. Después de `git fetch origin`, se integró `origin/main` (`45ef187`) en el merge `195af9e`, sin conflictos.

Se conserva la integración de las 15 plantillas: `TEMPLATE_NAMES`, capacidades y posiciones reales de banners. Se corrigieron también tres instrucciones posteriores que todavía suponían cuatro banners en todas las plantillas.

## Cambios de producción conservados

- WhatsApp: `get_activation_state`, `ACTIVATION_STEPS`, `activationNote`, ficha desde foto, mensaje multimodal, fallback de visión y `example` en `list_products`.
- Quick setup: `is_example` para productos de muestra, generación de imágenes y reglas actuales de títulos.
- Direcciones del Estudio: reglas y sanitizadores de `heroCopy`, junto con los 15 diseños y Fraunces.
- Onboarding, embudo y migraciones: coinciden con `origin/main`, sin modificaciones propias. No se ejecutó ninguna migración.

## Comprobaciones

| Comprobación | Resultado |
| --- | --- |
| `git merge-base --is-ancestor 45ef187 HEAD` | Correcto |
| `npm run build` | Correcto |
| `npx esbuild supabase/functions/whatsapp-ai-agent/index.ts --format=esm` | Correcto; salida en `/tmp/toogo-main-whatsapp-ai-agent.js` |
| Herramientas IA con respuestas simuladas y paridad de catálogos | 22 pruebas correctas; 15 IDs |
| Cinco demos locales después del merge | 15 vistas correctas: ordenador, iPad y celular; catálogo operativo |
| `npx tsc --noEmit -p tsconfig.app.json` | 51 errores ya presentes en `origin/main`; ninguno nuevo |
| ESLint sobre los 30 archivos JS/TS del lote | 286 errores y 8 avisos ya presentes en `origin/main`; ninguno nuevo |

El baseline se ejecutó sobre una copia aislada de `45ef187` en `/tmp/toogo-main-baseline-45ef187`. La comparación ignora números de línea desplazados por las inserciones. Se corrigieron dos accesos a un campo inexistente de los ajustes en la vista previa, tres usos nuevos de `any` y el aviso de Fast Refresh de la demo local. Los fallos globales de TypeScript y ESLint siguen pendientes en el código existente.

Logs y comparaciones: `/tmp/toogo-main-typecheck.log`, `/tmp/toogo-main-baseline-typecheck.log`, `/tmp/toogo-main-eslint.json`, `/tmp/toogo-main-baseline-eslint.json`, `/tmp/toogo-main-tsc-clean-diff.json` y `/tmp/toogo-main-eslint-clean-diff.json`.

Resultados de las vistas locales: `/tmp/toogo-main-preview-results.json`.

Esta integración de `origin/main` se realizó en `toogo-studio`. La copia del motor V2 conserva su trabajo local independiente.

## Antes de publicar

Hace falta aprobación expresa del usuario para push o despliegues. Antes, volver a traer `origin/main` y comprobar su inclusión. No usar `supabase db push` ni repetir las migraciones de activación ya aplicadas en producción. Tras cualquier despliegue autorizado, descargar la función y compararla con la copia local.

No se hicieron pushes ni despliegues en esta integración.
