import { useCallback, useEffect, useRef } from 'react';
import { LayoutDashboard, Monitor, Smartphone, Store, Lock } from 'lucide-react';
import { TEMPLATES } from '@/lib/templatesCatalog';
import { ScaledBox } from './ScaledBox';
import { DashboardMock } from './DashboardMock';
import { PREVIEW_MESSAGE, PREVIEW_READY } from './previewProtocol';
import { isCustomPayload, type AnyPreviewPayload } from './mockStore';
import type { DashboardLayout } from './types';

export type CanvasView = 'tienda' | 'panel';
export type Device = 'escritorio' | 'celular';

interface Props {
  payload: AnyPreviewPayload | null;
  host: string;
  view: CanvasView;
  onViewChange: (v: CanvasView) => void;
  device: Device;
  onDeviceChange: (d: Device) => void;
  dashboard: { layout: DashboardLayout; accent: string } | null;
  hideDevice?: boolean;
  /** Sin el selector Tienda / Tu panel (diseñador de plantillas). */
  hideViews?: boolean;
  /** Texto bajo «Tu tienda aparece aquí» mientras no hay vista previa. */
  emptyHint?: string;
}

const SIZES: Record<Device, { w: number; h: number }> = {
  escritorio: { w: 1280, h: 800 },
  celular: { w: 390, h: 844 },
};

// Conecta un iframe de /crear/preview con la propuesta actual: se la manda cada
// vez que cambia y cuando el iframe avisa que montó (o se recargó).
export const usePreviewFrame = (payload: AnyPreviewPayload | null) => {
  const frame = useRef<HTMLIFrameElement>(null);

  const push = useCallback(() => {
    if (!payload) return;
    frame.current?.contentWindow?.postMessage({ type: PREVIEW_MESSAGE, payload }, window.location.origin);
  }, [payload]);

  useEffect(push, [push]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.type === PREVIEW_READY && e.source === frame.current?.contentWindow) push();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [push]);

  return { frame, push };
};

export const PreviewCanvas = ({ payload, host, view, onViewChange, device, onDeviceChange, dashboard, hideDevice = false, hideViews = false, emptyHint }: Props) => {
  const { frame, push } = usePreviewFrame(payload);

  const size = SIZES[device];
  const tab = (active: boolean) =>
    `flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
      active ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'
    }`;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className={`flex rounded-full bg-gray-200/70 p-1 ${hideViews ? 'invisible' : ''}`}>
          <button className={tab(view === 'tienda')} onClick={() => onViewChange('tienda')}>
            <Store className="h-3.5 w-3.5" /> Tienda
          </button>
          <button className={tab(view === 'panel')} onClick={() => onViewChange('panel')} disabled={!dashboard}>
            <LayoutDashboard className="h-3.5 w-3.5" /> Tu panel
          </button>
        </div>

        <div className="hidden min-w-0 flex-1 justify-center md:flex">
          <span className="truncate rounded-full bg-white px-4 py-1.5 text-xs text-gray-500 shadow-sm">
            <Lock className="h-3 w-3" /> {view === 'tienda' ? host : `${host}/dashboard`}
          </span>
        </div>

        <div className={`flex rounded-full bg-gray-200/70 p-1 ${view === 'panel' || hideDevice ? 'invisible' : ''}`}>
          <button className={tab(device === 'escritorio')} onClick={() => onDeviceChange('escritorio')} aria-label="Escritorio">
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button className={tab(device === 'celular')} onClick={() => onDeviceChange('celular')} aria-label="Celular">
            <Smartphone className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 px-4 pb-4">
        {!payload && <EmptyCanvas hint={emptyHint} />}

        <div className={`h-full ${payload && view === 'tienda' ? '' : 'hidden'}`}>
          <ScaledBox width={size.w} height={size.h}>
            <div
              className={`h-full w-full overflow-hidden bg-white shadow-2xl ${
                device === 'celular' ? 'rounded-[44px] border-[10px] border-gray-900' : 'rounded-xl border border-gray-200'
              }`}
            >
              <iframe
                ref={frame}
                src="/crear/preview"
                title="Vista previa de tu tienda"
                className="h-full w-full"
                onLoad={push}
              />
            </div>
          </ScaledBox>
        </div>

        {payload && !isCustomPayload(payload) && view === 'panel' && dashboard && (
          <ScaledBox width={1200} height={760}>
            <div className="h-full w-full overflow-hidden rounded-xl border border-gray-200 shadow-2xl">
              <DashboardMock
                layout={dashboard.layout}
                accent={dashboard.accent}
                storeName={payload.storeName}
                emoji={payload.proposal.emoji}
                products={payload.proposal.products}
              />
            </div>
          </ScaledBox>
        )}
      </div>
    </div>
  );
};

const EmptyCanvas = ({ hint }: { hint?: string }) => (
  <div className="flex h-full flex-col items-center justify-center gap-6 rounded-2xl border-2 border-dashed border-gray-200 bg-white/50 p-8 text-center">
    <div className="grid w-full max-w-xl grid-cols-5 gap-2 opacity-60">
      {TEMPLATES.map((t, i) => (
        <img
          key={t.id}
          src={t.thumbnail}
          alt=""
          className="aspect-[3/4] w-full rounded-lg object-cover object-top shadow-sm"
          style={{ animation: `pulse 2.4s ease-in-out ${i * 0.15}s infinite` }}
        />
      ))}
    </div>
    <div>
      <p className="text-lg font-semibold text-gray-800">Tu tienda aparece aquí</p>
      {hint && <p className="text-sm text-gray-500">{hint}</p>}
    </div>
  </div>
);
