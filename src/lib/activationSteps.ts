import {
  type ActivationState,
  type ActivationStep,
  copyText,
  facebookShareUrl,
  openPanel,
  pauseActivation,
  recordActivation,
  whatsappShareUrl,
} from './activation';

// Lo que dice Toogi en el chat del panel para cada paso, con el mismo estilo
// que la bienvenida. Una sola recomendación a la vez; siempre puede decir
// «Ahora no» (menos en la primera venta, que solo se celebra).

export interface StepChoice {
  id: string;
  label: string;
}

export type StepIcon = 'camera' | 'star' | 'wallet' | 'chat' | 'truck' | 'share' | 'bag';

/**
 * Un paso como lo muestra Toogi: su texto y una tarjeta (como la bienvenida)
 * con ícono, título y explicación. Si hay una acción principal, la tarjeta es
 * el botón; si hay varias opciones iguales, van dentro de la tarjeta. Lo demás
 * («Crearlo a mano», «Ahora no»…) va en botones debajo.
 */
export interface StepView {
  step: ActivationStep;
  /** Lo que dice Toogi (también es lo que queda en el historial). */
  toogi: string;
  icon: StepIcon;
  title: string;
  hint: string;
  primary?: StepChoice;
  options: StepChoice[];
  more: StepChoice[];
  canSkip: boolean;
}

