import { supabase } from '@/integrations/supabase/client';
import { applyThemeProposal, mergeVisual } from '@/lib/applyThemeProposal';
import { TEMPLATES } from '@/lib/templatesCatalog';
import { cleanLogoBlob } from '@/utils/cleanLogo';
import { luminance, styleById } from './designEngine';
import { dataUrlToBlob, logoSizes, logoSpecFor, makeLogo, type LogoSpec, type MadeLogo } from './logoMaker';
import type { StudioDesignMeta } from './designMeta';
import { saveDashboardDesign } from './dashboardDesign';
import { ONE_STORE_MSG } from './studioAccount';
import type { DashboardDesign, DesignProposal, StudioBrief, StudioProduct } from './types';

// Crea la tienda con lo que se decidió en el Estudio. Reusa las piezas que ya
// existen en producción, en este orden:
//   1. bootstrap-complete-tenant  → tienda, rol de dueño, ajustes base
//   2. applyThemeProposal          → plantilla, colores, letra, barra de anuncio
//   3. ai-quick-setup              → logo (si no subió), banner, categorías y productos con foto
//                                     (los suyos si pegó su lista en el paso Productos; si no, de ejemplo)
//   4. applyThemeProposal otra vez → ai-quick-setup elige su propia plantilla y
//                                     colores; se vuelve a poner el diseño que el
//                                     vendedor eligió y vio en la vista previa.
//   5. diseño del panel            → visual_editor_data (dashboard/prefs)

export type CreateStepId = 'tienda' | 'diseno' | 'ia' | 'panel';
export type StepStatus = 'pendiente' | 'trabajando' | 'listo' | 'aviso';

export interface CreateProgress {
  step: CreateStepId;
  status: StepStatus;
  note?: string;
}

export const RESERVED_SUBDOMAINS = new Set([
  'www', 'app', 'api', 'admin', 'dashboard', 'mail', 'blog', 'soporte', 'ayuda', 'crear',
  'tienda', 'toogo', 'demo', 'static', 'cdn', 'auth', 'login', 'store', 'shop',
]);

async function fnError(e: any): Promise<string> {
  try {
    const body = await e?.context?.json?.();
    if (body?.error) return String(body.error);
  } catch { /* sin body JSON */ }
  return e?.message || 'error desconocido';
}

