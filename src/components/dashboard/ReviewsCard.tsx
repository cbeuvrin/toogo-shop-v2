// Reseñas arriba de Mis Productos (todos los planes): encenderlas o apagarlas,
// el correo para calificar a quien compró, y aprobar u ocultar cada reseña.
// Nada sale en la tienda hasta que se aprueba.
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { timeAgo } from "@/lib/staff";
import { Stars } from "@/components/reviews/ProductReviews";
import {
  loadReviews, moderateReview, saveReviewSettings, takeFocusReviews,
  type PanelReview, type ReviewStatus, type ReviewsOverview,
} from "@/lib/reviews";

const SHOW = 5;
const TABS: { id: ReviewStatus; label: string; empty: string }[] = [
  { id: "pending", label: "Por aprobar", empty: "No tienes reseñas por aprobar." },
  { id: "approved", label: "Publicadas", empty: "Todavía no hay reseñas publicadas." },
  { id: "hidden", label: "Ocultas", empty: "No hay reseñas ocultas." },
];

const fmtAvg = (n: number) => n.toFixed(1).replace(".", ",");

const ReviewsCard = ({ tenantId }: { tenantId: string }) => {
  const { toast } = useToast();
  const [data, setData] = useState<ReviewsOverview | null>(null);
  const [tab, setTab] = useState<ReviewStatus>("pending");
  const [all, setAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const reload = useCallback(() => {
    void loadReviews(tenantId).then((d) => {
      setData(d);
      // Sin pendientes, se abre en las publicadas.
      if (d && d.stats.pending === 0 && d.stats.approved > 0) setTab((t) => (t === "pending" ? "approved" : t));
    });
  }, [tenantId]);

  useEffect(() => {
    reload();
    // Toogi las encendió en el chat, o cambió algo en otra parte del panel.
    const again = () => reload();
    window.addEventListener("toogo:data-updated", again);
    return () => window.removeEventListener("toogo:data-updated", again);
  }, [reload]);

  // «Ver reseñas» desde Toogi: baja hasta aquí y abre las por aprobar.
  useEffect(() => {
    const focus = () => {
      setTab("pending");
      window.setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    };
    if (data && takeFocusReviews()) focus();
    window.addEventListener("toogo:focus-reviews", focus);
    return () => window.removeEventListener("toogo:focus-reviews", focus);
  }, [data]);

  if (!data) return null;

  const save = async (enabled: boolean | null, email: boolean | null) => {
    setSaving(true);
    try {
      const next = await saveReviewSettings(tenantId, enabled, email);
      setData(next);
      toast({
        title: "Listo",
        description: enabled === true ? "Las reseñas están encendidas. Tú apruebas cada una antes de que salga."
          : enabled === false ? "Las reseñas están apagadas: ya no se ven en tu tienda."
            : email ? "A quien compre le llegará un correo para calificar." : "Ya no mandamos el correo para calificar.",
      });
    } catch (e) {
      toast({ title: "No se pudo", description: (e as Error).message || "Intenta de nuevo en un momento.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const act = async (r: PanelReview, action: "approve" | "hide" | "delete") => {
    if (action === "delete" && !window.confirm(`¿Borrar la reseña de ${r.name}? No se puede deshacer.`)) return;
    setBusy(r.id);
    try {
      const ok = await moderateReview(r.id, action);
      if (!ok) throw new Error("");
      const items = action === "delete"
        ? data.items.filter((x) => x.id !== r.id)
        : data.items.map((x) => (x.id === r.id ? { ...x, status: (action === "approve" ? "approved" : "hidden") as ReviewStatus } : x));
      const count = (s: ReviewStatus) => items.filter((x) => x.status === s).length;
      const approved = items.filter((x) => x.status === "approved");
      setData({
        ...data, items,
        stats: {
          pending: count("pending"), approved: count("approved"), hidden: count("hidden"),
          avg: approved.length ? Math.round((approved.reduce((a, x) => a + x.rating, 0) / approved.length) * 10) / 10 : null,
        },
      });
      if (action === "approve") toast({ title: "Publicada", description: `La reseña de ${r.name} ya se ve en tu tienda.` });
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
      <Card ref={ref} className="scroll-mt-4">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 className="font-semibold">Reseñas</h4>
            <p className="text-sm text-muted-foreground">
              Si las enciendes, tus clientes califican tus productos con estrellas desde la tienda y a quien te compra le
              llega un correo para opinar. Tú apruebas cada reseña antes de que salga.
            </p>
          </div>
          {toggle}
        </CardContent>
      </Card>
    );
  }

  const { stats } = data;
  const summary = stats.approved > 0 && stats.avg != null
    ? `${stats.approved} ${stats.approved === 1 ? "publicada" : "publicadas"}, promedio ${fmtAvg(stats.avg)} de 5`
    : "Salen en la página de cada producto cuando las apruebas";
  const list = data.items.filter((r) => r.status === tab);
  const shown = all ? list : list.slice(0, SHOW);
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <Card ref={ref} className="scroll-mt-4">
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="font-semibold">Reseñas</h4>
            <p className="text-sm text-muted-foreground">
              {summary}.{stats.pending > 0 ? ` ${stats.pending} por aprobar.` : ""}
            </p>
          </div>
          {toggle}
        </div>

        {data.can_edit && (
          <div className="flex items-start gap-3 rounded-lg bg-muted/40 p-3">
            <Switch id="reviews-email" checked={data.email} disabled={saving} onCheckedChange={(v) => void save(null, v)} className="mt-0.5" />
            <Label htmlFor="reviews-email" className="font-normal leading-snug">
              Pedir reseña por correo a quien compró
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Le llega 5 días después de que su pedido queda pagado (1 día después si lo marcas como entregado).
                {data.sent_30d > 0 ? ` En los últimos 30 días salieron ${data.sent_30d}.` : ""}
              </span>
            </Label>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Reseñas">
          {TABS.map((t) => {
            const n = stats[t.id];
            const on = t.id === tab;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => { setTab(t.id); setAll(false); }}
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
              <li key={r.id} className="flex gap-3 py-3">
                {r.image
                  ? <img src={r.image} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />
                  : <div className="h-12 w-12 shrink-0 rounded-md bg-muted" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-muted-foreground">{r.product}</p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <Stars value={r.rating} size={14} />
                    <span className="text-sm font-medium">{r.name}</span>
                    {r.verified && <span className="text-xs text-green-700">Compró este producto</span>}
                    <span className="text-xs text-muted-foreground">{timeAgo(r.updated_at)}</span>
                  </div>
                  {r.comment
                    ? <p className="mt-1 whitespace-pre-line text-sm">{r.comment}</p>
                    : <p className="mt-1 text-sm italic text-muted-foreground">Sin comentario</p>}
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
        {!all && list.length > SHOW && (
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setAll(true)}>Ver todas ({list.length})</Button>
        )}
      </CardContent>
    </Card>
  );
};

export default ReviewsCard;
