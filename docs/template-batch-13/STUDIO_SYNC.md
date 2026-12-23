# Integración de origin/studio

Se ejecutó `git fetch origin` y `git merge origin/studio`. Las ramas locales `studio` y `codex/design-engine-phase-4` quedaron basadas en `9b24477`, que incluye `43031a2`, `0a27b57`, `019defb` y `9d7f242`, además de la extracción del prompt y la dirección creativa.

## Archivos conservados de upstream

Sin cambios locales respecto de `origin/studio`:

- `supabase/functions/ai-quick-setup/index.ts`
- `supabase/functions/_shared/generateStoreImage.ts`
- `supabase/functions/_shared/creativeDirection.ts`
- `supabase/functions/_shared/optimizeGeneratedImage.ts`
- `src/lib/heroStyleFor.ts`
- `src/components/ui/LogoDisplay.tsx`
- `src/studio/studioCreate.ts`

Las tres entradas nuevas (`aurora`, `terracota`, `orbita`) se añadieron solamente a `AVAILABLE_TEMPLATES` en `supabase/functions/_shared/quickSetupPrompt.ts`. El resto de ese archivo conserva la versión de upstream.

En la copia V2 se mantuvo el wrapper de `CustomTemplate.tsx`. El arreglo de menú móvil de upstream se trasladó a `LegacyCustomTemplate.tsx`; su implementación coincide con la plantilla legacy actual. Se comprobó contra el respaldo que siguen intactos el servidor, renderer, contratos, pruebas y configuración de fases 2–4.

Los cambios locales se resguardaron antes de los merges; los respaldos y stashes de integración se conservaron. No hay conflictos pendientes. No se ejecutaron push ni despliegues.

## Verificaciones

- Compilación de producción en ambas copias.
- 175 pruebas del motor y comprobación de tipos de renderer/servidor.
- 21 pruebas de herramientas de diseño y propuestas.
- Paridad de las 13 plantillas entre frontend y quick setup.
- Aceptación de los tres IDs nuevos en `callGemini`, con HTTP simulado; reintento de texto comprobado sin llamadas externas.
- Repetición de las pruebas de editor y tamaños de pantalla después del merge; evidencia en esta carpeta.

Antes de cualquier push o despliegue, volver a consultar `origin/studio` e integrar los cambios nuevos que haya publicado la otra sesión. No desplegar una copia antigua de `ai-quick-setup` ni restaurar el catálogo dentro de su `index.ts`.
