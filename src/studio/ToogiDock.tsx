import { useEffect, useRef, useState } from 'react';
import { ChevronRight, ImagePlus, Loader2, MessageCircle, MoreVertical, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { compressImage } from '@/utils/compressImage';
import { useTenantSettings } from '@/hooks/useTenantSettings';
import {
  designStateKey,
  discardDesignSnapshot,
  getPendingSnapshot,
  readDesignState,
  restoreDesignSnapshot,
  saveDesignSnapshot,
  setPendingSnapshot,
} from '@/lib/designSnapshots';
import { Bokeh, CHAT_FONT, Composer, ToogiAvatar, ToogiBubble, UserBubble, wallStyle } from './ChatUI';

// Toogi fijo en el panel: el mismo agente que contesta por WhatsApp
// (whatsapp-ai-agent, con sus herramientas de productos, pedidos, cupones,
// banners y diseño), pero como columna permanente a la derecha del dashboard.
// Antes de cada petición se guarda el estado visual; si Toogi cambió el
// diseño, aparece "Deshacer" (lo que antes hacía el Diseñador IA del editor).

interface DockMsg {
  role: 'user' | 'assistant';
  content: string;
  image?: string;
}

interface Props {
  tenantId: string;
  accent: string;
  collapsed: boolean;
  onCollapsedChange: (v: boolean) => void;
  onMakeFloating: () => void;
  // Abre una sección del panel (pestaña o sub-pestaña de Mi Perfil): la pide
  // Toogi con "PANEL: <id>" cuando guía al vendedor, y el chip de WhatsApp.
  onOpenPanel?: (section: string) => void;
}

export const DOCK_WIDTH = 380;
const MAX_HISTORY = 12;

const WELCOME_NEW =
  '¡Tu tienda ya está lista! Le puse el diseño que elegiste y productos de ejemplo para que veas cómo se ve. El diseño lo cambias cuando quieras: pídemelo aquí o entra a Editor Visual IA. Y con cualquier plan puedes crear tu propio diseño de plantilla.\n\nDesde aquí puedes pedirme lo que sea: mándame la foto de un producto y yo lo publico con descripción y precio, o pregúntame por tus pedidos.\n\nY si prefieres hablarme por WhatsApp, actívalo en Mi Perfil → WhatsApp Bot: registras tu número y me escribes desde ahí.';
const WELCOME =
  'Hola, soy Toogi. Mándame la foto de un producto y lo publico, pregúntame por tus pedidos o pídeme cambios en tu tienda. También puedes hablarme por WhatsApp: se activa en Mi Perfil → WhatsApp Bot.';
const WHATSAPP_OPENED =
  'Te abrí la configuración. Registra tu número de WhatsApp, verifícalo con el código que te llega y escríbeme al número de Toogi que aparece ahí.';

type Suggestion = { label: string; text?: string; photo?: boolean; whatsapp?: boolean };
const SUGGESTIONS: Suggestion[] = [
  { label: 'Subir un producto con foto', photo: true, text: 'Publica este producto. Escribe tú la descripción.' },
  { label: '¿Cómo van mis pedidos?', text: '¿Cómo van mis pedidos?' },
  { label: 'Hablarte por WhatsApp', whatsapp: true },
  { label: 'Cupón de bienvenida 10%', text: 'Crea un cupón BIENVENIDA de 10% de descuento' },
  { label: 'Quitar productos de ejemplo', text: 'Muéstrame mis productos para decidir cuáles borrar' },
  { label: 'Cambiar colores de la tienda', text: '¿Qué colores tiene mi tienda? Quiero cambiarlos' },
];

// Red de seguridad: el agente tiene prohibido el Markdown en el panel, pero si
// se le escapa, que no se vean asteriscos ni almohadillas.
const plain = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,3}\s+/gm, '');

