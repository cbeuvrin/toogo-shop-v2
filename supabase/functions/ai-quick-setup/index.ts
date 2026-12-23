import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import { generateAndUploadImage, generateWithRetry, saveLogoAndBanner } from '../_shared/generateStoreImage.ts';
import {
  creativeBannerPrompt, creativeLogoPrompt, creativeStoryPrompt, creativeSymbolPrompt, logoAspect, sanitizeBrandColors, sanitizeCreative, type BrandColors,
} from '../_shared/creativeDirection.ts';
import { buildPrompt, callGemini, type AISetupResponse } from '../_shared/quickSetupPrompt.ts';
import { cleanAnnouncement, cleanTicker } from '../_shared/storeTexts.ts';
import { fitHeroCopy } from '../_shared/heroCopy.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Los productos que el vendedor pegó en el Estudio (paso Productos). Con ellos
// la IA no inventa productos: solo les escribe descripción y les pone categoría.
// price null = no trae precio: se guarda oculto hasta que se lo ponga.
interface OwnProduct { title: string; price: number | null; description: string }
const MAX_OWN_PRODUCTS = 20; // lo que cabe en el plan Gratis

function sanitizeOwnProducts(raw: unknown): OwnProduct[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, MAX_OWN_PRODUCTS)
    .map((p: any) => {
      const price = Number(p?.price);
      return {
        title: String(p?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120),
        price: p?.price != null && Number.isFinite(price) && price > 0 && price < 10_000_000 ? Math.round(price * 100) / 100 : null,
        description: String(p?.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 500),
      };
    })
    .filter((p) => p.title.length > 0);
}

const normTitle = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Lo que se guarda: nombre y precio del vendedor, siempre; descripción y
// categoría de la IA, buscando cada producto por su nombre (o por su lugar si
// la IA devolvió la misma cantidad).
function mergeOwnProducts(own: OwnProduct[], ai: AISetupResponse['products']) {
  const aiList = Array.isArray(ai) ? ai : [];
  const byTitle = new Map(aiList.map((p) => [normTitle(String(p?.title ?? '')), p]));
  return own.map((p, i) => {
    const match = byTitle.get(normTitle(p.title)) ?? (aiList.length === own.length ? aiList[i] : undefined);
    return {
      title: p.title,
      price_mxn: p.price ?? 0,
      description: p.description || String(match?.description ?? '').trim(),
      category: typeof match?.category === 'string' ? match.category : undefined,
      hidden: p.price == null,
    };
  });
}

// Lo que el Estudio cuenta de la sesión de diseño. Solo identificadores y conteos.
function sanitizeStudioMeta(raw: any): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = (v: unknown) => (typeof v === 'string' ? v.replace(/[^a-z0-9_-]/gi, '').slice(0, 40) : null);
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(999, Math.floor(Number(v)))) : 0);
  const counts = (o: any) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 12).map(([k, v]) => [id(k), n(v)]));
  return {
    business_kind: id(raw.business_kind),
    style: id(raw.style),
    suggested: Array.isArray(raw.suggested) ? raw.suggested.slice(0, 3).map(id) : [],
    chosen_index: n(raw.chosen_index),
    final_template: id(raw.final_template),
    final_palette: id(raw.final_palette),
    final_font: id(raw.final_font),
    tweaks: counts(raw.tweaks),
    manual: counts(raw.manual),
    engine: raw.engine === 'ia' ? 'ia' : 'local',
    directions: Array.isArray(raw.directions) ? raw.directions.slice(0, 12).map(id) : [],
    final_direction: id(raw.final_direction),
    regenerations: n(raw.regenerations),
    // Cómo se hizo el logo: vector (letra real, sin IA), simbolo (IA solo el símbolo +
    // nombre del Estudio), subido o ia (imagen completa de la IA).
    logo_source: ['vector', 'simbolo', 'subido', 'ia'].includes(raw.logo_source) ? raw.logo_source : null,
    logo_mark: id(raw.logo_mark),
    logo_family: id(raw.logo_family),
  };
}

