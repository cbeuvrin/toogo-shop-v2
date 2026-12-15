import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Eye, Lock, X } from 'lucide-react';
import { Helmet } from 'react-helmet-async';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { useTenantContext } from '@/contexts/TenantContext';
import { usePlanRestrictions } from '@/hooks/usePlanRestrictions';
import { DEFAULT_SPEC, luminanceOf, normalizeSpec, specKey, type TemplateSpec } from '@/templates/custom/spec';
import {
  activateCustomTemplate,
  getActiveCustomTemplate,
  getCustomTemplate,
  listCustomTemplates,
  loadStoreSnapshot,
  newTemplateId,
  nextTemplateName,
  saveCustomTemplate,
  storeContextFor,
} from '@/lib/customTemplates';
import { Bokeh, CHAT_FONT, Composer, ToogiAvatar, ToogiBubble, UserBubble, wallStyle } from './ChatUI';
import { PreviewCanvas, type Device } from './PreviewCanvas';
import { TOOGO_BLUE } from './dashboardDesign';
import { ToogoFont } from '@/components/ToogoFont';
import type { CustomPreviewPayload, StoreSnapshot } from './mockStore';

// /dashboard/plantillas/nueva y /dashboard/plantillas/:id — el diseñador de
// plantillas propias (Mis plantillas). Pantalla completa, sin el Toogi fijo:
// a la izquierda la plática (como en la portada), a la derecha la tienda REAL
// del vendedor pintada con la receta que Toogi va armando.

interface Msg {
  id: number;
  from: 'toogi' | 'user';
  text: string;
  typing?: boolean;
}

const IDEAS = [
  'Sobria y elegante, con letra serif',
  'Colorida y con energía',
  'Estilo revista, con fotos grandes',
  'Minimal: que los productos sean lo primero',
];

const HISTORY_LIMIT = 12;