export const ToogiDock = ({ tenantId, accent, collapsed, onCollapsedChange: setCollapsed, onMakeFloating, onOpenPanel }: Props) => {
  const storageKey = `toogo-dock:${tenantId}`;
  const fromStudio = new URLSearchParams(window.location.search).has('studio');
  const { loadSettings } = useTenantSettings();
  const [messages, setMessages] = useState<DockMsg[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (Array.isArray(saved) && saved.length) {
        return fromStudio ? [...saved, { role: 'assistant', content: WELCOME_NEW }] : saved;
      }
    } catch { /* historial dañado: se empieza de cero */ }
    return [{ role: 'assistant', content: fromStudio ? WELCOME_NEW : WELCOME }];
  });
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState<{ url: string; preview: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  // Último punto de restauración del diseño (de Toogi o del wizard de temas).
  const [undoId, setUndoId] = useState<string | null>(getPendingSnapshot());
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onSnapshot = (e: Event) => {
      const id = (e as CustomEvent<{ id: string }>).detail?.id;
      if (id) {
        setUndoId(id);
        setPendingSnapshot(id);
      }
    };
    window.addEventListener('toogo:design-snapshot', onSnapshot);
    return () => window.removeEventListener('toogo:design-snapshot', onSnapshot);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
    } catch { /* sin espacio */ }
  }, [messages, storageKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  // Quitar ?studio=1 de la URL para que un recargar no repita la bienvenida.
  useEffect(() => {
    if (!fromStudio) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('studio');
    window.history.replaceState({}, '', url.toString());
  }, [fromStudio]);

  const attach = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setUploading(true);
    try {
      const small = await compressImage(file);
      const ext = small.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${tenantId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { data, error } = await supabase.storage
        .from('product-images')
        .upload(path, small, { cacheControl: '31536000', upsert: false });
      if (error) throw error;
      const url = supabase.storage.from('product-images').getPublicUrl(data.path).data.publicUrl;
      setPendingImage({ url, preview: URL.createObjectURL(small) });
    } catch (e) {
      console.error('[ToogiDock] upload:', e);
      setMessages((m) => [...m, { role: 'assistant', content: 'No pude subir esa foto. ¿Intentas con otra?' }]);
    } finally {
      setUploading(false);
    }
  };

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim() || (pendingImage ? 'Publica este producto. Escribe tú la descripción.' : '');
    if (!text || busy) return;
    const image = pendingImage?.url;
    setInput('');
    setPendingImage(null);
    const history = messages
      .filter((m) => m.content !== WELCOME && m.content !== WELCOME_NEW && m.content !== WHATSAPP_OPENED)
      .slice(-MAX_HISTORY)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, { role: 'user', content: text, image }]);
    setBusy(true);
    // Punto de restauración ANTES de que Toogi toque nada. Si al final el
    // diseño quedó igual (p. ej. solo preguntó por pedidos), se descarta.
    const before = await readDesignState(tenantId);
    const snapId = before ? await saveDesignSnapshot(tenantId, text.slice(0, 60), before) : null;
    try {
      const { data, error } = await supabase.functions.invoke('whatsapp-ai-agent', {
        // channel: el agente sabe que está dentro del panel (no en WhatsApp).
        body: { tenantId, message: text, history, channel: 'dashboard', ...(image ? { imageUrl: image } : {}) },
      });
      if (error) throw error;
      setMessages((m) => [...m, { role: 'assistant', content: plain(data?.response || 'Listo.'), image: data?.generatedImageUrl || undefined }]);
      if (data?.openPanel && onOpenPanel) {
        setMobileOpen(false);
        onOpenPanel(data.openPanel);
      }
    } catch (e) {
      console.error('[ToogiDock]:', e);
      setMessages((m) => [...m, { role: 'assistant', content: 'Algo falló de mi lado. Inténtalo otra vez en un momento.' }]);
    } finally {
      if (snapId) {
        // El agente puede haber aplicado herramientas aunque fallara al final.
        const after = await readDesignState(tenantId);
        if (!after || designStateKey(after) !== designStateKey(before)) {
          setUndoId(snapId);
          setPendingSnapshot(snapId);
        } else {
          void discardDesignSnapshot(snapId);
        }
      }
      setBusy(false);
      // Lo que haya cambiado Toogi se refleja en el resto del panel.
      window.dispatchEvent(new CustomEvent('toogo:data-updated'));
      await loadSettings();
      window.dispatchEvent(new CustomEvent('toogo:design-updated'));
    }
  };

  const undo = async () => {
    if (!undoId || busy) return;
    setBusy(true);
    const ok = await restoreDesignSnapshot(tenantId, undoId);
    setBusy(false);
    if (ok) {
      setUndoId(null);
      setPendingSnapshot(null);
      setMessages((m) => [...m, { role: 'assistant', content: 'Listo, deshice el último cambio. Tu tienda volvió a como estaba.' }]);
      await loadSettings();
      window.dispatchEvent(new CustomEvent('toogo:design-updated'));
    } else {
      setMessages((m) => [...m, { role: 'assistant', content: 'No pude deshacer ese cambio. Dime qué quieres regresar y lo hago a mano.' }]);
    }
  };

  const showSuggestions = messages.length <= 2 && !busy;

  const pickSuggestion = (s: Suggestion) => {
    if (s.whatsapp) {
      setMessages((m) => [...m, { role: 'user', content: 'Quiero hablarte por WhatsApp' }, { role: 'assistant', content: WHATSAPP_OPENED }]);
      setMobileOpen(false);
      if (onOpenPanel) onOpenPanel('whatsapp-bot');
      else window.location.assign('/dashboard?tab=whatsapp-bot');
      return;
    }
    if (s.photo) {
      setInput(s.text ?? '');
      fileRef.current?.click();
      return;
    }
    void send(s.text);
  };

  const panel = (
    <div className="flex h-full flex-col" style={{ ...wallStyle(accent), ...CHAT_FONT }}>
      <div className="relative flex items-center gap-2.5 px-4 py-3 text-white" style={{ backgroundColor: accent }}>
        <ToogiAvatar className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">Toogi</p>
          <p className="flex items-center gap-1.5 text-[11px] opacity-85">
            <span className="h-1.5 w-1.5 rounded-full bg-green-300" /> Tu asistente, siempre aquí
          </p>
        </div>
        <div className="relative">
          <button onClick={() => setMenu((v) => !v)} className="rounded-md p-1.5 hover:bg-white/15" aria-label="Opciones">
            <MoreVertical className="h-4 w-4" />
          </button>
          {menu && (
            <div className="absolute right-0 top-9 z-10 w-52 overflow-hidden rounded-xl border bg-white text-sm text-gray-800 shadow-lg">
              <button className="block w-full px-3 py-2 text-left hover:bg-gray-50" onClick={() => { setMenu(false); setMessages([{ role: 'assistant', content: WELCOME }]); }}>
                Nueva conversación
              </button>
              <button className="block w-full px-3 py-2 text-left hover:bg-gray-50" onClick={() => { setMenu(false); onMakeFloating(); }}>
                Usar a Toogi flotante
              </button>
            </div>
          )}
        </div>
        <button onClick={() => { setCollapsed(true); setMobileOpen(false); }} className="rounded-md p-1.5 hover:bg-white/15" aria-label="Ocultar">
          <span className="hidden lg:inline"><ChevronRight className="h-4 w-4" /></span>
          <span className="lg:hidden"><X className="h-4 w-4" /></span>
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <Bokeh />
        <div className="absolute inset-0 space-y-3 overflow-y-auto p-4">
          {messages.map((m, i) =>
            m.role === 'user' ? (
              <UserBubble key={i} dense>
                {m.image && <img src={m.image} alt="" className="mb-2 max-h-40 rounded-xl" />}
                {m.content}
              </UserBubble>
            ) : (
              <ToogiBubble key={i} dense first={i === 0 || messages[i - 1].role !== 'assistant'}>
                {m.content}
                {m.image && <img src={m.image} alt="" className="mt-2 max-h-48 rounded-xl" />}
              </ToogiBubble>
            ),
          )}
          {busy && <ToogiBubble dense typing typingLabel="Toogi está trabajando…" first={messages[messages.length - 1]?.role !== 'assistant'} />}
          {undoId && !busy && (
            <div className="pl-10 pt-1 lg:pl-[50px]">
              <button
                onClick={() => void undo()}
                className="rounded-full bg-white/80 px-3 py-1.5 text-xs text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white"
              >
                Deshacer el último cambio de diseño
              </button>
            </div>
          )}
          {showSuggestions && (
            <div className="flex flex-wrap gap-1.5 pl-10 pt-1 lg:pl-[50px]">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s.label}
                  onClick={() => pickSuggestion(s)}
                  className="rounded-full bg-white/80 px-3 py-1.5 text-xs text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="relative px-3 pb-3 pt-1">
        {(pendingImage || uploading) && (
          <div className="mb-2 flex items-center gap-2 rounded-2xl bg-white/80 px-3 py-2 ring-1 ring-black/5">
            {uploading ? (
              <span className="flex items-center gap-2 text-xs text-gray-600"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Subiendo foto…</span>
            ) : (
              <>
                <img src={pendingImage!.preview} alt="" className="h-12 w-12 rounded-lg object-cover" />
                <span className="flex-1 text-xs text-gray-600">Foto lista para publicar</span>
                <button onClick={() => setPendingImage(null)} className="text-xs text-gray-500 underline">Quitar</button>
              </>
            )}
          </div>
        )}
        <Composer
          value={input}
          onChange={setInput}
          onSend={() => send()}
          brand={accent}
          disabled={busy}
          canSend={!uploading && (!!input.trim() || !!pendingImage)}
          placeholder="Pídele algo a Toogi…"
          left={
            <button
              onClick={() => fileRef.current?.click()}
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 disabled:opacity-50"
              aria-label="Adjuntar foto"
              disabled={uploading || busy}
            >
              <ImagePlus className="h-5 w-5" />
            </button>
          }
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) attach(f);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );

  return (
    <>
      {/* Escritorio: columna fija a la derecha (el dashboard le deja espacio con padding) */}
      {!collapsed ? (
        <aside className="fixed right-0 top-0 z-30 hidden h-screen border-l shadow-xl lg:block" style={{ width: DOCK_WIDTH }}>
          {panel}
        </aside>
      ) : (
        <button
          onClick={() => setCollapsed(false)}
          className="fixed right-0 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center gap-1.5 rounded-l-2xl px-2 py-3 text-white shadow-lg lg:flex"
          style={{ backgroundColor: accent }}
        >
          <ToogiAvatar className="h-8 w-8" />
          <span className="text-[11px] font-semibold [writing-mode:vertical-rl]">Toogi</span>
        </button>
      )}

      {/* Celular / tablet: botón flotante y pantalla completa */}
      {!mobileOpen && (
        <button
          onClick={() => { setMobileOpen(true); setCollapsed(false); }}
          className="fixed bottom-4 right-4 z-30 flex items-center gap-2 rounded-full px-4 py-3 text-sm font-medium text-white shadow-xl lg:hidden"
          style={{ backgroundColor: accent }}
        >
          <MessageCircle className="h-4 w-4" /> Toogi
        </button>
      )}
      {mobileOpen && <div className="fixed inset-0 z-40 lg:hidden">{panel}</div>}
    </>
  );
};