function slugify(s: string): string {
  return s.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { tenantId, description, uploadedLogoUrl, storyPhotos, products: rawOwnProducts, brandColors: rawBrandColors, stylePreference: rawStyle, studioMeta: rawStudioMeta, creative: rawCreative, logoSymbolOnly: rawSymbolOnly, studioLogo: rawStudioLogo, hero: rawHero } = await req.json();
    // Del Estudio: ya trae su logo hecho con letra real (y guardado): aquí no se genera ni se toca.
    const studioLogo = rawStudioLogo === true && !uploadedLogoUrl;
    // Del Estudio: la IA dibuja solo el símbolo y el Estudio le pone el nombre con una letra real.
    const logoSymbolOnly = rawSymbolOnly === true && !uploadedLogoUrl && !studioLogo;
    // Del Estudio: los colores que el vendedor eligió (el logo y las fotos se hacen con
    // esos, no con los que proponga la IA) y su preferencia de ambiente.
    const brandColors = sanitizeBrandColors(rawBrandColors);
    const stylePreference = typeof rawStyle === 'string' ? rawStyle.replace(/[^\p{L} ]/gu, '').slice(0, 30) : undefined;
    const studioMeta = sanitizeStudioMeta(rawStudioMeta);
    const ownProducts = sanitizeOwnProducts(rawOwnProducts);
    // Fotos extra de la plantilla (p. ej. las 3 de «Nuestra Historia» en Nature).
    // Van en los espacios de banner 1..n y quedan marcadas como de ejemplo
    // (demoUrl): la tienda les pone «Foto de ejemplo» encima hasta que el dueño
    // las cambie o le diga a Toogi que se queden.
    const storyCount = Math.max(0, Math.min(3, Math.floor(Number(storyPhotos) || 0)));

    if (!tenantId || !description) {
      throw new Error('tenantId y description son requeridos');
    }
    if (description.trim().length < 10) {
      throw new Error('La descripción es muy corta. Cuéntanos más sobre tu negocio.');
    }

    // Errores acumulados de generación de imágenes (para debugging desde el frontend)
    const imageGenErrors: string[] = [];

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const googleApiKey = Deno.env.get('GOOGLE_AI_API_KEY')!;
    if (!googleApiKey) throw new Error('GOOGLE_AI_API_KEY no configurada');

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Auth: requiere JWT del dueño con rol en este tenant
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const anonClient = createClient(
      supabaseUrl,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { auth: { persistSession: false }, global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user } } = await anonClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Invalid token' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Verificar rol en el tenant
    const { data: role } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (!role) {
      const { data: superAdmin } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', 'super_admin')
        .maybeSingle();
      if (!superAdmin) {
        return new Response(JSON.stringify({ error: 'No tienes permiso sobre este tenant' }), {
          status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
    }

    // Rate limit: 1 quick-setup por tenant por día
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count: recentRuns } = await supabase
      .from('whatsapp_logs')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('event_type', 'ai_quick_setup')
      .gte('created_at', since);

    if ((recentRuns || 0) >= 3) {
      return new Response(JSON.stringify({
        error: 'Has alcanzado el límite de 3 generaciones por día. Intenta mañana o edita los datos manualmente.'
      }), { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    console.log('[AI Setup] Generating for tenant:', tenantId);

    // 1. Llamar a Gemini (con logo opcional para extracción de paleta)
    const aiResult = await callGemini(googleApiKey, buildPrompt(description, !!uploadedLogoUrl, ownProducts, { stylePreference, brandColors }), uploadedLogoUrl);
    // Si el vendedor eligió una dirección creativa en el Estudio, el logo y las fotos
    // salen de esa (la que vio); si no, de la que decidió la IA en esta llamada.
    const creativeFromStudio = !!(rawCreative && typeof rawCreative === 'object' && rawCreative.logo);
    const creative = sanitizeCreative(creativeFromStudio ? rawCreative : aiResult);
    const colors: BrandColors = brandColors ?? {
      primary: aiResult.primary_color, secondary: aiResult.secondary_color, background: aiResult.background_color,
    };
    // Texto de la portada: el que el vendedor vio en el Estudio o el de la IA,
    // siempre corto y preciso (heroCopy.ts). La foto del banner ilustra este texto.
    const studioHero = rawHero && typeof rawHero === 'object' && typeof rawHero.title === 'string' ? rawHero : null;
    const hero = fitHeroCopy({
      title: studioHero ? studioHero.title : aiResult.hero_title,
      message: studioHero ? studioHero.message : aiResult.hero_message,
      categories: aiResult.categories,
      storeName: aiResult.store_name,
    });
    console.log('[AI Setup] Dirección creativa:', JSON.stringify({ logo: creative.logo, personality: creative.brand.personality }));
    console.log('[AI Setup] Gemini result:', JSON.stringify(aiResult).substring(0, 300));

    // 2. Actualizar tenant_settings (template + colores)
    const { error: settingsErr } = await supabase
      .from('tenant_settings')
      .update({
        template_id: aiResult.template_id,
        primary_color: aiResult.primary_color,
        secondary_color: aiResult.secondary_color,
        store_background_color: aiResult.background_color,
      })
      .eq('tenant_id', tenantId);

    if (settingsErr) console.error('[AI Setup] Settings error:', settingsErr);

    // 3. Actualizar nombre del tenant
    await supabase.from('tenants').update({ name: aiResult.store_name }).eq('id', tenantId);

    // 4. Guardar hero (title + message) en visual_editor_data
    const { data: existingHero } = await supabase
      .from('visual_editor_data')
      .select('id, data')
      .eq('tenant_id', tenantId)
      .eq('element_type', 'hero')
      .eq('element_id', 'main_hero')
      .maybeSingle();

    const heroData = {
      ...(existingHero?.data || {}),
      title: hero.title,
      message: hero.message,
    };

    if (existingHero) {
      await supabase.from('visual_editor_data').update({ data: heroData }).eq('id', existingHero.id);
    } else {
      await supabase.from('visual_editor_data').insert({
        tenant_id: tenantId,
        element_type: 'hero',
        element_id: 'main_hero',
        data: heroData,
      });
    }

    // 4b. Generar logo y banner principal con IA (en paralelo para ahorrar tiempo)
    const businessHint = description.length > 120 ? description.substring(0, 120) + '...' : description;
    const logoPromptText = logoSymbolOnly
      ? creativeSymbolPrompt(aiResult.store_name, creative, colors)
      : creativeLogoPrompt(aiResult.store_name, creative, colors);
    const bannerPromptText = creativeBannerPrompt(aiResult.store_name, businessHint, creative, colors, hero);

    // Si el usuario subió su propio logo, usamos ese y solo generamos el banner.
    // Si no, generamos logo Y banner en paralelo.
    const [generatedLogoUrl, bannerUrl] = await Promise.all([
      uploadedLogoUrl || studioLogo
        ? Promise.resolve(null)
        : generateWithRetry(supabase, googleApiKey, logoPromptText, 'logos', tenantId, 'logo', imageGenErrors, { aspectRatio: logoSymbolOnly ? '1:1' : logoAspect(creative) }),
      generateWithRetry(supabase, googleApiKey, bannerPromptText, 'banners', tenantId, 'banner', imageGenErrors),
    ]);

    const logoUrl = uploadedLogoUrl || generatedLogoUrl;

    // Guardar logo_url (sea el subido o el generado) y el banner principal
    // Con símbolo solo, el logo NO se guarda aquí: el Estudio le pone el nombre y lo guarda.
    // Si eso fallara, la tienda muestra su nombre en texto (no un símbolo suelto sin nombre).
    await saveLogoAndBanner(supabase, tenantId, logoSymbolOnly ? null : logoUrl, bannerUrl);

    // 5. Insertar categorías (excluyendo duplicados con la 'General' del bootstrap)
    const categoriesToInsert = aiResult.categories
      .filter(name => name && name.toLowerCase() !== 'general')
      .map(name => ({
        tenant_id: tenantId,
        name,
        slug: slugify(name),
      }));

    let categoryIdMap: Record<string, string> = {};
    if (categoriesToInsert.length > 0) {
      // Dedupe por slug (la IA puede repetir) y upsert para que un slug ya
      // existente no tumbe TODO el lote (dejaba productos sin categoría).
      const bySlug = new Map(categoriesToInsert.map(c => [c.slug, c]));
      const { data: insertedCats, error: catErr } = await supabase
        .from('categories')
        .upsert([...bySlug.values()], { onConflict: 'tenant_id,slug' })
        .select('id, name');
      if (catErr) console.error('[AI Setup] Categories error:', catErr);
      if (insertedCats) {
        for (const c of insertedCats) {
          categoryIdMap[c.name] = c.id;
        }
      }
    }

    // 5. Insertar productos (sin imágenes): los del vendedor si pegó su lista; si no, los de ejemplo de la IA.
    const firstCategoryId = Object.values(categoryIdMap)[0] || null;
    const finalProducts = ownProducts.length
      ? mergeOwnProducts(ownProducts, aiResult.products)
      : (Array.isArray(aiResult.products) ? aiResult.products : []).map(p => ({ ...p, hidden: false }));
    const productsToInsert = finalProducts.map(p => ({
      tenant_id: tenantId,
      title: p.title,
      description: p.description,
      price_mxn: p.price_mxn,
      stock: 10,
      // Sin precio no se publica: queda oculto hasta que el dueño se lo ponga.
      status: p.hidden ? 'inactive' : 'active',
      // Los de la IA son de muestra hasta que el vendedor los haga suyos
      // (lo detecta un trigger en la base); los de su lista ya son reales.
      is_example: ownProducts.length === 0,
    }));

    // Fotos de la plantilla (ambiente del negocio), en paralelo con las de producto.
    const STORY_SHOTS = [
      'el proceso detrás del producto: manos trabajando, preparando o empacando, en un taller o espacio de trabajo cálido',
      'una persona usando o disfrutando el producto en un momento cotidiano y natural, encuadre vertical',
      'un detalle muy cercano del producto o de su materia prima, con textura y luz natural',
    ];
    let storyPhotosGenerated = 0;
    const storyPhotosPromise = Promise.all(
      STORY_SHOTS.slice(0, storyCount).map(async (shot, i) => {
        const prompt = creativeStoryPrompt(aiResult.store_name, businessHint, shot, creative, colors);
        const url = await generateAndUploadImage(supabase, googleApiKey, prompt, 'banners', tenantId, `story_${i + 1}`, imageGenErrors);
        if (!url) return;
        const { error } = await supabase.from('visual_editor_data').upsert({
          tenant_id: tenantId,
          element_type: 'banner',
          element_id: `banner_slot_${i + 1}`,
          data: { imageUrl: url, sort: i + 1, position: 'center center', demoUrl: url },
        }, { onConflict: 'tenant_id,element_type,element_id' });
        if (error) console.error('[AI Setup] Story photo save error:', error);
        else storyPhotosGenerated += 1;
      }),
    );

    let productImagesGenerated = 0;
    if (productsToInsert.length > 0) {
      const { data: insertedProds, error: prodErr } = await supabase
        .from('products')
        .insert(productsToInsert)
        .select('id, title');
      if (prodErr) console.error('[AI Setup] Products error:', prodErr);

      // Vincular cada producto a su categoría (la que eligió la IA; si no, la primera).
      // insert().select() devuelve las filas en el orden en que se mandaron.
      if (insertedProds && firstCategoryId) {
        const productCategoryLinks = insertedProds.map((p, i) => ({
          product_id: p.id,
          category_id: categoryIdMap[finalProducts[i]?.category ?? ''] || firstCategoryId,
        }));
        const { error: linkErr } = await supabase.from('product_categories').insert(productCategoryLinks);
        if (linkErr) console.error('[AI Setup] Product-category link error:', linkErr);
      }

      // Foto demo para cada producto (son 3-5), en paralelo con las fotos de la
      // plantilla. Antes solo los primeros 3 tenían foto y el resto se veía vacío.
      // Costo: ~$0.02 USD por imagen.
      if (insertedProds && insertedProds.length > 0) {
        const productsToImage = insertedProds.slice(0, 5);
        console.log(`[AI Setup] Generando fotos demo para ${productsToImage.length} productos...`);

        const productImagePromises = productsToImage.map((prod, idx) => {
          const productInfo = finalProducts[idx];
          const productPrompt = `Foto profesional de producto para e-commerce.
Producto: "${prod.title}"
Descripción: ${productInfo?.description || ''}
Estilo: fotografía de catálogo premium, fondo BLANCO o neutro limpio, iluminación de estudio, alta resolución, sin texto, sin marcas comerciales, encuadre cuadrado, producto centrado y bien visible.`;
          return generateAndUploadImage(supabase, googleApiKey, productPrompt, 'banners', tenantId, `product_${idx}`, imageGenErrors);
        });

        const [productImageUrls] = await Promise.all([Promise.all(productImagePromises), storyPhotosPromise]);

        // Insertar las imágenes en product_images
        const productImageRecords = productImageUrls
          .map((url, idx) => url ? { product_id: productsToImage[idx].id, url, sort: 0 } : null)
          .filter(Boolean) as Array<{ product_id: string; url: string; sort: number }>;

        if (productImageRecords.length > 0) {
          const { error: imgErr } = await supabase.from('product_images').insert(productImageRecords);
          if (imgErr) {
            console.error('[AI Setup] Product images insert error:', imgErr);
          } else {
            productImagesGenerated = productImageRecords.length;
            console.log(`[AI Setup] ✅ ${productImagesGenerated} fotos de productos generadas y vinculadas`);
          }
        }
      }
    }

    // Si no hubo productos, las fotos de la plantilla igual se esperan aquí.
    await storyPhotosPromise;

    // 6. Barra de aviso y cinta: hablan del producto, sin precios ni promesas
    // (cleanAnnouncement/cleanTicker quitan lo que se cuele). Se mezclan con lo
    // que ya hubiera para no perder colores ni tamaños.
    // OJO: la tienda solo lee 'top_bar' y 'ticker_bar' (useToogoStore).
    const announcementText = cleanAnnouncement(aiResult.announcement);
    const tickerText = cleanTicker(aiResult.ticker);
    if (aiResult.announcement && !announcementText) console.warn('[AI Setup] Anuncio descartado:', aiResult.announcement);
    if (aiResult.ticker && !tickerText) console.warn('[AI Setup] Cinta descartada:', aiResult.ticker);
    for (const [type, id, text] of [['announcement', 'top_bar', announcementText], ['ticker', 'ticker_bar', tickerText]] as const) {
      if (!text) continue;
      const { data: prev } = await supabase.from('visual_editor_data').select('data')
        .eq('tenant_id', tenantId).eq('element_type', type).eq('element_id', id).maybeSingle();
      const { error: txtErr } = await supabase.from('visual_editor_data').upsert({
        tenant_id: tenantId,
        element_type: type,
        element_id: id,
        data: { ...((prev?.data as Record<string, unknown>) ?? {}), text, enabled: true },
      }, { onConflict: 'tenant_id,element_type,element_id' });
      if (txtErr) console.error(`[AI Setup] ${type} error:`, txtErr);
    }

    // 7. Marcar todos los pasos de onboarding como completos
    await supabase
      .from('user_onboarding_progress')
      .update({
        step_1_logo: true,
        step_2_products: true,
        step_3_branding: true,
        step_4_payments: true,
        step_5_publish: true,
      })
      .eq('tenant_id', tenantId);

    // 8. Log para rate limiting y analytics (incluye errores de imagen para debugging)
    await supabase.from('whatsapp_logs').insert({
      tenant_id: tenantId,
      event_type: 'ai_quick_setup',
      payload: {
        description: description.substring(0, 500),
        template_id: aiResult.template_id,
        categories_count: categoriesToInsert.length,
        products_count: productsToInsert.length,
        products_source: ownProducts.length ? 'vendedor' : 'ia',
        logo_generated: !!generatedLogoUrl,
        logo_uploaded: !!uploadedLogoUrl,
        logo_symbol_only: logoSymbolOnly,
        logo_from_studio: studioLogo,
        banner_generated: !!bannerUrl,
        product_images_generated: productImagesGenerated,
        story_photos_generated: storyPhotosGenerated,
        image_gen_errors: imageGenErrors.slice(0, 10), // capturar primeros 10 errores
        // Analítica de diseño (sin datos personales): qué decidió la IA y qué hizo
        // el vendedor en el Estudio. Sirve para aprender qué estilos funcionan por giro.
        creative: { logo_mark: creative.logo.mark, logo_layout: creative.logo.layout, personality: creative.brand.personality, tone: creative.brand.tone },
        brand_colors_from_studio: !!brandColors,
        creative_from_studio: creativeFromStudio,
        studio: studioMeta,
      },
    });

    console.log('[AI Setup] ✅ Setup complete for tenant', tenantId, '— logo:', !!logoUrl, '| banner:', !!bannerUrl, '| product images:', productImagesGenerated);

    return new Response(
      JSON.stringify({
        success: true,
        result: aiResult,
        hero,
        logo_url: logoUrl,
        banner_url: bannerUrl,
        product_images_count: productImagesGenerated,
        story_photos_count: storyPhotosGenerated,
        logo_was_uploaded: !!uploadedLogoUrl,
        logo_symbol_only: logoSymbolOnly,
        image_gen_errors: imageGenErrors.length > 0 ? imageGenErrors : undefined,
        message: '¡Tu tienda está lista! Toogi generó tu plantilla, colores, logo, banner, categorías y productos con fotos.',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: any) {
    console.error('[AI Setup] Error:', error);
    console.error('[AI Setup] Error stack:', error.stack);
    return new Response(
      JSON.stringify({
        error: error.message || 'Error generando setup con IA',
        stack: error.stack?.substring(0, 500),
        name: error.name,
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