const host = (url: string | null) => (url ? url.replace(/^https?:\/\//, '') : null);

/** Cómo se ve un paso; por omisión, el que toca sugerir. */
export function stepView(s: ActivationState | null, which?: ActivationStep | null): StepView | null {
  const step = which === undefined ? s?.next : which;
  if (!s || !step) return null;
  const v = (x: Omit<StepView, 'step' | 'options' | 'more' | 'canSkip'> & Partial<Pick<StepView, 'options' | 'more' | 'canSkip'>>): StepView =>
    ({ step, options: [], more: [], canSkip: true, ...x });
  switch (step) {
    case 'product':
      return s.product?.variant === 'photo'
        ? v({
            toogi: 'Tus productos todavía tienen fotos de muestra hechas con IA. Cámbialas por las reales para que tus clientes vean lo que compran.',
            icon: 'camera', title: 'Sube la foto real de un producto',
            hint: 'Te digo de cuál creo que es y cambio la de muestra por la tuya.',
            primary: { id: 'photo', label: 'Subir una foto real' },
            more: [{ id: 'products', label: 'Ver mis productos' }],
          })
        : v({
            toogi: 'Empecemos con tu primer producto: mándame una foto y yo armo la ficha.',
            icon: 'camera', title: 'Sube la foto de tu primer producto',
            hint: 'Yo escribo el nombre y la descripción. Tú me dices el precio y lo publico.',
            primary: { id: 'photo', label: 'Subir la foto' },
            more: [{ id: 'products', label: 'Crearlo a mano' }],
          });
    case 'reviews':
      return v({
        toogi: '¿Quieres que tus clientes puedan dejar reseñas en tus productos? Tú apruebas cada una antes de que salga en tu tienda.',
        icon: 'star', title: 'Activa las reseñas',
        hint: 'Califican con estrellas y comentario desde cada producto, y a quien te compra le llega un correo para opinar.',
        options: [{ id: 'reviews:si', label: 'Sí, actívalas' }],
      });
    case 'sales': {
      const pref = s.prefs?.sales;
      if (pref === 'whatsapp') {
        return v({
          toogi: 'Para recibir pedidos por WhatsApp solo falta tu número.',
          icon: 'wallet', title: 'Pon tu número de WhatsApp',
          hint: 'Está en Pagos. Ahí te llegan los pedidos de tus clientes.',
          primary: { id: 'pagos', label: 'Ir a Pagos' },
        });
      }
      if (pref === 'mercadopago') {
        return v({
          toogi: 'Para cobrar con tarjeta solo falta conectar tu cuenta de Mercado Pago.',
          icon: 'wallet', title: 'Conecta Mercado Pago',
          hint: 'Está en Pagos: entras con tu cuenta y listo.',
          primary: { id: 'pagos', label: 'Ir a Pagos' },
        });
      }
      if (pref === 'ambos') {
        return v({
          toogi: 'Para cobrar por los dos lados, pon tu número de WhatsApp y conecta Mercado Pago.',
          icon: 'wallet', title: 'Conecta tus cobros',
          hint: 'Los dos están en Pagos.',
          primary: { id: 'pagos', label: 'Ir a Pagos' },
        });
      }
      return v({
        toogi: '¿Cómo te van a pagar tus clientes? Elige y te llevo a configurarlo; lo puedes cambiar cuando quieras.',
        icon: 'wallet', title: 'Elige cómo cobrar',
        hint: 'Por WhatsApp te llegan los pedidos al chat; con Mercado Pago cobras con tarjeta.',
        options: [
          { id: 'sales:whatsapp', label: 'Pedidos por WhatsApp' },
          { id: 'sales:mercadopago', label: 'Mercado Pago' },
          { id: 'sales:ambos', label: 'Los dos' },
        ],
      });
    }
    case 'whatsapp':
      return s.whatsapp?.pending
        ? v({
            toogi: 'Ya casi tienes tu WhatsApp conectado.',
            icon: 'chat', title: 'Pon el código que te llegó',
            hint: 'Ya registraste tu número; solo falta el código para terminar.',
            primary: { id: 'whatsapp-bot', label: 'Poner el código' },
          })
        : v({
            toogi: 'Si conectas tu WhatsApp, me pides lo mismo que aquí desde tu celular: subir productos, ver pedidos o cambiar precios.',
            icon: 'chat', title: 'Conecta tu WhatsApp',
            hint: 'Registras tu número, pones el código que te llega y me escribes desde ahí.',
            primary: { id: 'whatsapp-bot', label: 'Conectar mi WhatsApp' },
          });
    case 'delivery':
      return s.prefs?.delivery === 'domicilio'
        ? v({
            toogi: 'Para enviar a domicilio solo falta poner el costo del envío.',
            icon: 'truck', title: 'Activa tus envíos',
            hint: 'En Envíos pones el costo y se suma solo a cada pedido.',
            primary: { id: 'envios', label: 'Ir a Envíos' },
            more: [{ id: 'delivery:acordar', label: 'Mejor lo acuerdo con cada cliente' }],
          })
        : v({
            toogi: '¿Cómo vas a entregar tus pedidos?',
            icon: 'truck', title: 'Elige cómo entregas',
            hint: 'Así tus clientes saben qué esperar cuando compran.',
            options: [
              { id: 'delivery:domicilio', label: 'Envío a domicilio' },
              { id: 'delivery:acordar', label: 'Lo acuerdo con cada cliente' },
              { id: 'delivery:servicio', label: 'Vendo un servicio' },
            ],
          });
    case 'share':
      return s.store_url
        ? v({
            toogi: 'Tu tienda ya está lista para vender. Compártela con tus clientes para tu primera venta.',
            icon: 'share', title: host(s.store_url) ?? 'Comparte tu tienda',
            hint: 'Mándala por WhatsApp o publícala en tus redes.',
            options: [
              { id: 'share:whatsapp', label: 'Por WhatsApp' },
              { id: 'share:facebook', label: 'Facebook' },
              { id: 'share:copy', label: 'Copiar la liga' },
            ],
          })
        : v({
            toogi: 'Tu tienda ya está lista para vender. Compártela con tus clientes para tu primera venta.',
            icon: 'share', title: 'Comparte tu tienda',
            hint: 'En Compartir tienes la liga y cómo se ve en redes.',
            primary: { id: 'compartir', label: 'Ir a Compartir' },
          });
    case 'first_sale':
      return v({
        toogi: '¡Tienes tu primera venta! Alguien compró en tu tienda; atiéndelo pronto.',
        icon: 'bag', title: 'Ver el pedido',
        hint: 'Revisa qué compró y cómo contactarlo.',
        primary: { id: 'order', label: 'Ver el pedido' },
        more: [{ id: 'seen', label: 'Entendido' }],
        canSkip: false,
      });
  }
  return null;
}

/**
 * Hace lo que el vendedor eligió en un botón de Toogi (la foto la maneja el
 * chat). Se llama directo desde el clic: abrir otra ventana tiene que pasar
 * antes de cualquier espera.
 * Devuelve 'copied' cuando copió la liga (para avisar en pantalla).
 */
export function runChoice(
  tenantId: string,
  s: ActivationState,
  id: string,
  step: ActivationStep | null = s.next,
): Promise<'copied' | 'copy-failed'> | void {
  const url = s.store_url ?? '';
  switch (id) {
    case 'products': openPanel('productos'); return;
    case 'pagos': openPanel('pagos'); return;
    case 'envios': openPanel('envios'); return;
    case 'compartir': openPanel('compartir'); return;
    case 'whatsapp-bot': openPanel('whatsapp-bot'); return;
    case 'reviews:si':
      // La tarjeta de Reseñas (Mis Productos) se entera por toogo:data-updated.
      void recordActivation(tenantId, { action: 'reviews', value: 'si' })
        .then(() => window.dispatchEvent(new CustomEvent('toogo:data-updated')));
      return;
    case 'sales:whatsapp':
    case 'sales:mercadopago':
    case 'sales:ambos':
      void recordActivation(tenantId, { action: 'sales_pref', value: id.slice(6) as 'whatsapp' | 'mercadopago' | 'ambos' });
      openPanel('pagos');
      return;
    case 'delivery:domicilio':
      void recordActivation(tenantId, { action: 'delivery_pref', value: 'domicilio' });
      openPanel('envios');
      return;
    case 'delivery:acordar':
    case 'delivery:servicio':
      void recordActivation(tenantId, { action: 'delivery_pref', value: id.slice(9) as 'acordar' | 'servicio' });
      return;
    case 'share:whatsapp':
      window.open(whatsappShareUrl(s.store_name, url), '_blank', 'noopener');
      void recordActivation(tenantId, { action: 'shared', value: 'whatsapp' });
      return;
    case 'share:facebook':
      window.open(facebookShareUrl(url), '_blank', 'noopener,width=640,height=560');
      void recordActivation(tenantId, { action: 'shared', value: 'facebook' });
      return;
    case 'share:copy':
      return copyText(url).then((ok) => {
        if (ok) void recordActivation(tenantId, { action: 'shared', value: 'copy' });
        return ok ? 'copied' : 'copy-failed';
      });
    case 'order':
      void recordActivation(tenantId, { action: 'first_sale_seen' });
      openPanel('ordenes');
      return;
    case 'seen':
      void recordActivation(tenantId, { action: 'first_sale_seen' });
      return;
    case 'skip':
      if (step && step !== 'first_sale') void recordActivation(tenantId, { action: 'dismiss', value: step });
      pauseActivation(tenantId);
      return;
  }
}
