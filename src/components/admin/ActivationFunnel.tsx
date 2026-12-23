import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

// Embudo de activación: cuántas tiendas llegan a cada paso, de la tienda
// creada a la primera venta. Lo calcula la base (activation_funnel, solo
// superadmin) con los hitos que anota get_activation_state.

type Row = { event: string; tenants: number; median_hours: number | null };

// La función nueva aún no está en los tipos generados de Supabase.
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
const rpc = supabase as unknown as RpcClient;

// En el orden en que Toogi sugiere los pasos.
const STEPS = [
  { event: 'store_created', label: 'Creó su tienda' },
  { event: 'first_real_product', label: 'Subió su primer producto' },
  { event: 'sales_method_configured', label: 'Eligió cómo cobrar' },
  { event: 'whatsapp_connected', label: 'Conectó su WhatsApp con Toogi' },
  { event: 'delivery_configured', label: 'Resolvió sus entregas' },
  { event: 'store_shared', label: 'Compartió su tienda' },
  { event: 'first_order', label: 'Recibió su primera venta' },
] as const;

const PERIODS = [
  { id: 'all', label: 'Todo', days: null },
  { id: '90', label: '90 días', days: 90 },
  { id: '30', label: '30 días', days: 30 },
  { id: '7', label: '7 días', days: 7 },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'];

const formatTime = (h: number | null) => {
  if (h === null) return '—';
  if (h < 1) return 'menos de 1 h';
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} días`;
};
const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
const plural = (n: number) => `${n} ${n === 1 ? 'tienda' : 'tiendas'}`;

export const ActivationFunnel = () => {
  const [period, setPeriod] = useState<PeriodId>('all');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const days = PERIODS.find((p) => p.id === period)?.days ?? null;
    const since = days ? new Date(Date.now() - days * 86400000).toISOString() : null;
    setRows(null);
    setError(null);
    rpc.rpc('activation_funnel', { p_since: since }).then(({ data, error: err }) => {
      if (!alive) return;
      if (err) { setError(err.message); return; }
      setRows(((data as Row[] | null) ?? []).map((r) => ({
        event: r.event,
        tenants: Number(r.tenants),
        median_hours: r.median_hours === null ? null : Number(r.median_hours),
      })));
    });
    return () => { alive = false; };
  }, [period]);

  const byEvent = new Map((rows ?? []).map((r) => [r.event, r]));
  const steps = STEPS.map((s) => ({ ...s, tenants: byEvent.get(s.event)?.tenants ?? 0, hours: byEvent.get(s.event)?.median_hours ?? null }));
  const created = steps[0].tenants;
  const firstMessage = byEvent.get('whatsapp_first_message')?.tenants ?? 0;

  // La caída más grande entre un paso y el siguiente.
  let drop: { from: number; to: number; n: number } | null = null;
  for (let i = 1; i < steps.length; i++) {
    const n = steps[i - 1].tenants - steps[i].tenants;
    if (n > 0 && (!drop || n > drop.n)) drop = { from: i - 1, to: i, n };
  }

  const detail = (i: number) => {
    const s = steps[i];
    const parts = [`${s.label}: ${plural(s.tenants)}`];
    if (i > 0) parts.push(`${pct(s.tenants, created)}% de las creadas`);
    // Solo si es una parte del paso anterior (los pasos se pueden hacer en otro orden).
    if (i > 1 && steps[i - 1].tenants > 0 && s.tenants <= steps[i - 1].tenants) parts.push(`${pct(s.tenants, steps[i - 1].tenants)}% de las del paso anterior`);
    if (i > 0 && s.hours !== null) parts.push(`la mitad lo hizo en ${formatTime(s.hours)}`);
    return parts.join(' · ');
  };

  return (
    <Card>
      <CardHeader className="gap-4 space-y-0 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1.5">
          <CardTitle>Embudo de activación</CardTitle>
          <CardDescription>De la tienda creada a la primera venta. Solo tiendas de vendedores, sin las del equipo.</CardDescription>
        </div>
        <div role="group" aria-label="Periodo" className="inline-flex shrink-0 rounded-lg bg-muted p-1">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              aria-pressed={period === p.id}
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${period === p.id ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {error ? (
          <p className="text-sm text-muted-foreground">No se pudo cargar el embudo: {error}</p>
        ) : !rows ? (
          <div className="space-y-3" aria-busy="true">
            {STEPS.map((s) => <div key={s.event} className="h-6 animate-pulse rounded bg-muted" />)}
          </div>
        ) : created === 0 ? (
          <p className="text-sm text-muted-foreground">No se creó ninguna tienda en este periodo.</p>
        ) : (
          <>
            {drop && (
              <p className="text-sm text-foreground">
                La caída más grande es de <span className="font-medium">«{steps[drop.from].label}»</span> ({steps[drop.from].tenants}) a{' '}
                <span className="font-medium">«{steps[drop.to].label}»</span> ({steps[drop.to].tenants}).
              </p>
            )}
            <div>
              <table className="w-full border-separate border-spacing-y-1 text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th scope="col" className="w-[45%] pb-1 pl-2 font-normal md:w-56">Paso</th>
                    <th scope="col" className="pb-1 font-normal">Tiendas</th>
                    <th scope="col" className="hidden w-28 pb-1 text-right font-normal md:table-cell">De las creadas</th>
                    <th scope="col" className="hidden w-32 pb-1 pr-2 text-right font-normal md:table-cell">Tiempo típico</th>
                  </tr>
                </thead>
                <tbody>
                  {steps.map((s, i) => {
                    const w = pct(s.tenants, created);
                    return (
                      <tr
                        key={s.event}
                        tabIndex={0}
                        aria-label={detail(i)}
                        onMouseEnter={() => setHover(i)}
                        onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                        onFocus={() => setHover(i)}
                        onBlur={() => setHover((h) => (h === i ? null : h))}
                        className={`outline-none ${hover === i ? 'bg-muted/60' : ''} focus-visible:ring-2 focus-visible:ring-[#2671DE]/40`}
                      >
                        <td className="rounded-l-md py-1.5 pl-2 pr-3 text-foreground md:pr-4">
                          {s.label}
                          {i > 0 && (
                            <span className="block text-xs text-muted-foreground md:hidden">
                              {w}% de las creadas{s.tenants > 0 && s.hours !== null ? ` · ${formatTime(s.hours)}` : ''}
                            </span>
                          )}
                        </td>
                        <td className="relative rounded-r-md py-1.5 pr-2 md:rounded-none md:pr-4">
                          <div className="flex items-center gap-2">
                            <div className="h-4 min-w-0 flex-1">
                              <div
                                className="h-4 rounded-r bg-[#2671DE] dark:bg-[#5B95EA]"
                                style={{ width: s.tenants > 0 ? `max(${w}%, 2px)` : 0 }}
                              />
                            </div>
                            <span className="w-8 shrink-0 tabular-nums text-foreground">{s.tenants}</span>
                          </div>
                          {hover === i && (
                            <div role="tooltip" className="pointer-events-none absolute bottom-full right-0 z-10 mb-1 w-max max-w-[16rem] rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md md:left-0 md:right-auto md:max-w-none md:whitespace-nowrap">
                              {detail(i)}
                            </div>
                          )}
                        </td>
                        <td className="hidden py-1.5 text-right tabular-nums text-muted-foreground md:table-cell">{i === 0 ? '—' : `${w}%`}</td>
                        <td className="hidden rounded-r-md py-1.5 pr-2 text-right tabular-nums text-muted-foreground md:table-cell">{i === 0 || s.tenants === 0 ? '—' : formatTime(s.hours)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="space-y-1 text-xs text-muted-foreground">
              {firstMessage > 0 && <p>Además, {plural(firstMessage)} {firstMessage === 1 ? 'recibió' : 'recibieron'} su primer mensaje por WhatsApp.</p>}
              <p>Cada paso cuenta las tiendas que lo hicieron, aunque se hayan saltado uno anterior.</p>
              <p>Tiempo típico: la mitad de las tiendas lo hizo en menos de ese tiempo, contado desde que se creó la tienda. «—» quiere decir que no hay tiendas en ese paso o que no se sabe la hora, porque ya estaba hecho cuando empezó la medición (23 de diciembre de 2026).</p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};
