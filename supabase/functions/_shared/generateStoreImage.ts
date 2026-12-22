// Generación de imágenes de la tienda con Gemini (logo, banner, fotos).
// Lo usa ai-quick-setup; vive aparte para poder reintentar y regenerar.
import { makeTransparentLogo, optimizeGeneratedImage } from './optimizeGeneratedImage.ts';

/**
 * Genera una imagen con Gemini 2.0 Flash Image, la sube a Supabase Storage,
 * y retorna la URL pública. Si falla en cualquier paso retorna null (tolerante).
 */
// Lista de modelos a probar en orden. El primero que funcione gana.
const IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-2.5-flash-image-preview',
  'gemini-2.0-flash-preview-image-generation',
  // 'imagen-3.0-generate-002' eliminado: usa el endpoint :predict, no
  // :generateContent — con esta llamada siempre falla y solo suma latencia.
];

export async function generateAndUploadImage(
  supabase: any,
  googleApiKey: string,
  prompt: string,
  bucket: 'logos' | 'banners' | 'product-images',
  tenantId: string,
  filePrefix: string,
  errorCollector: string[]
): Promise<string | null> {
  let lastError = '';
  // Proporción pedida a Gemini: sin esto el banner "16:9" llegaba como cuadrado
  // con franjas blancas. Solo los modelos 2.5 aceptan imageConfig.
  const isBannerLike = filePrefix === 'banner' || /^story_/.test(filePrefix);
  const aspectRatio = isBannerLike ? '16:9' : '1:1';
  const callModel = (model: string, withAspect: boolean) =>
    fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${googleApiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: withAspect
            ? { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio } }
            : { responseModalities: ['IMAGE', 'TEXT'] },
        }),
      }
    );

  for (const model of IMAGE_MODELS) {
    try {
      console.log(`[AI Setup] 🎨 Trying ${model} for ${filePrefix}...`);
      const wantsAspect = model.startsWith('gemini-2.5');
      let imageRes = await callModel(model, wantsAspect);
      if (!imageRes.ok && imageRes.status === 400 && wantsAspect) {
        // Si el modelo no acepta imageConfig, se repite sin proporción.
        console.warn(`[AI Setup] ⚠️ ${model} rechazó imageConfig para ${filePrefix}; reintento sin proporción`);
        imageRes = await callModel(model, false);
      }

      if (!imageRes.ok) {
        const errTxt = await imageRes.text();
        lastError = `${model}: ${imageRes.status} ${errTxt.substring(0, 200)}`;
        console.warn(`[AI Setup] ⚠️ ${filePrefix} failed with ${model}:`, imageRes.status, errTxt.substring(0, 200));
        continue; // Probar siguiente modelo
      }

      const imgData = await imageRes.json();
      const parts = imgData.candidates?.[0]?.content?.parts || [];
      const inlinePart = parts.find((p: any) => p.inlineData);
      if (!inlinePart?.inlineData?.data) {
        lastError = `${model}: no inline data returned`;
        console.warn(`[AI Setup] ⚠️ ${model} returned no image for ${filePrefix}`);
        continue;
      }

      const base64Data = inlinePart.inlineData.data;
      const rawMimeType = inlinePart.inlineData.mimeType || 'image/png';
      const rawBytes = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
      // Gemini entrega PNG de 1-2.5 MB: fotos y banner se suben en JPEG (~100 KB).
      // El logo se queda en PNG, sin el fondo blanco (transparente) y recortado.
      // Banner e historias: se recortan las franjas lisas si Gemini las puso.
      const { bytes, mimeType, ext } = bucket === 'logos'
        ? await makeTransparentLogo(rawBytes, rawMimeType)
        : await optimizeGeneratedImage(rawBytes, rawMimeType, /^(product|story)_/.test(filePrefix) ? 1200 : 1920, { trimBands: isBannerLike });
      const fileName = `ai-generated/${tenantId}/${filePrefix}_${Date.now()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from(bucket)
        .upload(fileName, bytes, { contentType: mimeType, upsert: false, cacheControl: '31536000' });

      let savedName = fileName;
      if (uploadErr) {
        // Un tropiezo de Storage no debe dejar la tienda sin logo/banner: se
        // reintenta una vez con otro nombre y, si vuelve a fallar, queda anotado.
        console.warn(`[AI Setup] ⚠️ Upload failed (${bucket}/${filePrefix}), reintento:`, uploadErr);
        await new Promise((r) => setTimeout(r, 800));
        savedName = `ai-generated/${tenantId}/${filePrefix}_${Date.now()}_r.${ext}`;
        const { error: retryErr } = await supabase.storage
          .from(bucket)
          .upload(savedName, bytes, { contentType: mimeType, upsert: false, cacheControl: '31536000' });
        if (retryErr) {
          lastError = `upload failed: ${retryErr.message || uploadErr.message}`;
          console.error(`[AI Setup] ❌ Upload failed twice (${bucket}/${filePrefix}):`, retryErr);
          errorCollector.push(`${filePrefix}: ${lastError}`);
          return null;
        }
      }

      const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(savedName);
      console.log(`[AI Setup] ✅ ${bucket}/${filePrefix} uploaded with ${model}:`, publicData.publicUrl);
      return publicData.publicUrl;
    } catch (err: any) {
      lastError = `${model}: ${err.message || err}`;
      console.warn(`[AI Setup] ⚠️ Exception for ${filePrefix} with ${model}:`, err);
      continue;
    }
  }

  // Si llegamos acá, ningún modelo funcionó
  console.error(`[AI Setup] ❌ All image models failed for ${filePrefix}. Last error: ${lastError}`);
  errorCollector.push(`${filePrefix}: ${lastError}`);
  return null;
}

/** Reintenta una imagen que salió null (una vez, tras una pausa corta). */
export async function generateWithRetry(
  ...args: Parameters<typeof generateAndUploadImage>
): Promise<string | null> {
  const first = await generateAndUploadImage(...args);
  if (first) return first;
  console.warn(`[AI Setup] 🔁 Reintentando ${args[5]}...`);
  await new Promise((r) => setTimeout(r, 1500));
  return generateAndUploadImage(...args);
}

export function logoPrompt(storeName: string, businessHint: string, primary: string, secondary: string) {
  return `Logo minimalista para una tienda llamada "${storeName}".
Negocio: ${businessHint}
Estilo: limpio, moderno, vectorial, fondo BLANCO sólido.
Paleta de colores principal: ${primary} y ${secondary}.
Formato: cuadrado, alta calidad, sin texto adicional excepto el nombre de la tienda si es necesario.
NO incluir slogans ni texto explicativo. Solo el isotipo o logotipo limpio.`;
}

export function bannerPrompt(storeName: string, businessHint: string, primary: string, secondary: string, background: string) {
  return `Banner cinematográfico de tienda online para "${storeName}".
Negocio: ${businessHint}
Estilo: fotografía de marketing premium, ambientación realista del producto/rubro, profesional.
Paleta visual: ${primary}, ${secondary}, ${background}.
Formato: panorámico horizontal 16:9, sin texto, sin logos, sin marcas comerciales.
Iluminación profesional, composición elegante, alta resolución.`;
}

/** Guarda el logo en tenant_settings y el banner como banner principal (sort=0). */
export async function saveLogoAndBanner(supabase: any, tenantId: string, logoUrl: string | null, bannerUrl: string | null) {
  if (logoUrl) {
    await supabase.from('tenant_settings').update({ logo_url: logoUrl }).eq('tenant_id', tenantId);
  }
  if (bannerUrl) {
    // Limpiar banners existentes con sort=0 para evitar duplicados: el banner_main
    // de una corrida anterior y el banner de ejemplo que deja bootstrap-complete-tenant
    // (banner_1, también sort=0). Si quedan los dos, la tienda muestra el que la
    // consulta devuelva al último y a veces tapaba al generado con el de ejemplo.
    await supabase.from('visual_editor_data').delete()
      .eq('tenant_id', tenantId).eq('element_type', 'banner').eq('element_id', 'banner_main');
    await supabase.from('visual_editor_data').delete()
      .eq('tenant_id', tenantId).eq('element_type', 'banner').eq('element_id', 'banner_1')
      .eq('data->>imageUrl', '/assets/default-banner.jpg');
    await supabase.from('visual_editor_data').insert({
      tenant_id: tenantId,
      element_type: 'banner',
      element_id: 'banner_main',
      data: { imageUrl: bannerUrl, sort: 0, position: 'center center' },
    });
  }
}
