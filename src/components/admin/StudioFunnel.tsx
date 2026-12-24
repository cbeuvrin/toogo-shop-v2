import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

// Embudo del Estudio: de la visita a la portada hasta el plan pagado. Lo
// calcula la base (studio_funnel_report, solo superadmin) con lo que anota el
// navegador en cada paso (src/lib/studioFunnel.ts). Anónimo: cuenta personas
// (navegadores), sin datos personales, y no cuenta al equipo.

type Row = { event: string; sessions: number };

// La función nueva aún no está en los tipos generados de Supabase.
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
const rpc = supabase as unknown as RpcClient;

// Llegar a un paso quiere decir que contestó el anterior.
const STEPS = [
  { event: 'portada', label: 'Visitó la portada' },
  { event: 'estudio', label: 'Abrió el Estudio' },
  { event: 'nombre', label: 'Contó su idea' },
  { event: 'estilo', label: 'Le puso nombre' },
  { event: 'logo', label: 'Eligió el estilo' },
  { event: 'productos', label: 'Resolvió el logo' },
  { event: 'cobros', label: 'Resolvió sus productos' },
  { event: 'diseno', label: 'Eligió cómo cobrar' },
  { event: 'cuenta', label: 'Eligió su diseño' },
  { event: 'creando', label: 'Hizo su cuenta' },
  { event: 'tienda_creada', label: 'Su tienda quedó creada' },
  { event: 'plan_pagado', label: 'Tiene plan de pago' },
] as const;
const STUDIO = 1; // índice de «Abrió el Estudio»: base de los porcentajes

