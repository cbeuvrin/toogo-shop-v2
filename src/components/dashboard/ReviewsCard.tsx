// Reseñas al final de Mis Productos (todos los planes), en una sección que se
// abre y se cierra: encenderlas o apagarlas, el correo para calificar a quien
// compró, la sección de opiniones de la tienda en la portada, y aprobar u
// ocultar cada reseña u opinión (10 por página). Nada sale en la tienda hasta
// que se aprueba.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { timeAgo } from "@/lib/staff";
import { Stars } from "@/components/reviews/ProductReviews";
import {
  loadReviews, moderateReview, moderateStoreReview, saveReviewSettings, storeTagLabel, takeFocusReviews,
  type PanelReview, type PanelStoreReview, type ReviewStats, type ReviewStatus, type ReviewsOverview,
} from "@/lib/reviews";
import { PanelSection, Pager } from "./PanelSection";
import { pageSlice } from "@/lib/paging";
const TABS: { id: ReviewStatus; label: string; empty: string }[] = [
  { id: "pending", label: "Por aprobar", empty: "No tienes reseñas por aprobar." },
  { id: "approved", label: "Publicadas", empty: "Todavía no hay reseñas publicadas." },
  { id: "hidden", label: "Ocultas", empty: "No hay reseñas ocultas." },
];
// Con cuántas opiniones aprobadas sale la sección en la portada (igual que en la base).
const HOME_MIN = 3;

type Item =
  | (PanelReview & { kind: "product" })
  | (PanelStoreReview & { kind: "store" });

const fmtAvg = (n: number) => n.toFixed(1).replace(".", ",");

const statsOf = (list: { status: ReviewStatus; rating: number }[]): ReviewStats => {
  const approved = list.filter((x) => x.status === "approved");
  return {
    pending: list.filter((x) => x.status === "pending").length,
    approved: approved.length,
    hidden: list.filter((x) => x.status === "hidden").length,
    avg: approved.length ? Math.round((approved.reduce((a, x) => a + x.rating, 0) / approved.length) * 10) / 10 : null,
  };
};

