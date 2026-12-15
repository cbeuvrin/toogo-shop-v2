import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { usePlanRestrictions } from '@/hooks/usePlanRestrictions';
import { useTenantContext } from '@/contexts/TenantContext';
import { useTenantSettings } from '@/hooks/useTenantSettings';
import { readableOn, specSummary, type TemplateSpec } from '@/templates/custom/spec';
import {
  activateCustomTemplate,
  deleteCustomTemplate,
  duplicateCustomTemplate,
  getActiveCustomTemplate,
  listCustomTemplates,
  type CustomTemplateRow,
} from '@/lib/customTemplates';
import { TOOGI_IMG } from '@/studio/ChatUI';

// Sub-pestaña "Mis plantillas" del Editor Visual IA: solo para planes de pago.
// Lista las plantillas propias y abre el diseñador (pantalla completa).

interface Props {
  /** Avisar al editor cuando cambia la plantilla en uso (recarga tenant_settings). */
  onTemplateChanged?: () => void;
}

export const MyTemplatesTab = ({ onTemplateChanged }: Props) => {
  const { plan } = usePlanRestrictions();
  const { currentTenantId } = useTenantContext();
  const { settings } = useTenantSettings();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [rows, setRows] = useState<CustomTemplateRow[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const paid = plan !== 'free';

  const load = useCallback(async () => {
    if (!currentTenantId) return;
    try {
      const [list, active] = await Promise.all([listCustomTemplates(currentTenantId), getActiveCustomTemplate(currentTenantId)]);
      setRows(list);
      setActiveId(active?.templateId ?? null);
    } catch (e) {
      console.error('MyTemplates load:', e);
      setRows([]);
    }
  }, [currentTenantId]);

  useEffect(() => {
    if (paid) load();
  }, [paid, load]);

  if (!paid) {
    return <CustomTemplatesLock onPlans={() => window.dispatchEvent(new CustomEvent('toogo:open-panel', { detail: 'mi-plan' }))} />;
  }

  const inUse = (id: string) => settings?.template_id === 'custom' && activeId === id;

  const use = async (row: CustomTemplateRow) => {
    if (!currentTenantId) return;
    setBusyId(row.id);
    try {
      await activateCustomTemplate(currentTenantId, row);
      setActiveId(row.id);
      onTemplateChanged?.();
      toast({ title: 'Plantilla en uso', description: `Tu tienda ya se ve con «${row.name}».` });
    } catch (e) {
      console.error(e);
      toast({ title: 'No se pudo activar', variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const duplicate = async (row: CustomTemplateRow) => {
    if (!currentTenantId) return;
    setBusyId(row.id);
    try {
      await duplicateCustomTemplate(currentTenantId, row);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (row: CustomTemplateRow) => {
    if (!currentTenantId) return;
    setBusyId(row.id);
    try {
      await deleteCustomTemplate(currentTenantId, row.id);
      setConfirmDelete(null);
      await load();
      if (inUse(row.id)) {
        toast({ title: 'Plantilla eliminada', description: 'Tu tienda seguirá viéndose igual hasta que elijas otra plantilla.' });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="text-base font-semibold text-gray-900">Mis plantillas</h3>
          <p className="text-sm text-gray-500">Plantillas que armaste desde cero con Toogi. Se abren en un editor a pantalla completa.</p>
        </div>
        <Button onClick={() => navigate('/dashboard/plantillas/nueva')} className="gap-2 rounded-full bg-violet-600 hover:bg-violet-700">
          <Plus className="h-4 w-4" /> Crear plantilla
        </Button>
      </div>

      {rows === null ? (
        <p className="text-sm text-gray-500">Cargando…</p>
      ) : rows.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <img src={TOOGI_IMG} alt="" className="h-16 w-16 object-contain" />
            <p className="font-medium text-gray-900">Aún no tienes plantillas propias</p>
            <p className="max-w-sm text-sm text-gray-500">Dile a Toogi cómo imaginas tu tienda y la arma contigo bloque por bloque: portada, categorías, productos, beneficios…</p>
            <Button onClick={() => navigate('/dashboard/plantillas/nueva')} className="mt-2 gap-2 rounded-full bg-violet-600 hover:bg-violet-700">
              <Plus className="h-4 w-4" /> Crear mi primera plantilla
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => {
            const active = inUse(row.id);
            const busy = busyId === row.id;
            return (
              <Card key={row.id} className={`overflow-hidden border-2 ${active ? 'border-primary ring-2 ring-primary/20' : 'border-transparent'}`}>
                <button onClick={() => navigate(`/dashboard/plantillas/${row.id}`)} className="relative block w-full text-left" aria-label={`Editar ${row.name}`}>
                  <MiniPreview spec={row.spec} />
                  {active && (
                    <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-primary px-2 py-1 text-xs font-bold text-white"><Check size={12} /> Activa</span>
                  )}
                </button>
                <CardContent className="space-y-3 pt-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-gray-900">{row.name}</p>
                      <p className="text-xs text-gray-500">Editada {new Date(row.updatedAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {specSummary(row.spec).slice(0, 6).map((label, i) => <Badge key={i} variant="secondary" className="text-[11px] font-normal">{label}</Badge>)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate(`/dashboard/plantillas/${row.id}`)}><Pencil className="h-3.5 w-3.5" /> Editar</Button>
                    {active ? (
                      <span className="text-xs font-medium text-emerald-700">En uso en tu tienda</span>
                    ) : (
                      <Button size="sm" className="bg-violet-600 hover:bg-violet-700" disabled={busy} onClick={() => use(row)}>Usar en mi tienda</Button>
                    )}
                    <Button size="sm" variant="ghost" className="gap-1.5 text-gray-600" disabled={busy} onClick={() => duplicate(row)} title="Duplicar"><Copy className="h-3.5 w-3.5" /></Button>
                    {confirmDelete === row.id ? (
                      <span className="flex items-center gap-1 text-xs">
                        <span className="text-gray-600">¿Eliminar?</span>
                        <Button size="sm" variant="destructive" disabled={busy} onClick={() => remove(row)}>Sí</Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>No</Button>
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" className="text-gray-600 hover:text-red-600" disabled={busy} onClick={() => setConfirmDelete(row.id)} title="Eliminar"><Trash2 className="h-3.5 w-3.5" /></Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

/** Miniatura hecha con CSS a partir de la receta (sin capturas). */
const MiniPreview = ({ spec }: { spec: TemplateSpec }) => {
  const { theme, header } = spec;
  const hero = spec.sections.find((s) => s.type === 'hero');
  const heroBg = hero && hero.type === 'hero' ? hero.bg || (hero.variant === 'texto' ? theme.secondary : theme.primary) : theme.primary;
  return (
    <div className="aspect-video w-full overflow-hidden" style={{ backgroundColor: theme.background }}>
      <div className={`flex h-[14%] items-center px-3 ${header.style === 'centrado' ? 'justify-center' : 'justify-between'}`} style={{ backgroundColor: theme.navbar }}>
        <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: readableOn(theme.navbar), opacity: 0.8 }} />
        {header.style !== 'centrado' && <span className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="h-1 w-3 rounded-full" style={{ backgroundColor: readableOn(theme.navbar), opacity: 0.4 }} />)}</span>}
      </div>
      <div className="flex h-[40%] flex-col justify-center gap-1.5 px-4" style={{ backgroundColor: heroBg }}>
        <span className="h-2.5 w-2/5 rounded-full" style={{ backgroundColor: readableOn(heroBg), opacity: 0.9 }} />
        <span className="h-1.5 w-3/5 rounded-full" style={{ backgroundColor: readableOn(heroBg), opacity: 0.5 }} />
      </div>
      <div className="grid h-[46%] grid-cols-4 gap-2 p-3">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="rounded-md" style={{ backgroundColor: theme.secondary }} />
        ))}
      </div>
    </div>
  );
};

export const CustomTemplatesLock = ({ onPlans }: { onPlans: () => void }) => (
  <Card>
    <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
      <img src={TOOGI_IMG} alt="" className="h-16 w-16 object-contain" />
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-100 text-violet-700"><Lock className="h-4 w-4" /></span>
      <p className="font-semibold text-gray-900">Crea tu propia plantilla desde cero</p>
      <p className="max-w-sm text-sm text-gray-500">Con cualquier plan de pago, Toogi arma contigo una plantilla a tu medida en un editor a pantalla completa: tú le dices cómo la imaginas y la ves cambiar en vivo.</p>
      <Button onClick={onPlans} className="mt-2 rounded-full bg-gray-900 hover:bg-black">Ver planes</Button>
    </CardContent>
  </Card>
);

export default MyTemplatesTab;
