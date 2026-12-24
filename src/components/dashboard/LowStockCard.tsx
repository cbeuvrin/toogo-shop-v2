// Aviso de inventario bajo arriba de la lista de productos (planes Basic y
// Premium): qué se está acabando, el límite y el correo. En gratis, si algo se
// está acabando, una línea con «Ver planes».
import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { saveLowStock, stockLabel, type LowStockOverview } from "@/lib/lowStock";

const SHOW = 5;

interface Props {
  tenantId: string;
  data: LowStockOverview;
  onChange: (d: LowStockOverview) => void;
  onEdit: (productId: string) => void;
  onShowAll: () => void;
  onUpgrade?: () => void;
}

const LowStockCard = ({ tenantId, data, onChange, onEdit, onShowAll, onUpgrade }: Props) => {
  const { toast } = useToast();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [threshold, setThreshold] = useState(String(data.threshold));
  const [email, setEmail] = useState(data.email);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setThreshold(String(data.threshold));
    setEmail(data.email);
  }, [data.threshold, data.email]);

  const pieces = (n: number) => `${n} ${n === 1 ? "pieza" : "piezas"}`;

  if (!data.paid) {
    if (data.count === 0) return null;
    return (
      <Card>
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            {data.count === 1 ? "1 producto tiene" : `${data.count} productos tienen`} {pieces(data.threshold)} o menos.
            Con el plan Basic te avisamos aquí, por correo y con Toogi antes de que se acaben.
          </p>
          {onUpgrade && <Button variant="outline" size="sm" className="shrink-0" onClick={onUpgrade}>Ver planes</Button>}
        </CardContent>
      </Card>
    );
  }

  const save = async () => {
    const n = Number(threshold);
    if (!Number.isInteger(n) || n < 0 || n > 999) {
      toast({ title: "No se pudo", description: "Escribe un número del 0 al 999.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const next = await saveLowStock(tenantId, n, data.can_email ? email : undefined);
      onChange(next);
      setSettingsOpen(false);
      toast({ title: "Listo", description: `Te avisamos cuando queden ${pieces(n)} o menos.` });
    } catch (e) {
      toast({ title: "No se pudo", description: (e as Error).message || "Intenta de nuevo en un momento.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const settings = settingsOpen && (
    <div className="space-y-4 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Label htmlFor="low-stock-threshold" className="font-normal">Avisarme cuando queden</Label>
        <Input
          id="low-stock-threshold"
          type="number"
          inputMode="numeric"
          min={0}
          max={999}
          value={threshold}
          onChange={(e) => setThreshold(e.target.value)}
          className="h-9 w-20"
        />
        <span>piezas o menos</span>
      </div>
      {data.can_email && (
        <div className="flex items-center gap-3">
          <Switch id="low-stock-email" checked={email} onCheckedChange={setEmail} />
          <Label htmlFor="low-stock-email" className="font-normal">Mandarme un correo (máximo uno al día)</Label>
        </div>
      )}
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={saving}>{saving ? "Guardando…" : "Guardar"}</Button>
        <Button size="sm" variant="ghost" onClick={() => setSettingsOpen(false)} disabled={saving}>Cancelar</Button>
      </div>
    </div>
  );

  if (data.count === 0) {
    return (
      <Card>
        <CardContent className="space-y-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Avisos de inventario: te avisamos cuando a un producto le queden {pieces(data.threshold)} o menos.
            </p>
            {!settingsOpen && (
              <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setSettingsOpen(true)}>Cambiar</Button>
            )}
          </div>
          {settings}
        </CardContent>
      </Card>
    );
  }

  const low = data.count - data.out;
  const summary = [
    low > 0 ? `${low} por acabarse` : "",
    data.out > 0 ? `${data.out} ${data.out === 1 ? "agotado" : "agotados"}` : "",
  ].filter(Boolean).join(" · ");

  return (
    <Card className="border-amber-200">
      <CardContent className="space-y-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h4 className="font-semibold">Poco inventario</h4>
            <p className="text-sm text-muted-foreground">
              {summary}. Te avisamos cuando quedan {pieces(data.threshold)} o menos
              {data.email ? ", también por correo." : "."}
            </p>
          </div>
          {!settingsOpen && (
            <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>Ajustes</Button>
          )}
        </div>

        <ul className="divide-y">
          {data.items.slice(0, SHOW).map((i) => (
            <li key={i.variation_id ?? i.product_id} className="flex items-center gap-3 py-2">
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md bg-muted">
                {i.image && <img src={i.image} alt="" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{i.title}</p>
                {i.variant && <p className="truncate text-xs text-muted-foreground">{i.variant}</p>}
              </div>
              <span className={`shrink-0 text-xs font-medium sm:text-sm ${i.stock <= 0 ? "text-red-600" : ""}`}>{stockLabel(i.stock)}</span>
              <Button variant="ghost" size="sm" className="h-8 shrink-0 px-2" onClick={() => onEdit(i.product_id)}>Editar</Button>
            </li>
          ))}
        </ul>
        {data.count > SHOW && (
          <Button variant="link" size="sm" className="h-auto p-0" onClick={onShowAll}>
            Ver {data.count > data.items.length ? "la lista" : `los ${data.count}`} en la tabla
          </Button>
        )}
        {settings}
      </CardContent>
    </Card>
  );
};

export default LowStockCard;