async function uploadLogo(tenantId: string, dataUrl: string): Promise<string | null> {
  try {
    const blob = await cleanLogoBlob(await (await fetch(dataUrl)).blob());
    const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') || 'png';
    const path = `${tenantId}/logo_${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('logos').upload(path, blob, { contentType: blob.type, upsert: false });
    if (error) throw error;
    return supabase.storage.from('logos').getPublicUrl(path).data.publicUrl;
  } catch (e) {
    console.error('[Estudio] logo upload:', e);
    return null;
  }
}

// Logo hecho en el Estudio con letra real (logoMaker): PNG transparente, sin limpiar
// (cleanLogoBlob es para logos subidos con fondo). Con el tamaño en la barra calculado
// por lo ancho que es, para que en el celular no se encime con los íconos.
async function saveStudioLogo(tenantId: string, logo: MadeLogo): Promise<boolean> {
  try {
    const path = `${tenantId}/logo_studio_${Date.now()}.png`;
    const { error } = await supabase.storage.from('logos').upload(path, dataUrlToBlob(logo.dataUrl), { contentType: 'image/png', upsert: false });
    if (error) throw error;
    const url = supabase.storage.from('logos').getPublicUrl(path).data.publicUrl;
    const size = logoSizes(logo.width, logo.height);
    const { error: upErr } = await supabase.from('tenant_settings')
      .update({ logo_url: url, logo_size: size.desktop, logo_size_tablet: size.tablet, logo_size_mobile: size.mobile })
      .eq('tenant_id', tenantId);
    if (upErr) throw upErr;
    return true;
  } catch (e) {
    console.error('[Estudio] logo del Estudio:', e);
    return false;
  }
}

async function makeAndSaveLogo(tenantId: string, spec: LogoSpec, symbolUrl?: string | null): Promise<boolean> {
  let logo: MadeLogo;
  try {
    logo = await makeLogo(spec, symbolUrl);
  } catch (e) {
    console.error('[Estudio] no pude hacer el logo:', e);
    return false;
  }
  // Un reintento: una falla de red al subir dejaba la tienda sin su logo.
  if (await saveStudioLogo(tenantId, logo)) return true;
  await new Promise((r) => setTimeout(r, 1200));
  return saveStudioLogo(tenantId, logo);
}

// Solo el negocio y el nombre. Antes se le agregaba el estilo con su descripción
// («natural: artesanal, orgánico, hecho a mano») y eso volvía orgánico todo lo que
// generaba la IA (logos con hojas, «hecho con amor»). El estilo y los colores van
// aparte (stylePreference, brandColors) y la IA los trata como pista.
function describeForAI(brief: StudioBrief): string {
  return `${brief.idea.trim()}. El nombre de la tienda es "${brief.storeName}" (úsalo tal cual).`;
}

// Plantillas que muestran un aviso de «sube tu foto» si les faltan imágenes:
// la IA les hace fotos de ejemplo (con el aviso encima) y Toogi pregunta en el
// panel si se quedan. Nature: las 3 de «Nuestra Historia» (espacios 1 a 3).
const STORY_PHOTOS: Record<string, number> = { nature: 3 };

export interface CreateResult {
  tenantId: string;
  host: string;
  aiOk: boolean;
  /** La tienda quedó con los productos de su lista (no con los de ejemplo). */
  ownProducts: boolean;
}

// Si la IA no pudo armar el contenido, sus productos se suben igual (sin foto
// ni descripción) para que su lista no se pierda. Solo si la tienda aún no
// tiene productos: ai-quick-setup pudo haberlos guardado antes de fallar.
async function insertOwnProducts(tenantId: string, products: StudioProduct[]): Promise<boolean> {
  const { count } = await supabase.from('products').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId);
  if ((count ?? 0) > 0) return true;
  const { error } = await supabase.from('products').insert(
    products.map((p) => ({
      tenant_id: tenantId,
      title: p.title,
      description: p.description || null,
      price_mxn: p.price ?? 0,
      stock: 10,
      // Sin precio no se publica: queda oculto hasta que se lo ponga en su panel.
      status: p.price != null ? 'active' : 'inactive',
    })),
  );
  if (error) console.error('[Estudio] productos propios:', error);
  return !error;
}

export async function createStoreFromStudio(
  brief: StudioBrief,
  proposal: DesignProposal,
  dashboard: DashboardDesign,
  onProgress: (p: CreateProgress) => void,
  designMeta?: StudioDesignMeta,
): Promise<CreateResult> {
  const host = `${brief.subdomain}.toogo.store`;
  const own = brief.productsChoice === 'lista' && brief.products?.length ? brief.products : null;
  let ownProducts = false;

  // 1. Tienda
  onProgress({ step: 'tienda', status: 'trabajando' });
  const { data: boot, error: bootErr } = await supabase.functions.invoke('bootstrap-complete-tenant', {
    body: { tenantName: brief.storeName, primaryHost: host, flowType: 'subdomain' },
  });
  if (bootErr || !boot?.success) {
    const msg = bootErr ? await fnError(bootErr) : boot?.error;
    if (String(msg).includes('Domain already exists') || String(msg).includes('DOMAIN_EXISTS')) {
      throw new Error(`La dirección ${host} ya está ocupada. Elige otro nombre.`);
    }
    if (String(msg).includes('admin role')) {
      // La cuenta ya es dueña de otra tienda (AccountWidget lo avisa antes).
      throw new Error(`Esta cuenta ya tiene una tienda. ${ONE_STORE_MSG}`);
    }
    throw new Error(msg || 'No pude crear la tienda.');
  }
  const tenantId: string = boot.tenant.id;
  onProgress({ step: 'tienda', status: 'listo' });

  // 2. Diseño (primero, para que la tienda ya se vea bien aunque la IA tarde o falle)
  onProgress({ step: 'diseno', status: 'trabajando' });
  const logoUrl = brief.logoDataUrl ? await uploadLogo(tenantId, brief.logoDataUrl) : null;
  if (logoUrl) await supabase.from('tenant_settings').update({ logo_url: logoUrl }).eq('tenant_id', tenantId);
  // Sin logo subido, el logo sale del Estudio con letra real: wordmark o monograma
  // completos aquí (sin IA); con símbolo, la IA dibuja solo el símbolo y se le pone
  // el nombre al terminar. Si algo falla, ai-quick-setup hace el logo como antes.
  const logoSpec = logoUrl ? null : logoSpecFor(proposal, brief.storeName, brief.logoChoice);
  const studioLogo = logoSpec && logoSpec.mark !== 'symbol' ? await makeAndSaveLogo(tenantId, logoSpec) : false;
  const symbolOnly = logoSpec?.mark === 'symbol';
  await applyThemeProposal(tenantId, proposal);
  await applyAnnouncementColors(tenantId, proposal);
  onProgress({ step: 'diseno', status: 'listo' });

  // 3. Contenido con IA (~45-60 s). Si falla, la tienda ya existe con su diseño.
  onProgress({ step: 'ia', status: 'trabajando' });
  let aiOk = false;
  let bannerMade = false;
  // Con dirección creativa, la portada lleva los textos que el vendedor vio en la
  // vista previa; ai-quick-setup los deja cortos y hace la foto del banner sobre ellos.
  const studioHero = proposal.source === 'ia' ? { title: proposal.heroTitle, message: proposal.heroMessage } : undefined;
  let savedHero: { title: string; message: string } | null = null;
  try {
    const { data, error } = await supabase.functions.invoke('ai-quick-setup', {
      body: {
        tenantId,
        description: describeForAI(brief),
        uploadedLogoUrl: logoUrl ?? undefined,
        storyPhotos: STORY_PHOTOS[proposal.templateId] ?? 0,
        products: own ?? undefined,
        brandColors: { primary: proposal.colors.primary, secondary: proposal.colors.secondary, background: proposal.colors.background },
        stylePreference: brief.style ? styleById(brief.style).label : undefined,
        studioMeta: designMeta && {
          ...designMeta,
          logo_source: logoUrl ? 'subido' : studioLogo ? 'vector' : symbolOnly ? 'simbolo' : 'ia',
          logo_mark: logoSpec?.mark,
          logo_family: logoSpec?.family,
        },
        studioLogo,
        logoSymbolOnly: symbolOnly,
        hero: studioHero,
        // Dirección creativa elegida: el logo y el banner salen de esa.
        creative: proposal.creative,
      },
    });
    if (error) throw new Error(await fnError(error));
    if (data?.error) throw new Error(data.error);
    aiOk = true;
    ownProducts = !!own;
    bannerMade = !!data?.banner_url;
    if (typeof data?.hero?.title === 'string') savedHero = data.hero;
    if (symbolOnly && logoSpec) {
      // El símbolo de la IA + el nombre con letra real. Sin símbolo, solo el nombre.
      await makeAndSaveLogo(tenantId, logoSpec, data?.logo_symbol_only ? data?.logo_url : null);
    }
    onProgress({ step: 'ia', status: 'listo' });
  } catch (e: any) {
    console.error('[Estudio] ai-quick-setup:', e);
    // Sin IA la tienda igual se queda con su nombre como logo, bien escrito.
    if (symbolOnly && logoSpec) await makeAndSaveLogo(tenantId, logoSpec);
    if (own) {
      ownProducts = await insertOwnProducts(tenantId, own);
      onProgress({
        step: 'ia',
        status: 'aviso',
        note: ownProducts
          ? 'Subí tus productos, pero sin fotos ni banner. En tu panel le pides a Toogi lo que falte.'
          : 'Toogi no pudo subir tus productos. Pídeselos en tu panel.',
      });
    } else {
      onProgress({ step: 'ia', status: 'aviso', note: 'Toogi no pudo crear los productos de ejemplo. Pídeselos en tu panel.' });
    }
  }

  // 4. Volver a poner el diseño elegido + 5. diseño del panel
  onProgress({ step: 'panel', status: 'trabajando' });
  if (aiOk) {
    // La vista previa pinta el título del hero con el color de la marca sobre un
    // banner claro de muestra; el banner real de la IA es una foto (casi siempre
    // oscura), donde ese color no se lee. Con banner de IA, el título va blanco,
    // pero solo en los diseños con el título encima de la foto (heroText del
    // catálogo); en los demás el blanco no se lee y se queda el de la vista previa.
    const whiteTitle = bannerMade && TEMPLATES.find((t) => t.id === proposal.templateId)?.heroText === 'sobre_foto';
    await applyThemeProposal(tenantId, whiteTitle ? { ...proposal, heroTitleColor: '#FFFFFF' } : proposal);
    await applyAnnouncementColors(tenantId, proposal);
    // ai-quick-setup renombra la tienda con lo que propuso la IA: se respeta el nombre elegido.
    await supabase.from('tenants').update({ name: brief.storeName }).eq('id', tenantId);
    // Con dirección creativa, la portada lleva los textos que el vendedor vio en la
    // vista previa (ya recortados por ai-quick-setup si venían largos).
    if (studioHero) {
      await mergeVisual(tenantId, 'hero', 'main_hero', savedHero ?? studioHero);
    }
    await removeDefaultBanner(tenantId);
  }
  // El botón de la portada con el texto del giro (calzado: «Ver modelos» y no el
  // «Explorar prendas» de bazar), igual que en la vista previa.
  if (proposal.ctaLabel) await mergeVisual(tenantId, 'hero', 'main_hero', { cta1Label: proposal.ctaLabel });
  await saveDashboardDesign(tenantId, dashboard);
  onProgress({ step: 'panel', status: 'listo' });

  return { tenantId, host, aiOk, ownProducts };
}

/**
 * URL para entrar al panel de la tienda nueva con la sesión ya iniciada.
 * ?studio=propios: subió su lista de productos (la bienvenida de Toogi lo dice).
 */
export async function dashboardHandshakeUrl(host: string, ownProducts = false): Promise<string> {
  const redirect = `/dashboard?studio=${ownProducts ? 'propios' : '1'}`;
  const { data } = await supabase.auth.getSession();
  const s = data.session;
  if (!s?.access_token || !s.refresh_token) return `https://${host}${redirect}`;
  const params = new URLSearchParams({
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    redirect,
  });
  return `https://${host}/auth/handshake#${params.toString()}`;
}

// Barra de anuncio del color de la marca (como se vio en la vista previa). Las
// plantillas que no leen bgColor conservan su barra de siempre.
export const announcementColors = (primary: string) => ({
  bgColor: primary,
  textColor: luminance(primary) < 0.5 ? '#FFFFFF' : '#111111',
});

async function applyAnnouncementColors(tenantId: string, proposal: DesignProposal) {
  await mergeVisual(tenantId, 'announcement', 'top_bar', announcementColors(proposal.colors.primary));
}

// bootstrap-complete-tenant deja un banner de ejemplo (banner_1, sort 0) y
// ai-quick-setup agrega el suyo (banner_main, también sort 0). La tienda se
// queda con el que la consulta devuelva al último, así que a veces mostraba el
// de ejemplo encima del generado. Si la IA ya puso banner, el de ejemplo sobra.
async function removeDefaultBanner(tenantId: string) {
  const { data } = await supabase
    .from('visual_editor_data')
    .select('id, data')
    .eq('tenant_id', tenantId)
    .eq('element_type', 'banner')
    .in('element_id', ['banner_1', 'banner_main']);
  const rows = (data ?? []) as { id: string; data: { imageUrl?: string } | null }[];
  const hasAiBanner = rows.some((r) => r.data?.imageUrl && !r.data.imageUrl.includes('default-banner'));
  const placeholder = rows.find((r) => r.data?.imageUrl?.includes('default-banner'));
  if (hasAiBanner && placeholder) {
    await supabase.from('visual_editor_data').delete().eq('id', placeholder.id);
  }
}
