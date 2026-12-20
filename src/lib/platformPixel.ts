import { FACEBOOK_PIXEL_ID, isNonProductionHost } from './constants';

// Pixel de Toogo dentro del panel, para medir el pago de planes.
//
// El panel vive en el subdominio de cada tienda, donde también puede estar
// cargado el pixel propio de la tienda. Por eso:
// - se carga solo al abrir el pago de un plan, no en cada página del panel;
// - los eventos van con trackSingle: fbq('track') los mandaría también al
//   pixel de la tienda;
// - sin autoConfig, para no mandar a Meta los clics de los botones del panel.
// La cookie del anuncio (_fbp/_fbc) vive en .toogo.store, así que Meta liga el
// pago con el clic aunque la persona haya llegado por www.toogo.store.

type FbqStub = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: FbqStub;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
};

let initialized = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function loadPanelPixel(): boolean {
  if (typeof window === 'undefined' || !FACEBOOK_PIXEL_ID) return false;
  // Guard: en localhost, previews de Vercel/Lovable y .local no se carga
  // nada; trackPlanCheckout y trackPlanPurchase quedan como no-op.
  if (isNonProductionHost(window.location.hostname)) return false;
  if (!window.fbq) {
    const n = function (...args: unknown[]) {
      if (n.callMethod) n.callMethod(...args);
      else n.queue.push(args);
    } as FbqStub;
    n.queue = [];
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    // En el panel no hace falta un PageView por cada cambio de ruta.
    n.disablePushState = true;
    window.fbq = n;
    if (!window._fbq) window._fbq = n;
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
  }
  if (!initialized) {
    window.fbq('set', 'autoConfig', false, FACEBOOK_PIXEL_ID);
    window.fbq('init', FACEBOOK_PIXEL_ID);
    initialized = true;
  }
  return true;
}

// Abrió el resumen de compra de un plan. También deja el script de Meta
// cargando para que el Purchase salga al instante cuando apruebe el pago.
export function trackPlanCheckout(value: number, plan: string): void {
  try {
    if (!loadPanelPixel()) return;
    window.fbq('trackSingle', FACEBOOK_PIXEL_ID, 'InitiateCheckout', {
      value,
      currency: 'MXN',
      content_name: plan,
      num_items: 1,
    });
  } catch {
    /* el pixel nunca debe estorbar el pago */
  }
}

// Mercado Pago aprobó el pago del plan. Espera (máx. ~3.7 s) a que el script
// de Meta esté listo y a que salga el evento, porque después la página cambia
// y lo que siga en la cola se perdería.
export async function trackPlanPurchase(orderId: string, value: number, plan: string): Promise<void> {
  try {
    if (!loadPanelPixel()) return;
    for (let t = 0; !window.fbq?.callMethod && t < 30; t++) await sleep(100);
    window.fbq(
      'trackSingle',
      FACEBOOK_PIXEL_ID,
      'Purchase',
      { value, currency: 'MXN', content_name: plan, content_type: 'product', num_items: 1, order_id: orderId },
      { eventID: `plan_purchase_${orderId}` },
    );
    await sleep(700);
  } catch {
    /* el pixel nunca debe estorbar el pago */
  }
}