const ReviewsCard = ({ tenantId }: { tenantId: string }) => {
  const { toast } = useToast();
  const [data, setData] = useState<ReviewsOverview | null>(null);
  const [tab, setTab] = useState<ReviewStatus>("pending");
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const reload = useCallback(() => {
    void loadReviews(tenantId).then((d) => {
      setData(d);
      // Sin pendientes, se abre en las publicadas.
      if (d && d.stats.pending + d.store_stats.pending === 0 && d.stats.approved + d.store_stats.approved > 0) {
        setTab((t) => (t === "pending" ? "approved" : t));
      }
    });
  }, [tenantId]);

  useEffect(() => {
    reload();
    // Toogi las encendió en el chat, o cambió algo en otra parte del panel.
    const again = () => reload();
    window.addEventListener("toogo:data-updated", again);
    return () => window.removeEventListener("toogo:data-updated", again);
  }, [reload]);

  // «Ver reseñas» desde Toogi: abre la sección, baja hasta aquí y enseña las por aprobar.
  useEffect(() => {
    const focus = () => {
      setOpen(true);
      setTab("pending");
      setPage(1);
      window.setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    };
    if (data && takeFocusReviews()) focus();
    window.addEventListener("toogo:focus-reviews", focus);
    return () => window.removeEventListener("toogo:focus-reviews", focus);
  }, [data]);

  if (!data) return null;

  const save = async (enabled: boolean | null, email: boolean | null, home: boolean | null = null) => {
    setSaving(true);
    try {
      const next = await saveReviewSettings(tenantId, enabled, email, home);
      setData(next);
      toast({
        title: "Listo",
        description: enabled === true ? "Las reseñas están encendidas. Tú apruebas cada una antes de que salga."
          : enabled === false ? "Las reseñas están apagadas: ya no se ven en tu tienda."
            : home === true ? "Las opiniones de tu tienda salen en la portada cuando tengas 3 aprobadas."
              : home === false ? "Las opiniones de tu tienda ya no salen en la portada."
                : email ? "A quien compre le llegará un correo para calificar." : "Ya no mandamos el correo para calificar.",
      });
    } catch (e) {
      toast({ title: "No se pudo", description: (e as Error).message || "Intenta de nuevo en un momento.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const act = async (r: Item, action: "approve" | "hide" | "delete") => {
    const what = r.kind === "store" ? "la opinión" : "la reseña";
    if (action === "delete" && !window.confirm(`¿Borrar ${what} de ${r.name}? No se puede deshacer.`)) return;
    setBusy(r.id);
    try {
      const ok = r.kind === "store" ? await moderateStoreReview(r.id, action) : await moderateReview(r.id, action);
      if (!ok) throw new Error("");
      const status = (action === "approve" ? "approved" : "hidden") as ReviewStatus;
      const update = <T extends { id: string; status: ReviewStatus }>(list: T[]) => (action === "delete"
        ? list.filter((x) => x.id !== r.id)
        : list.map((x) => (x.id === r.id ? { ...x, status } : x)));
      if (r.kind === "store") {
        const store_items = update(data.store_items);
        setData({ ...data, store_items, store_stats: statsOf(store_items) });
      } else {
        const items = update(data.items);
        setData({ ...data, items, stats: statsOf(items) });
      }
      if (action === "approve") {
        toast({
          title: "Publicada",
          description: r.kind === "store" ? `La opinión de ${r.name} ya cuenta para tu portada.` : `La reseña de ${r.name} ya se ve en tu tienda.`,
        });
      }
    } catch (e) {
      toast({ title: "No se pudo", description: (e as Error).message || "Intenta de nuevo en un momento.", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const toggle = data.can_edit && (
    <div className="flex items-center gap-2">
      <Label htmlFor="reviews-on" className="text-sm font-normal text-muted-foreground">{data.enabled ? "Encendidas" : "Apagadas"}</Label>
      <Switch id="reviews-on" checked={data.enabled} disabled={saving} onCheckedChange={(v) => void save(v, null)} />
    </div>
  );

  if (!data.enabled) {
    // Las enciende el dueño o un Administrador; al resto del equipo no se le muestra.
    if (!data.can_edit) return null;
    return (
      <PanelSection ref={ref} title="Reseñas" summary="Apagadas." open={open} onOpenChange={setOpen}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Si las enciendes, tus clientes califican tus productos con estrellas desde la tienda, y a quien te compra le
            llega un correo para opinar de lo que compró y de cómo lo atendiste. Tú apruebas cada una antes de que salga.
          </p>
          {toggle}
        </div>
      </PanelSection>
    );
  }

  const ps = data.stats;
  const ss = data.store_stats;
  const parts = [
    ps.approved > 0 && ps.avg != null ? `Productos: ${ps.approved} ${ps.approved === 1 ? "publicada" : "publicadas"}, promedio ${fmtAvg(ps.avg)}` : "",
    ss.approved > 0 && ss.avg != null ? `Tienda: ${ss.approved} ${ss.approved === 1 ? "opinión" : "opiniones"}, promedio ${fmtAvg(ss.avg)}` : "",
  ].filter(Boolean);
  const pending = ps.pending + ss.pending;
  const summary = parts.length ? parts.join(". ") : "Salen en tu tienda cuando las apruebas";

  const items: Item[] = [
    ...data.items.map((x) => ({ ...x, kind: "product" as const })),
    ...data.store_items.map((x) => ({ ...x, kind: "store" as const })),
  ].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const list = items.filter((r) => r.status === tab);
  const { items: shown, page: currentPage } = pageSlice(list, page);
  const current = TABS.find((t) => t.id === tab)!;
  const count = (s: ReviewStatus) => ps[s] + ss[s];
  const homeNote = ss.approved >= HOME_MIN
    ? `Ahora sale tu promedio (${fmtAvg(ss.avg ?? 0)} de 5 con ${ss.approved} opiniones) y las 3 más recientes con 4 o 5 estrellas y comentario, antes del pie de página.`
    : `Sale tu promedio y las 3 más recientes con 4 o 5 estrellas y comentario, antes del pie de página, cuando tengas ${HOME_MIN} opiniones de la tienda aprobadas (llevas ${ss.approved}).`;

  return (
    <PanelSection
      ref={ref}
      title="Reseñas"
      badge={pending > 0 ? `${pending} por aprobar` : undefined}
      summary={`${summary}.`}
      open={open}
      onOpenChange={setOpen}
    >
        {toggle && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Tus clientes califican tus productos y tu tienda.</p>
            {toggle}
          </div>
        )}

        {data.can_edit && (
          <div className="flex items-start gap-3 rounded-lg bg-muted/40 p-3">
            <Switch id="reviews-email" checked={data.email} disabled={saving} onCheckedChange={(v) => void save(null, v)} className="mt-0.5" />
            <Label htmlFor="reviews-email" className="font-normal leading-snug">
              Pedir reseña por correo a quien compró
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Le llega 5 días después de que su pedido queda pagado (1 día después si lo marcas como entregado) y pregunta
                por la tienda y por lo que compró.
                {data.sent_30d > 0 ? ` En los últimos 30 días salieron ${data.sent_30d}.` : ""}
              </span>
            </Label>
          </div>
        )}

        {data.can_edit && (
          <div className="flex items-start gap-3 rounded-lg bg-muted/40 p-3">
            <Switch id="reviews-home" checked={data.home} disabled={saving} onCheckedChange={(v) => void save(null, null, v)} className="mt-0.5" />
            <Label htmlFor="reviews-home" className="font-normal leading-snug">
              Mostrar opiniones de la tienda en la portada
              <span className="mt-0.5 block text-xs text-muted-foreground">{homeNote}</span>
            </Label>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Reseñas">
          {TABS.map((t) => {
            const n = count(t.id);
            const on = t.id === tab;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => { setTab(t.id); setPage(1); }}
                className={`rounded-full px-3 py-1 text-xs transition ${on ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground"}`}
              >
                {t.label}{n > 0 ? ` (${n})` : ""}
              </button>
            );
          })}
        </div>

        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">{current.empty}</p>
        ) : (
          <ul className="divide-y">
            {shown.map((r) => (
              <li key={`${r.kind}-${r.id}`} className="flex gap-3 py-3">
                {r.image
                  ? <img src={r.image} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />
                  : <div className="h-12 w-12 shrink-0 rounded-md bg-muted" />}
                <div className="min-w-0 flex-1">
                  {r.kind === "store" ? (
                    <p className="truncate text-xs">
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">Sobre la tienda</span>
                      {r.product && <span className="text-muted-foreground"> · pedido de {r.product}</span>}
                    </p>
                  ) : (
                    <p className="truncate text-xs text-muted-foreground">{r.product}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <Stars value={r.rating} size={14} />
                    <span className="text-sm font-medium">{r.name}</span>
                    {r.kind === "store"
                      ? <span className="text-xs text-green-700">Compró en tu tienda</span>
                      : r.verified && <span className="text-xs text-green-700">Compró este producto</span>}
                    <span className="text-xs text-muted-foreground">{timeAgo(r.updated_at)}</span>
                  </div>
                  {r.comment
                    ? <p className="mt-1 whitespace-pre-line text-sm">{r.comment}</p>
                    : <p className="mt-1 text-sm italic text-muted-foreground">Sin comentario</p>}
                  {r.kind === "store" && r.tags.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">Destacó: {r.tags.map(storeTagLabel).join(" · ")}</p>
                  )}
                  <p className="mt-1 truncate text-xs text-muted-foreground">{r.email}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.status !== "approved" && (
                      <Button size="sm" onClick={() => void act(r, "approve")} disabled={busy === r.id}>
                        {r.status === "hidden" ? "Publicar" : "Aprobar"}
                      </Button>
                    )}
                    {r.status !== "hidden" && (
                      <Button size="sm" variant="outline" onClick={() => void act(r, "hide")} disabled={busy === r.id}>Ocultar</Button>
                    )}
                    {r.status === "hidden" && (
                      <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => void act(r, "delete")} disabled={busy === r.id}>Borrar</Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pager page={currentPage} total={list.length} onChange={setPage} label="Páginas de reseñas" />
    </PanelSection>
  );
};

export default ReviewsCard;