const TemplateDesignerPage = () => {
  const { id: routeId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { currentTenantId, availableTenants, isLoading: tenantLoading } = useTenantContext();
  const { plan } = usePlanRestrictions();
  const tenant = availableTenants.find((t) => t.id === currentTenantId) as (typeof availableTenants)[number] & { primary_host?: string | null } | undefined;
  const tenantId = tenant?.id ?? null;
  const host = tenant?.primary_host || 'tu-tienda.toogo.store';
  const paid = plan !== 'free';

  const [spec, setSpec] = useState<TemplateSpec>(DEFAULT_SPEC);
  const [name, setName] = useState('Plantilla');
  const [templateId, setTemplateId] = useState<string | null>(routeId ?? null);
  const [createdAt, setCreatedAt] = useState<string | undefined>();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [store, setStore] = useState<StoreSnapshot | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [undoStack, setUndoStack] = useState<TemplateSpec[]>([]);
  const [device, setDevice] = useState<Device>('escritorio');
  const [mobilePreview, setMobilePreview] = useState(false);
  const [confirmUse, setConfirmUse] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const loadedFor = useRef<string | null>(null);

  const say = useCallback((from: Msg['from'], text: string, typing = false) => {
    const id = ++seq.current;
    setMessages((m) => [...m, { id, from, text, typing }]);
    return id;
  }, []);
  const settle = (id: number, text: string) => setMessages((m) => m.map((x) => (x.id === id ? { ...x, text, typing: false } : x)));

  // Sin sesión → a entrar.
  useEffect(() => {
    if (!authLoading && !user) navigate('/auth', { replace: true });
  }, [authLoading, user, navigate]);

  // Carga inicial: la plantilla (o una base), la activa y la foto de la tienda.
  useEffect(() => {
    if (!tenantId || !paid || loadedFor.current === tenantId) return;
    loadedFor.current = tenantId;
    let cancelled = false;
    (async () => {
      try {
        const rows = await listCustomTemplates(tenantId);
        let currentName = nextTemplateName(rows);
        if (routeId) {
          const row = await getCustomTemplate(tenantId, routeId);
          if (!row) {
            navigate('/dashboard/plantillas/nueva', { replace: true });
            loadedFor.current = null;
            return;
          }
          if (cancelled) return;
          setSpec(row.spec);
          setCreatedAt(row.createdAt);
          currentName = row.name;
        }
        setName(currentName);
        const active = await getActiveCustomTemplate(tenantId);
        if (!cancelled) setActiveId(active?.templateId ?? null);
        if (tenant?.primary_host) {
          const snap = await loadStoreSnapshot(tenant.primary_host);
          if (!cancelled) setStore(snap);
        }
        if (cancelled) return;
        setLoaded(true);
        say(
          'toogi',
          routeId
            ? `Seguimos con «${currentName}». Dime qué quieres cambiar y lo hago en vivo: colores, letra, el orden de las secciones, cómo se ven los productos…`
            : 'Vamos a armar tu plantilla desde cero. A la derecha está tu tienda con una base sencilla. Cuéntame cómo la imaginas y la voy cambiando en vivo: colores, letra, qué va primero, cómo se ven los productos. ¿Por dónde empezamos?',
        );
      } catch (e) {
        console.error('TemplateDesigner load:', e);
        if (!cancelled) {
          setLoaded(true);
          say('toogi', 'No pude cargar tu tienda. Recarga la página e intenta de nuevo.');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [tenantId, paid, routeId, tenant?.primary_host, navigate, say]);

  // Autoguardado (solo cuando ya hubo cambios).
  useEffect(() => {
    if (!loaded || !dirty || !tenantId) return;
    setSaveState('saving');
    const t = window.setTimeout(async () => {
      try {
        const id = templateId ?? newTemplateId();
        const row = await saveCustomTemplate(tenantId, { id, name, spec, createdAt });
        setCreatedAt(row.createdAt);
        if (!templateId) {
          setTemplateId(id);
          // Sin pasar por el router: así no se vuelve a cargar la página.
          window.history.replaceState(null, '', `/dashboard/plantillas/${id}`);
        }
        setSaveState('saved');
        setSavedAt(new Date());
      } catch (e) {
        console.error('TemplateDesigner save:', e);
        setSaveState('error');
      }
    }, 900);
    return () => window.clearTimeout(t);
  }, [spec, name, dirty, loaded, tenantId, templateId, createdAt]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const payload = useMemo<CustomPreviewPayload | null>(() => (store ? { kind: 'custom', spec, store } : null), [spec, store]);
  // La pared del chat toma el color de la plantilla; con un primario casi negro
  // (la receta base) quedaría gris, así que ahí se usa el morado de Toogo.
  const brand = luminanceOf(spec.theme.primary) < 0.08 ? TOOGO_BLUE : spec.theme.primary;

  const applySpec = (next: TemplateSpec) => {
    setUndoStack((u) => [...u.slice(-9), spec]);
    setSpec(next);
    setDirty(true);
  };

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy || !tenantId) return;
    setInput('');
    say('user', text);
    setBusy(true);
    const typingId = say('toogi', '', true);
    try {
      const history = messages
        .filter((m) => !m.typing && m.text)
        .slice(-HISTORY_LIMIT)
        .map((m) => ({ role: m.from === 'toogi' ? 'assistant' : 'user', content: m.text }));
      const { data, error } = await supabase.functions.invoke('template-designer', {
        body: { tenantId, message: text, history, spec, name, context: storeContextFor(store) },
      });
      if (error) throw error;
      if (data?.spec) {
        const next = normalizeSpec(data.spec);
        if (specKey(next) !== specKey(spec)) applySpec(next);
      }
      if (typeof data?.name === 'string' && data.name.trim() && data.name !== name) {
        setName(data.name.trim().slice(0, 60));
        setDirty(true);
      }
      settle(typingId, data?.reply || 'Listo.');
    } catch (e) {
      console.error('TemplateDesigner send:', e);
      settle(typingId, 'No pude procesar eso. Intenta de nuevo en unos segundos.');
    } finally {
      setBusy(false);
    }
  };

  const undo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setUndoStack((u) => u.slice(0, -1));
    setSpec(prev);
    setDirty(true);
    say('toogi', 'Listo, volví a la versión anterior.');
  };

  const useInStore = async () => {
    if (!tenantId || !templateId) return;
    setConfirmUse(false);
    setBusy(true);
    try {
      await activateCustomTemplate(tenantId, { id: templateId, name, spec });
      setActiveId(templateId);
      say('toogi', `Listo, tu tienda ya usa «${name}». Ábrela en ${host} para verla. Si quieres volver a una plantilla de la galería, en Editor Visual IA eliges otra.`);
    } catch (e) {
      console.error('TemplateDesigner activate:', e);
      say('toogi', 'No pude activar la plantilla. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const inUse = !!templateId && activeId === templateId;

  // ---------- estados previos ----------

  if (authLoading || (user && tenantLoading)) {
    return <Centered><div className="h-10 w-10 animate-spin rounded-full border-b-2 border-gray-900" /></Centered>;
  }
  if (!user) return null;
  if (!tenantId) {
    return (
      <Centered>
        <p className="text-sm text-gray-600">No encontramos tu tienda.</p>
        <Link to="/dashboard" className="text-sm font-medium text-primary hover:underline">Volver al panel</Link>
      </Centered>
    );
  }
  if (!paid) {
    return (
      <Centered>
        <ToogiAvatar className="h-16 w-16" />
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary"><Lock className="h-5 w-5" /></span>
        <h1 className="text-xl font-semibold text-gray-900">Mis plantillas es para planes de pago</h1>
        <p className="max-w-sm text-sm text-gray-600">Con cualquier plan de pago puedes crear tu propia plantilla desde cero platicando con Toogi.</p>
        <div className="flex gap-3">
          <button onClick={() => navigate('/dashboard?tab=mi-plan')} className="rounded-full bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-black">Ver planes</button>
          <Link to="/dashboard?tab=editor-visual" className="rounded-full px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100">Volver al panel</Link>
        </div>
      </Centered>
    );
  }

  const status =
    saveState === 'saving' ? 'Guardando…'
    : saveState === 'error' ? 'No se pudo guardar'
    : saveState === 'saved' && savedAt ? `Guardado ${savedAt.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`
    : templateId ? 'Guardada' : 'Aún sin guardar';

  return (
    <div className="tg-app flex h-[100dvh] flex-col bg-background" style={CHAT_FONT}>
      <Helmet><title>{name} · Mis plantillas · Toogo</title></Helmet>
      <ToogoFont />

      <header className="relative flex h-14 shrink-0 items-center justify-between gap-3 border-b border-black/5 bg-white/85 px-3 backdrop-blur md:px-4">
        <Link to="/dashboard?tab=editor-visual" className="flex shrink-0 items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900">
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Volver al panel</span>
        </Link>

        <div className="flex min-w-0 flex-1 items-center justify-center gap-3">
          <input
            value={name}
            onChange={(e) => { setName(e.target.value.slice(0, 60)); setDirty(true); }}
            aria-label="Nombre de la plantilla"
            className="w-full max-w-[260px] truncate rounded-md bg-transparent px-2 py-1 text-center text-sm font-semibold text-gray-900 outline-none ring-primary/30 hover:bg-gray-100 focus:bg-white focus:ring-2"
          />
          <span className={`hidden shrink-0 text-xs md:inline ${saveState === 'error' ? 'text-red-600' : 'text-gray-500'}`}>{status}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {payload && (
            <button onClick={() => setMobilePreview(true)} className="flex items-center gap-1.5 rounded-full bg-gray-900 px-3 py-1.5 text-xs font-medium text-white lg:hidden">
              <Eye className="h-3.5 w-3.5" /> Ver
            </button>
          )}
          {inUse ? (
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700"><Check className="h-3.5 w-3.5" /> En uso en tu tienda</span>
          ) : (
            <button
              onClick={() => setConfirmUse(true)}
              disabled={!templateId || busy || saveState === 'saving'}
              className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-40"
              title={templateId ? 'Tu tienda pasa a usar esta plantilla' : 'Pídele un cambio a Toogi para guardarla'}
            >
              Usar en mi tienda
            </button>
          )}
        </div>
      </header>

      {confirmUse && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-3 border-b bg-primary/5 px-4 py-2.5 text-sm text-primary">
          <span>¿Tu tienda cambia a «{name}»? Puedes volver a cualquier plantilla de la galería cuando quieras.</span>
          <button onClick={useInStore} className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary/90">Sí, usarla</button>
          <button onClick={() => setConfirmUse(false)} className="rounded-full px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/10">Cancelar</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <section className="relative flex w-full min-w-0 flex-col lg:w-[440px] lg:shrink-0 lg:border-r lg:border-black/5" style={wallStyle(brand)}>
          <Bokeh />
          <div className="relative flex-1 space-y-3 overflow-y-auto px-4 py-5">
            {!loaded && <ToogiBubble typing typingLabel="Cargando tu tienda…" />}
            {messages.map((m, i) =>
              m.from === 'toogi' ? (
                <ToogiBubble key={m.id} first={i === 0 || messages[i - 1].from !== 'toogi'} typing={m.typing}>
                  {m.text}
                </ToogiBubble>
              ) : (
                <UserBubble key={m.id}>{m.text}</UserBubble>
              ),
            )}
            {loaded && !busy && messages.length === 1 && !routeId && (
              <div className="ml-10 flex flex-wrap gap-2 lg:ml-[50px]">
                {IDEAS.map((idea) => (
                  <button key={idea} onClick={() => send(idea)} className="rounded-full bg-white/90 px-3.5 py-2 text-left text-[13px] text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white">
                    {idea}
                  </button>
                ))}
              </div>
            )}
            {loaded && !busy && undoStack.length > 0 && (
              <div className="ml-10 lg:ml-[50px]">
                <button onClick={undo} className="rounded-full bg-white/90 px-3.5 py-2 text-[13px] text-gray-800 shadow-sm ring-1 ring-black/5 transition hover:bg-white">
                  Deshacer el último cambio
                </button>
              </div>
            )}
            <div ref={endRef} />
          </div>
          <div className="relative px-3 pb-3 pt-1">
            <Composer value={input} onChange={setInput} onSend={() => send()} brand={brand} disabled={!loaded || busy} placeholder="Dile a Toogi cómo quieres tu plantilla…" />
          </div>
        </section>

        <section className="hidden min-w-0 flex-1 lg:block">
          <PreviewCanvas payload={payload} host={host} view="tienda" onViewChange={() => {}} device={device} onDeviceChange={setDevice} dashboard={null} hideViews />
        </section>
      </div>

      {mobilePreview && (
        <div className="fixed inset-0 z-40 flex flex-col bg-background lg:hidden">
          <button onClick={() => setMobilePreview(false)} className="absolute right-3 top-3 z-10 rounded-full bg-white p-2 shadow" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
          <PreviewCanvas payload={payload} host={host} view="tienda" onViewChange={() => {}} device="celular" onDeviceChange={() => {}} dashboard={null} hideDevice hideViews />
        </div>
      )}
    </div>
  );
};

const Centered = ({ children }: { children: React.ReactNode }) => (
  <div className="tg-app flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center" style={CHAT_FONT}>
    <ToogoFont />
    {children}
  </div>
);

export default TemplateDesignerPage;