const PERIODS = [
  { id: 'all', label: 'Todo', days: null },
  { id: '30', label: '30 días', days: 30 },
  { id: '7', label: '7 días', days: 7 },
  { id: '1', label: 'Hoy', days: 1 },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'];

const DEVICES = [
  { id: 'all', label: 'Todos', value: null },
  { id: 'movil', label: 'Celular', value: 'movil' },
  { id: 'pc', label: 'Computadora', value: 'pc' },
] as const;
type DeviceId = (typeof DEVICES)[number]['id'];

const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
const people = (n: number) => `${n} ${n === 1 ? 'persona' : 'personas'}`;

const Segmented = <T extends string>({ label, options, value, onChange }: {
  label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (v: T) => void;
}) => (
  <div role="group" aria-label={label} className="inline-flex shrink-0 rounded-lg bg-muted p-1">
    {options.map((o) => (
      <button
        key={o.id}
        type="button"
        onClick={() => onChange(o.id)}
        aria-pressed={value === o.id}
        className={`rounded-md px-3 py-1.5 text-sm transition-colors ${value === o.id ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

export const StudioFunnel = () => {
  const [period, setPeriod] = useState<PeriodId>('30');
  const [device, setDevice] = useState<DeviceId>('all');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const days = PERIODS.find((p) => p.id === period)?.days ?? null;
    const since = days ? new Date(Date.now() - days * 86400000).toISOString() : null;
    setRows(null);
    setError(null);
    rpc.rpc('studio_funnel_report', { p_since: since, p_device: DEVICES.find((d) => d.id === device)?.value ?? null }).then(({ data, error: err }) => {
      if (!alive) return;
      if (err) { setError(err.message); return; }
      setRows(((data as Row[] | null) ?? []).map((r) => ({ event: r.event, sessions: Number(r.sessions) })));
    });
    return () => { alive = false; };
  }, [period, device]);

  const byEvent = new Map((rows ?? []).map((r) => [r.event, r.sessions]));
  const steps = STEPS.map((s) => ({ ...s, n: byEvent.get(s.event) ?? 0 }));
  const opened = steps[STUDIO].n;
  const landing = steps[0].n;
  const top = Math.max(1, ...steps.map((s) => s.n));

  // La caída más grande dentro del Estudio, entre un paso y el siguiente.
  let drop: { from: number; to: number; n: number } | null = null;
  for (let i = STUDIO + 1; i < steps.length - 1; i++) {
    const n = steps[i - 1].n - steps[i].n;
    if (n > 0 && (!drop || n > drop.n)) drop = { from: i - 1, to: i, n };
  }

  const detail = (i: number) => {
    const s = steps[i];
    const parts = [`${s.label}: ${people(s.n)}`];
    if (i > STUDIO) parts.push(`${pct(s.n, opened)}% de quienes abrieron el Estudio`);
    if (i > STUDIO + 1 && steps[i - 1].n > 0 && s.n <= steps[i - 1].n) parts.push(`${pct(s.n, steps[i - 1].n)}% del paso anterior`);
    if (i === STUDIO && landing > 0) parts.push(`${pct(s.n, landing)}% de las visitas a la portada`);
    return parts.join(' · ');
  };

  return (
    <Card>
      <CardHeader className="gap-4 space-y-0 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5">
          <CardTitle>Embudo del Estudio</CardTitle>
          <CardDescription>De la visita a la portada hasta el plan pagado: en qué paso se va la gente antes de crear su tienda.</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Segmented<DeviceId> label="Dispositivo" options={DEVICES} value={device} onChange={setDevice} />
          <Segmented<PeriodId> label="Periodo" options={PERIODS} value={period} onChange={setPeriod} />
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {error ? (
          <p className="text-sm text-muted-foreground">No se pudo cargar el embudo: {error}</p>
        ) : !rows ? (
          <div className="space-y-3" aria-busy="true">
            {STEPS.map((s) => <div key={s.event} className="h-6 animate-pulse rounded bg-muted" />)}
          </div>
        ) : landing === 0 && opened === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay visitas en este periodo. Se empezó a medir el 24 de diciembre de 2026.</p>
        ) : (
          <>
            <div className="space-y-1 text-sm text-foreground">
              {landing > 0 && <p>De {people(landing)} que visitaron la portada, {opened} {opened === 1 ? 'abrió' : 'abrieron'} el Estudio ({pct(opened, landing)}%).</p>}
              {drop && (
                <p>
                  En el Estudio, la caída más grande es de <span className="font-medium">«{steps[drop.from].label}»</span> ({steps[drop.from].n}) a{' '}
                  <span className="font-medium">«{steps[drop.to].label}»</span> ({steps[drop.to].n}).
                </p>
              )}
            </div>
            <table className="w-full border-separate border-spacing-y-1 text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="w-[45%] pb-1 pl-2 font-normal md:w-56">Paso</th>
                  <th scope="col" className="pb-1 font-normal">Personas</th>
                  <th scope="col" className="hidden w-40 pb-1 pr-2 text-right font-normal md:table-cell">De quienes abrieron el Estudio</th>
                </tr>
              </thead>
              <tbody>
                {steps.map((s, i) => {
                  const w = pct(s.n, top);
                  const ofStudio = i > STUDIO ? `${pct(s.n, opened)}%` : '—';
                  return (
                    <tr
                      key={s.event}
                      tabIndex={0}
                      aria-label={detail(i)}
                      onMouseEnter={() => setHover(i)}
                      onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover((h) => (h === i ? null : h))}
                      className={`outline-none ${hover === i ? 'bg-muted/60' : ''} focus-visible:ring-2 focus-visible:ring-[#2671DE]/40 ${i === STUDIO || i === steps.length - 2 ? '[&>td]:border-t [&>td]:border-dashed [&>td]:border-border' : ''}`}
                    >
                      <td className="rounded-l-md py-1.5 pl-2 pr-3 text-foreground md:pr-4">
                        {s.label}
                        {i > STUDIO && <span className="block text-xs text-muted-foreground md:hidden">{ofStudio} de quienes abrieron el Estudio</span>}
                      </td>
                      <td className="relative rounded-r-md py-1.5 pr-2 md:rounded-none md:pr-4">
                        <div className="flex items-center gap-2">
                          <div className="h-4 min-w-0 flex-1">
                            <div className="h-4 rounded-r bg-[#2671DE] dark:bg-[#5B95EA]" style={{ width: s.n > 0 ? `max(${w}%, 2px)` : 0 }} />
                          </div>
                          <span className="w-10 shrink-0 tabular-nums text-foreground">{s.n}</span>
                        </div>
                        {hover === i && (
                          <div role="tooltip" className="pointer-events-none absolute bottom-full right-0 z-10 mb-1 w-max max-w-[16rem] rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md md:left-0 md:right-auto md:max-w-none md:whitespace-nowrap">
                            {detail(i)}
                          </div>
                        )}
                      </td>
                      <td className="hidden rounded-r-md py-1.5 pr-2 text-right tabular-nums text-muted-foreground md:table-cell">{ofStudio}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="space-y-1 text-xs text-muted-foreground">
              <p>Cada persona cuenta una vez por paso (por navegador), desde su primera visita en el periodo. Hay quien entra directo al Estudio sin pasar por la portada (por ejemplo, desde un anuncio).</p>
              <p>No se guarda ningún dato personal, y no cuentan las visitas del equipo (el navegador donde abres este panel) ni las pruebas locales. Se mide desde el 24 de diciembre de 2026.</p>
              <p>«Tiene plan de pago»: tiendas creadas desde el Estudio que hoy tienen plan Basic o Premium.</p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};
