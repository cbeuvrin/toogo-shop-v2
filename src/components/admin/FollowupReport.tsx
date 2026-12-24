import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

// Recordatorios por correo a tiendas que se quedaron a medias (función diaria
// store-followups). En modo de prueba solo anota a quién le llegaría qué; aquí
// se ve esa lista antes de encender el envío.

type Row = {
  run_date: string; mode: 'prueba' | 'enviado' | 'fallido'; tenant_id: string;
  store_name: string | null; host: string | null; step: 'product' | 'sales' | 'share';
  attempt: number; created_at: string; returned: boolean;
};

// La función nueva aún no está en los tipos generados de Supabase.
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
const rpc = supabase as unknown as RpcClient;

const STEP: Record<Row['step'], string> = {
  product: 'Subir su primer producto',
  sales: 'Elegir cómo cobrar',
  share: 'Compartir su tienda',
};
const DAYS: Record<number, string> = { 1: '3 días', 2: '10 días', 3: '30 días' };

const fmtDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const FollowupReport = () => {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    rpc.rpc('followup_report', { p_days: 30 }).then(({ data, error: err }) => {
      if (!alive) return;
      if (err) { setError(err.message); return; }
      setRows((data as Row[] | null) ?? []);
    });
    return () => { alive = false; };
  }, []);

  const lastDate = rows?.[0]?.run_date ?? null;
  const lastRun = (rows ?? []).filter((r) => r.run_date === lastDate);
  const live = lastRun.some((r) => r.mode !== 'prueba');
  const sent = (rows ?? []).filter((r) => r.mode === 'enviado');
  const failed = (rows ?? []).filter((r) => r.mode === 'fallido');
  const returned = sent.filter((r) => r.returned);

  return (
    <Card>
      <CardHeader className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>Recordatorios a tiendas inactivas</CardTitle>
          {rows && rows.length > 0 && (
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${live ? 'bg-[#2671DE]/10 text-[#1f5fbd]' : 'bg-muted text-muted-foreground'}`}>
              {live ? 'Envío encendido' : 'Modo de prueba'}
            </span>
          )}
        </div>
        <CardDescription>
          Un correo a las tiendas que se quedaron a medias, con el paso que les falta. Máximo 3 por tienda: a los 3, 10 y 30 días sin entrar a su panel. Nunca a tiendas del equipo ni a quien se dio de baja.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {error ? (
          <p className="text-sm text-muted-foreground">No se pudo cargar: {error}</p>
        ) : !rows ? (
          <div className="space-y-3" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-6 animate-pulse rounded bg-muted" />)}
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no corre ninguna revisión. La función revisa las tiendas todos los días a las 10:00.</p>
        ) : (
          <>
            {!live && (
              <p className="text-sm text-foreground">
                No se manda ningún correo. Esta es la lista de a quién le llegaría el último día que corrió la revisión.
              </p>
            )}
            {live && (
              <p className="text-sm text-foreground">
                En los últimos 30 días: {plural(sent.length, 'correo enviado', 'correos enviados')}
                {sent.length > 0 && <>; {plural(returned.length, 'tienda volvió', 'tiendas volvieron')} a entrar a su panel después del correo</>}
                {failed.length > 0 && <>; {plural(failed.length, 'falló', 'fallaron')} y se reintentan al día siguiente</>}.
              </p>
            )}
            <div>
              <p className="mb-2 text-sm font-medium text-foreground first-letter:uppercase">
                {lastDate ? fmtDate(lastDate) : ''} · {plural(lastRun.length, 'tienda', 'tiendas')}
              </p>
              {lastRun.length === 0 ? (
                <p className="text-sm text-muted-foreground">Ninguna tienda necesitaba recordatorio ese día.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th scope="col" className="pb-2 pr-3 font-normal">Tienda</th>
                      <th scope="col" className="pb-2 pr-3 font-normal">Le falta</th>
                      <th scope="col" className="pb-2 font-normal">Recordatorio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {lastRun.map((r) => (
                      <tr key={`${r.tenant_id}-${r.created_at}`}>
                        <td className="py-2 pr-3 align-top">
                          <div className="text-foreground">{r.store_name || 'Sin nombre'}</div>
                          {r.host && <div className="text-xs text-muted-foreground">{r.host}</div>}
                        </td>
                        <td className="py-2 pr-3 align-top text-foreground">{STEP[r.step] ?? r.step}</td>
                        <td className="py-2 align-top text-muted-foreground">
                          {r.attempt} de 3 · {DAYS[r.attempt] ?? ''}
                          {r.mode === 'fallido' && <span className="block text-xs">no salió, se reintenta</span>}
                          {r.mode === 'enviado' && r.returned && <span className="block text-xs">volvió a entrar</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {!live && (
              <p className="text-xs text-muted-foreground">
                En prueba nada cuenta como enviado, así que la misma tienda puede salir varios días seguidos. Con el envío encendido, cada recordatorio sale una sola vez.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};
