// Carritos abandonados arriba de Órdenes (planes Basic y Premium): quién dejó
// su carrito, qué recordatorio le llegó y un botón para escribirle por
// WhatsApp. En gratis, si hubo esta semana, una línea con «Ver planes».
import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MessageCircle, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { timeAgo } from "@/lib/staff";
import {
  cartStatus, dismissCart, firstName, itemsSummary, loadCarts, markContacted, money, saveCartSettings, whatsappLink,
  type AbandonedCart, type CartsCoupon, type CartsOverview,
} from "@/lib/abandonedCarts";

const SHOW = 5;
const NONE = "none";

const openPanel = (section: string) => window.dispatchEvent(new CustomEvent("toogo:open-panel", { detail: section }));

const couponLabel = (c: CartsCoupon) =>
  `${c.code} · ${c.discount_type === "percentage" ? `${Number(c.discount_value)}%` : money(c.discount_value)}${c.all ? "" : " (algunos productos)"}`;

const people = (n: number) => (n === 1 ? "1 persona" : `${n} personas`);

const AbandonedCartsCard = ({ tenantId }: { tenantId: string }) => {
  const { toast } = useToast();
  const [data, setData] = useState<CartsOverview | null>(null);
  const [all, setAll] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [email, setEmail] = useState(true);
  const [coupon, setCoupon] = useState<string>(NONE);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let off = false;
    void loadCarts(tenantId).then((d) => { if (!off) setData(d); });
    return () => { off = true; };
  }, [tenantId]);

  useEffect(() => {
    if (!data) return;
    setEmail(data.email);
    setCoupon(data.coupon_id ?? NONE);
  }, [data]);

  if (!data) return null;

  if (!data.paid) {
    if (data.week.count === 0) return null;
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Esta semana {people(data.week.count)} {data.week.count === 1 ? "dejó su carrito" : "dejaron su carrito"} sin
            terminar la compra, por {money(data.week.total)}. Con el plan Basic les mandamos un recordatorio por correo y
            ves quiénes son para escribirles.
          </p>
          <Button variant="outline" size="sm" className="shrink-0" onClick={() => openPanel("mi-plan")}>Ver planes</Button>
        </CardContent>
      </Card>
    );
  }

  const save = async () => {
    setSaving(true);
    try {
      const next = await saveCartSettings(tenantId, email, coupon === NONE ? null : coupon);
      setData(next);
      setSettingsOpen(false);
      toast({ title: "Listo", description: email ? "Los recordatorios por correo están encendidos." : "Ya no mandamos recordatorios por correo." });
    } catch (e) {
      toast({ title: "No se pudo", description: (e as Error).message || "Intenta de nuevo en un momento.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const contact = (c: AbandonedCart) => {
    const link = whatsappLink(c, data.store);
    if (!link) return;
    window.open(link, "_blank", "noopener");
    void markContacted(c.id);
    setData({ ...data, items: data.items.map((x) => (x.id === c.id ? { ...x, contacted_at: x.contacted_at ?? new Date().toISOString() } : x)) });
  };

  const dismiss = async (c: AbandonedCart) => {
    const ok = await dismissCart(c.id);
    if (!ok) {
      toast({ title: "No se pudo", description: "Intenta de nuevo en un momento.", variant: "destructive" });
      return;
    }
    setData({ ...data, items: data.items.filter((x) => x.id !== c.id) });
  };

  const settings = settingsOpen && data.can_edit && (
    <div className="space-y-4 border-t pt-4">
      <div className="flex items-start gap-3">
        <Switch id="cart-email" checked={email} onCheckedChange={setEmail} className="mt-0.5" />
        <Label htmlFor="cart-email" className="font-normal leading-snug">
          Mandar recordatorios por correo al comprador (máximo dos: a la hora y al día siguiente)
        </Label>
      </div>
      <div className="space-y-2">
        <Label className="font-normal">Cupón en el segundo correo</Label>
        <Select value={coupon} onValueChange={setCoupon} disabled={!email}>
          <SelectTrigger className="h-9 w-full sm:w-72"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>Sin cupón</SelectItem>
            {data.coupons.map((c) => <SelectItem key={c.id} value={c.id}>{couponLabel(c)}</SelectItem>)}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Se aplica solo cuando regresan a su carrito. Los cupones se crean en{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => openPanel("cupones")}>Mi Perfil → Cupones</button>.
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={saving}>{saving ? "Guardando…" : "Guardar"}</Button>
        <Button size="sm" variant="ghost" onClick={() => setSettingsOpen(false)} disabled={saving}>Cancelar</Button>
      </div>
    </div>
  );

  const settingsButton = data.can_edit && !settingsOpen && (
    <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>Ajustes</Button>
  );

  if (data.items.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Carritos abandonados: si alguien escribe su correo en el pago y no termina la compra, aparece aquí
              {data.email ? " y le mandamos un recordatorio." : "."}
            </p>
            {data.can_edit && !settingsOpen && (
              <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setSettingsOpen(true)}>Cambiar</Button>
            )}
          </div>
          {settings}
        </CardContent>
      </Card>
    );
  }

  const open = data.items.filter((c) => c.status === "open");
  const list = [...open, ...data.items.filter((c) => c.status === "recovered")];
  const shown = all ? list : list.slice(0, SHOW);
  const summary = [
    open.length > 0 ? `${people(open.length)} sin terminar su compra en los últimos 30 días` : "",
    data.recovered.count > 0 ? `${data.recovered.count} ${data.recovered.count === 1 ? "recuperado" : "recuperados"} por ${money(data.recovered.total)}` : "",
  ].filter(Boolean).join(" · ");

  return (
    <Card>
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h4 className="font-semibold">Carritos abandonados</h4>
            <p className="text-sm text-muted-foreground">
              {summary}.{data.email ? " Les mandamos hasta dos recordatorios por correo." : ""}
            </p>
          </div>
          {settingsButton}
        </div>

        <ul className="divide-y">
          {shown.map((c) => {
            const wa = c.status === "open" ? whatsappLink(c, data.store) : null;
            const recovered = c.status === "recovered";
            return (
              <li key={c.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                      <p className="truncate text-sm font-medium">{c.name || firstName(c)}</p>
                      <span className="text-xs text-muted-foreground">{timeAgo(recovered && c.closed_at ? c.closed_at : c.updated_at)}</span>
                    </div>
                    <span className="shrink-0 text-sm font-medium">{money(c.subtotal)}</span>
                  </div>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{itemsSummary(c.items)}</p>
                  <p className={`text-xs ${recovered ? "text-green-700" : "text-muted-foreground"}`}>{cartStatus(c, data.email)}</p>
                </div>
                {!recovered && (
                  <div className="flex shrink-0 items-center gap-2">
                    {wa ? (
                      <Button size="sm" variant="outline" onClick={() => contact(c)}>
                        <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
                      </Button>
                    ) : (
                      <a href={`mailto:${c.email}`} className="text-xs text-muted-foreground underline underline-offset-2">{c.email}</a>
                    )}
                    <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Quitar de la lista" title="Quitar de la lista" onClick={() => dismiss(c)}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {list.length > SHOW && (
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setAll(!all)}>
            {all ? "Ver menos" : `Ver todos (${list.length})`}
          </Button>
        )}
        {settings}
      </CardContent>
    </Card>
  );
};

export default AbandonedCartsCard;
