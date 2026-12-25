// Enlace del recordatorio de carrito (?carrito=<token>, del correo o del
// WhatsApp del vendedor): regresa los productos al carrito y abre el pago con
// los datos del comprador (y el cupón, si se lo mandamos). Funciona igual en
// todos los diseños porque abre su propio pago.
import { useEffect, useState } from 'react';
import { useCart } from '@/contexts/CartContext';
import { useToast } from '@/hooks/use-toast';
import { CheckoutModal } from './CheckoutModal';
import { isToken, restoreCheckout, setPrefill } from '@/lib/abandonedCarts';

// Una vez por enlace (React en desarrollo corre los efectos dos veces).
const handled = new Set<string>();

export const CartRecovery = ({ tenantId }: { tenantId?: string | null }) => {
  const { replaceItems } = useCart();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!tenantId) return;
    const url = new URL(window.location.href);
    const token = url.searchParams.get('carrito');
    if (!isToken(token) || handled.has(token)) return;
    handled.add(token);
    // Que recargar la página no lo vuelva a hacer.
    url.searchParams.delete('carrito');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);

    void restoreCheckout(tenantId, token).then((r) => {
      if (!r) {
        toast({ title: 'Este enlace ya no funciona', description: 'Puedes volver a armar tu carrito aquí en la tienda.' });
        return;
      }
      if (r.done) {
        toast({ title: 'Esta compra ya se hizo', description: 'Gracias por comprar con nosotros.' });
        return;
      }
      if (r.items.length === 0) {
        toast({ title: 'Se agotaron', description: 'Los productos de tu carrito ya no tienen piezas.' });
        return;
      }
      replaceItems(r.items);
      setPrefill({ ...r.customer, coupon: r.coupon });
      if (r.missing > 0) {
        toast({ title: 'Algunos productos se agotaron', description: 'Te dejamos en el carrito los que siguen disponibles.' });
      }
      setReady(true);
      setOpen(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  // Solo se monta si llegó con el enlace (el pago carga datos de la tienda).
  return ready ? <CheckoutModal open={open} onOpenChange={setOpen} /> : null;
};
