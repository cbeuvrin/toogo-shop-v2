import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

// Baja de los recordatorios por correo (enlace al pie de cada recordatorio).
// Con ?tipo=inventario, baja de los avisos de inventario bajo de una tienda.
// Con ?tipo=carrito, el comprador deja de recibir los recordatorios de su
// carrito de esa tienda. Con ?tipo=resena, deja de recibir los correos para
// calificar sus compras en esa tienda.
// Pide confirmar con un botón: algunos correos abren los enlaces solos para
// revisarlos y eso no debe dar de baja a nadie.

// La función nueva aún no está en los tipos generados de Supabase.
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
const rpc = supabase as unknown as RpcClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type State = 'idle' | 'sending' | 'done' | 'invalid' | 'error';

const BajaRecordatorios = () => {
  const [params] = useSearchParams();
  const token = (params.get('t') ?? '').trim();
  const stock = params.get('tipo') === 'inventario';
  const cart = params.get('tipo') === 'carrito';
  const review = params.get('tipo') === 'resena';
  // Correos al comprador (no a un vendedor de Toogo).
  const buyer = cart || review;
  const [state, setState] = useState<State>(UUID.test(token) ? 'idle' : 'invalid');
  const [store, setStore] = useState('');

  const confirm = async () => {
    setState('sending');
    if (buyer) {
      // Devuelve el nombre de la tienda (o null si el enlace no existe).
      const { data, error } = await rpc.rpc(cart ? 'checkout_unsubscribe' : 'review_unsubscribe', { p_token: token });
      if (error) setState('error');
      else if (typeof data === 'string' && data) {
        setStore(data);
        setState('done');
      } else setState('invalid');
      return;
    }
    const { data, error } = await rpc.rpc(stock ? 'low_stock_unsubscribe' : 'followup_unsubscribe', { p_token: token });
    if (error) setState('error');
    else setState(data === true ? 'done' : 'invalid');
  };

  const cartText = {
    idle: {
      title: 'Dejar de recibir recordatorios de tu carrito',
      body: 'Ya no te mandaremos correos para recordarte los productos que dejaste en el carrito de esta tienda. Los avisos de tus compras te siguen llegando.',
    },
    sending: { title: 'Dejar de recibir recordatorios de tu carrito', body: 'Un momento…' },
    done: {
      title: 'Listo',
      body: `${store || 'La tienda'} ya no te mandará recordatorios de tu carrito.`,
    },
  };

  const reviewText = {
    idle: {
      title: 'Dejar de recibir correos para calificar',
      body: 'Ya no te mandaremos correos de esta tienda para pedirte que califiques lo que compraste. Los avisos de tus compras te siguen llegando.',
    },
    sending: { title: 'Dejar de recibir correos para calificar', body: 'Un momento…' },
    done: {
      title: 'Listo',
      body: `${store || 'La tienda'} ya no te mandará correos para calificar tus compras.`,
    },
  };

  const stockText = {
    idle: {
      title: 'Dejar de recibir avisos de inventario',
      body: 'Ya no te mandaremos correos cuando se esté acabando un producto de tu tienda. Los vas a seguir viendo en tu panel, en Productos, y ahí mismo puedes volver a encender el correo.',
    },
    sending: { title: 'Dejar de recibir avisos de inventario', body: 'Un momento…' },
    done: {
      title: 'Listo',
      body: 'Ya no te mandaremos avisos de inventario por correo. Si cambias de opinión, enciéndelos en tu panel, en Productos → Ajustes.',
    },
  };
  const text = (cart && state in cartText ? cartText[state as keyof typeof cartText] : null)
    ?? (review && state in reviewText ? reviewText[state as keyof typeof reviewText] : null)
    ?? (stock && state in stockText ? stockText[state as keyof typeof stockText] : null) ?? {
    idle: {
      title: 'Dejar de recibir recordatorios',
      body: 'Ya no te mandaremos correos para recordarte los pasos pendientes de tu tienda. Tu tienda sigue igual y te seguirán llegando los avisos de tus pedidos y de tu cuenta.',
    },
    sending: {
      title: 'Dejar de recibir recordatorios',
      body: 'Un momento…',
    },
    done: {
      title: 'Listo',
      body: 'Ya no te mandaremos recordatorios. Tu tienda sigue igual. Si cambias de opinión, escríbenos a soporte@toogo.store.',
    },
    invalid: {
      title: 'Este enlace no funciona',
      body: 'Puede que esté incompleto. Copia el enlace completo del correo o escríbenos a soporte@toogo.store y te damos de baja.',
    },
    error: {
      title: 'No se pudo completar',
      body: 'Algo falló de nuestro lado. Inténtalo de nuevo en un momento o escríbenos a soporte@toogo.store.',
    },
  }[state];

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f8fafc] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-black/5">
        <img src="/assets/toogo-logo.png" alt="Toogo" className="mx-auto mb-8 h-10 w-auto" />
        <h1 className="mb-3 text-2xl font-semibold text-gray-900">{text.title}</h1>
        <p className="mb-8 text-base leading-relaxed text-gray-600" aria-live="polite">{text.body}</p>
        {(state === 'idle' || state === 'sending' || state === 'error') && (
          <Button
            onClick={confirm}
            disabled={state === 'sending'}
            className="w-full bg-[#2671DE] text-white hover:bg-[#1f5fbd]"
          >
            {state === 'error' ? 'Intentar de nuevo' : stock ? 'Sí, ya no quiero estos avisos' : review ? 'Sí, ya no quiero estos correos' : 'Sí, ya no quiero recordatorios'}
          </Button>
        )}
        {/* El comprador no conoce Toogo: sin enlace a la portada. */}
        {!buyer && (
          <Link to="/" className="mt-6 inline-block text-sm text-gray-500 underline-offset-4 hover:underline">
            Ir a Toogo
          </Link>
        )}
      </div>
    </main>
  );
};

export default BajaRecordatorios;
