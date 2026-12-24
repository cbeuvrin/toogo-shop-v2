// Historial de actividad del equipo: lo que hizo cada empleado en la tienda
// (productos, pedidos, diseño, cupones, envíos, usuarios). Lo anota la base;
// aquí solo se lee. Solo el dueño lo ve (la base no se lo da a nadie más).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ACTIVITY_PAGE, activityRoleLabel, loadStaffActivity, type ActivityEntry } from "@/lib/staff";
import { groupActivity, shortTitle, type ActivityItem } from "@/lib/staffActivity";

const ALL = "__todos__";
const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const today = dayKey(now.toISOString());
  const yesterday = dayKey(new Date(now.getTime() - 86400_000).toISOString());
  const k = dayKey(iso);
  if (k === today) return "Hoy";
  if (k === yesterday) return "Ayer";
  const text = d.toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });

const itemTime = (it: ActivityItem) => (it.kind === "one" ? it.entry.updated_at : it.entries[0].updated_at);
const itemEntry = (it: ActivityItem) => (it.kind === "one" ? it.entry : it.entries[0]);

interface Props {
  tenantId: string;
  /** Correos del equipo para el filtro. */
  memberEmails: string[];
  currentUserId?: string;
  ownerEmail?: string;
  /** Cambia cuando el dueño invita, quita o cambia un rol, para volver a cargar. */
  refreshKey: number;
}

const DashboardStaffActivity = ({ tenantId, memberEmails, currentUserId, ownerEmail, refreshKey }: Props) => {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState(ALL);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setError(false);
    try {
      const rows = await loadStaffActivity(tenantId, { email: filter === ALL ? undefined : filter });
      setEntries(rows);
      setMore(rows.length === ACTIVITY_PAGE);
    } catch (e) {
      console.warn("[historial]", (e as Error).message);
      setError(true);
    }
  }, [tenantId, filter]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const loadMore = async () => {
    if (!entries || loadingMore) return;
    setLoadingMore(true);
    try {
      const rows = await loadStaffActivity(tenantId, { email: filter === ALL ? undefined : filter, offset: entries.length });
      const seen = new Set(entries.map((e) => e.id));
      setEntries([...entries, ...rows.filter((r) => !seen.has(r.id))]);
      setMore(rows.length === ACTIVITY_PAGE);
    } catch {
      setError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const days = useMemo(() => {
    const out: { key: string; label: string; items: ActivityItem[] }[] = [];
    for (const it of groupActivity(entries ?? [])) {
      const t = itemTime(it);
      const k = dayKey(t);
      if (out[out.length - 1]?.key !== k) out.push({ key: k, label: dayLabel(t), items: [] });
      out[out.length - 1].items.push(it);
    }
    return out;
  }, [entries]);

  const filterOptions = useMemo(() => {
    const set = new Set<string>(memberEmails);
    (entries ?? []).forEach((e) => set.add(e.email));
    if (ownerEmail) set.delete(ownerEmail);
    return [...set].sort();
  }, [memberEmails, entries, ownerEmail]);

  const who = (e: ActivityEntry) => {
    const name = e.user_id && e.user_id === currentUserId ? "Tú" : e.email;
    const role = activityRoleLabel(e.role);
    return [name, name === "Tú" ? "" : role, e.via === "toogi" ? "con Toogi" : ""].filter(Boolean).join(" · ");
  };

  return (
    <Card>
      <CardHeader className="gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle className="text-lg">Actividad del equipo</CardTitle>
          <CardDescription>Lo que hace cada persona en tu tienda. Guardamos los últimos 90 días.</CardDescription>
        </div>
        <Select value={filter} onValueChange={(v) => { setFilter(v); setEntries(null); setOpen({}); }}>
          <SelectTrigger className="h-9 w-full sm:w-[220px]" aria-label="Ver la actividad de"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todo el equipo</SelectItem>
            {ownerEmail && <SelectItem value={ownerEmail}>Tú</SelectItem>}
            {filterOptions.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {error ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">No pude cargar la actividad.</p>
            <Button variant="outline" size="sm" onClick={load}>Intentar de nuevo</Button>
          </div>
        ) : entries === null ? (
          <div className="flex h-24 items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-b-2 border-primary" />
          </div>
        ) : entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {filter === ALL
              ? "Todavía no hay actividad. Aquí vas a ver lo que hace tu equipo: productos, pedidos, diseño, cupones y más."
              : "No hay actividad de esta persona en los últimos 90 días."}
          </p>
        ) : (
          <div className="space-y-6">
            {days.map((day) => (
              <section key={day.key}>
                <h3 className="mb-1 text-sm font-medium">{day.label}</h3>
                <ul className="divide-y">
                  {day.items.map((it) => {
                    const e = itemEntry(it);
                    const key = it.kind === "one" ? String(e.id) : it.key;
                    return (
                      <li key={key} className="flex gap-3 py-3">
                        <span className="w-[3.9rem] shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground sm:w-[4.5rem] sm:pt-px sm:text-sm">{timeOf(itemTime(it))}</span>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm">
                            {it.kind === "one" ? e.title : it.title}
                            {it.kind === "group" && (
                              <Button
                                variant="link"
                                className="ml-1 h-auto p-0 text-sm"
                                onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}
                              >
                                {open[key] ? "Ocultar" : "Ver cuáles"}
                              </Button>
                            )}
                          </p>
                          <p className="mt-0.5 break-words text-xs text-muted-foreground">{who(e)}</p>
                          {it.kind === "group" && open[key] && (
                            <ul className="mt-2 space-y-1 border-l pl-3">
                              {it.entries.map((g) => (
                                <li key={g.id} className="break-words text-xs text-muted-foreground">
                                  <span className="tabular-nums">{timeOf(g.updated_at)}</span> · {shortTitle(g)}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {more && (
              <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? "Cargando…" : "Ver más"}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default DashboardStaffActivity;
