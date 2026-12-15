import { ArrowUp, BarChart3, Brush, CreditCard, Package, Share2, ShoppingCart, Truck, User } from 'lucide-react';
import { Bokeh, ToogiAvatar, ToogiBubble, UserBubble, inkFor, wallStyle } from './ChatUI';
import type { DashboardLayout } from './types';

// Maqueta del panel (no es el panel real): sirve para que el vendedor elija
// cómo quiere ver su dashboard antes de crear la tienda. Se pinta a 1200×760.

interface Props {
  layout: DashboardLayout;
  accent: string;
  storeName: string;
  emoji: string;
  products: { title: string; price: number }[];
}

const TABS = [
  { icon: User, label: 'Mi Perfil' },
  { icon: Brush, label: 'Editor Visual IA' },
  { icon: Share2, label: 'Compartir' },
  { icon: Package, label: 'Mis Productos', active: true },
  { icon: ShoppingCart, label: 'Órdenes' },
  { icon: CreditCard, label: 'Pagos' },
  { icon: Truck, label: 'Envíos' },
  { icon: BarChart3, label: 'Analytics' },
];

export const DashboardMock = ({ layout, accent, storeName, emoji, products }: Props) => {
  const docked = layout === 'toogi-lado';
  return (
    <div className="relative flex h-[760px] w-[1200px] overflow-hidden bg-white font-sans text-gray-900">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b px-6">
          <div className="flex items-center gap-3">
            <span className="text-lg font-semibold">Dashboard</span>
            <span className="rounded-full border px-3 py-1 text-sm text-gray-600">{storeName}</span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="rounded-full px-3 py-1 hover:bg-gray-100">Ver tienda</span>
            <span className="text-red-600">Cerrar sesión</span>
          </div>
        </header>

        <main className="flex-1 overflow-hidden px-6 py-5">
          <div className="mb-5 flex gap-1 rounded-[30px] bg-gray-100 p-2">
            {TABS.map((t) => (
              <div
                key={t.label}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-[25px] py-2.5 text-[12px]"
                style={t.active ? { backgroundColor: accent, color: '#fff' } : { color: '#374151' }}
              >
                <t.icon className="h-4 w-4 shrink-0" />
                {!docked && <span className="truncate">{t.label}</span>}
              </div>
            ))}
          </div>

          <div className="mb-5 grid grid-cols-3 gap-4">
            {[
              ['Ventas del mes', '$0'],
              ['Pedidos', '0'],
              ['Productos activos', String(products.length)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl border p-4">
                <p className="text-xs text-gray-500">{k}</p>
                <p className="mt-1 text-2xl font-semibold">{v}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <span className="font-semibold">Mis productos</span>
              <span className="rounded-full px-3 py-1.5 text-xs font-medium text-white" style={{ backgroundColor: accent }}>
                + Agregar producto
              </span>
            </div>
            {products.slice(0, 4).map((p) => (
              <div key={p.title} className="flex items-center gap-3 border-b px-4 py-3 last:border-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100 text-xl">{emoji}</span>
                <span className="flex-1 text-sm">{p.title}</span>
                <span className="text-sm text-gray-500">${p.price.toLocaleString('es-MX')}</span>
                <span className="rounded-full bg-green-50 px-2 py-0.5 text-[11px] text-green-700">Activo</span>
              </div>
            ))}
          </div>
        </main>
      </div>

      {docked ? (
        <aside className="relative flex w-[340px] shrink-0 flex-col border-l" style={wallStyle(accent)}>
          <Bokeh />
          <div className="relative flex items-center gap-2 px-4 py-3 text-white" style={{ backgroundColor: accent }}>
            <ToogiAvatar className="h-8 w-8" />
            <div>
              <p className="text-sm font-semibold leading-tight">Toogi</p>
              <p className="text-[11px] opacity-80">Tu asistente, siempre aquí</p>
            </div>
          </div>
          <div className="relative flex-1 space-y-3 overflow-hidden p-4">
            <ToogiBubble dense>¡Tu tienda está lista! ¿Subimos tu primer producto? Mándame una foto y yo escribo el resto.</ToogiBubble>
            <UserBubble dense>Sube esta foto: {products[0]?.title.toLowerCase()} a ${products[0]?.price}</UserBubble>
            <ToogiBubble dense>Listo. Lo publiqué en «{products[0]?.title}» con descripción y precio. ¿Le pongo oferta?</ToogiBubble>
            <div className="flex flex-wrap gap-1.5 pl-10 pt-1">
              {['Subir producto', 'Hablarte por WhatsApp', 'Mis ventas'].map((c) => (
                <span key={c} className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] text-gray-800 shadow-sm ring-1 ring-black/5">{c}</span>
              ))}
            </div>
          </div>
          <div className="relative p-3">
            <div className="flex items-center gap-2 rounded-full bg-white py-1.5 pl-4 pr-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.10)] ring-1 ring-black/5">
              <span className="flex-1 text-[13px] text-gray-400">Pídele algo a Toogi…</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-md ring-1 ring-black/5">
                <ArrowUp className="h-4 w-4" strokeWidth={2.5} style={{ color: inkFor(accent) }} />
              </span>
            </div>
          </div>
        </aside>
      ) : (
        <div className="pointer-events-none absolute bottom-6 right-6 flex items-end gap-2">
          <span className="mb-10 rounded-2xl rounded-br-sm bg-white px-3 py-2 text-xs shadow-lg">¿Te ayudo?</span>
          <img src="/assets/toogo-mascot.png" alt="" className="h-20 w-20" />
        </div>
      )}
    </div>
  );
};
