// Comprar solo el dominio (plan de pago): buscar, ver precio y pagar con
// tarjeta sin salir del panel (Mercado Pago Bricks, como las renovaciones).
// Con el pago aprobado el servidor registra y conecta el dominio.
import { useEffect, useState } from "react";
import { Payment, initMercadoPago } from "@mercadopago/sdk-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle, Clock, Loader2, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/AuthProvider";
import { payDomain, quoteDomain, type DomainQuote } from "@/lib/domainPurchase";

type Step = "search" | "pay" | "done" | "review";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string;
  /** Al terminar (pagado): recargar la lista de dominios. */
  onDone: () => void;
}

const money = (n: number) => `$${n.toLocaleString("es-MX")} MXN`;

export const DomainPurchaseDialog = ({ open, onOpenChange, tenantId, onDone }: Props) => {
  const { user } = useAuth();
  const [step, setStep] = useState<Step>("search");
  const [input, setInput] = useState("");
  const [checking, setChecking] = useState(false);
  const [quote, setQuote] = useState<DomainQuote | null>(null);
  const [error, setError] = useState("");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [formReady, setFormReady] = useState(false);
  const [paying, setPaying] = useState(false);
  const [brickKey, setBrickKey] = useState(0);
  const [registered, setRegistered] = useState(true);

  useEffect(() => {
    if (!open) return;
    setStep("search"); setQuote(null); setError(""); setPaying(false); setFormReady(false);
  }, [open]);

  // La llave pública de Mercado Pago, solo al llegar al pago.
  useEffect(() => {
    if (step !== "pay" || publicKey) return;
    let alive = true;
    void supabase.functions.invoke("manage-membership-settings", { body: { action: "get_public_payment_config" } })
      .then(({ data }) => {
        const key = data?.mercadopago?.public_key;
        if (!alive) return;
        if (!key) { setError("El pago con tarjeta no está disponible ahora. Intenta más tarde."); return; }
        initMercadoPago(key, { locale: "es-MX", advancedFraudPrevention: false });
        setPublicKey(key);
      });
    return () => { alive = false; };
  }, [step, publicKey]);

  const check = async () => {
    if (!input.trim() || checking) return;
    setChecking(true); setError(""); setQuote(null);
    try {
      setQuote(await quoteDomain(tenantId, input));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  };

  const pay = async ({ formData }: { formData: { token: string; payment_method_id: string; issuer_id?: string; installments?: number } }) => {
    if (!quote?.available) return;
    setPaying(true); setError("");
    try {
      const r = await payDomain(tenantId, quote.domain, {
        token: formData.token,
        payment_method_id: formData.payment_method_id,
        issuer_id: formData.issuer_id,
        installments: formData.installments || 1,
        payer: { first_name: user?.user_metadata?.first_name || "", last_name: user?.user_metadata?.last_name || "" },
      });
      if (r.status === "approved") {
        setRegistered(r.registered);
        setStep("done");
        onDone();
      } else if (r.status === "in_process") {
        setStep("review");
        onDone();
      } else {
        setError("Tu tarjeta no pasó. Revisa los datos o prueba con otra.");
        setFormReady(false); setBrickKey((k) => k + 1);
      }
    } catch (e) {
      setError((e as Error).message);
      setFormReady(false); setBrickKey((k) => k + 1);
    } finally {
      setPaying(false);
    }
  };

  const close = (next: boolean) => { if (!paying) onOpenChange(next); };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Comprar dominio</DialogTitle>
          <DialogDescription>
            {step === "pay" && quote?.price_mxn ? `${quote.domain} · ${money(quote.price_mxn)} por 1 año` : "Tu tienda con su propio nombre, como mitienda.com."}
          </DialogDescription>
        </DialogHeader>

        {step === "search" && (
          <div className="space-y-4">
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void check(); }}>
              <Label htmlFor="domain-buy">Dominio que quieres</Label>
              <div className="flex gap-2">
                <Input
                  id="domain-buy" value={input} autoFocus autoComplete="off" placeholder="mitienda.com"
                  onChange={(e) => { setInput(e.target.value); setQuote(null); setError(""); }}
                />
                <Button type="submit" disabled={!input.trim() || checking}>
                  {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Revisar"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Termina en .com, .mx, .com.mx, .store, .shop y otras.</p>
            </form>

            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

            {quote && !quote.available && (
              <p className="rounded-lg border p-3 text-sm">
                <span className="font-medium">{quote.domain}</span> ya está ocupado. Prueba con otro nombre o con otra terminación.
              </p>
            )}

            {quote?.available && quote.price_mxn && (
              <div className="space-y-3 rounded-lg border border-green-200 bg-green-50 p-4">
                <p className="text-sm text-green-900">
                  <span className="font-semibold">{quote.domain}</span> está libre.
                </p>
                <p className="text-sm text-green-900">
                  {money(quote.price_mxn)} por 1 año. Lo conectamos a tu tienda en automático.
                </p>
                <Button className="w-full" onClick={() => { setError(""); setStep("pay"); }}>
                  Pagar {money(quote.price_mxn)}
                </Button>
              </div>
            )}
          </div>
        )}

        {step === "pay" && quote?.price_mxn && (
          <div className="space-y-4">
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {!publicKey && !error && (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando el pago…
              </div>
            )}
            {publicKey && (
              <>
                <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Lock className="h-3 w-3" /> Pago seguro con Mercado Pago
                </div>
                {!formReady && (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Cargando formulario…
                  </div>
                )}
                <div className={`min-h-[300px] transition-opacity ${formReady ? "opacity-100" : "opacity-0"}`}>
                  <Payment
                    key={brickKey}
                    initialization={{
                      amount: quote.price_mxn,
                      payer: { email: user?.email || "" },
                    }}
                    customization={{
                      paymentMethods: { creditCard: "all", debitCard: "all" },
                      visual: { style: { theme: "default" }, hideFormTitle: true },
                    }}
                    onSubmit={pay}
                    onReady={() => setFormReady(true)}
                    onError={(err: unknown) => console.error("[DomainPurchase] brick:", err)}
                  />
                </div>
                {paying && (
                  <div className="flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                    <Loader2 className="h-4 w-4 animate-spin" /> Cobrando y registrando tu dominio, no cierres la ventana…
                  </div>
                )}
              </>
            )}
            {!paying && (
              <Button variant="ghost" className="w-full" onClick={() => { setStep("search"); setError(""); }}>
                Buscar otro dominio
              </Button>
            )}
          </div>
        )}

        {step === "done" && (
          <div className="space-y-4 py-2 text-center">
            <CheckCircle className="mx-auto h-10 w-10 text-green-600" />
            <p className="font-semibold">{registered ? `${quote?.domain} ya es tuyo` : "Recibimos tu pago"}</p>
            <p className="text-sm text-muted-foreground">
              {registered
                ? "En unos minutos tu tienda abre con tu dominio. A veces tarda unas horas en verse en todos lados."
                : `Estamos terminando de registrar ${quote?.domain}. Si en unas horas no aparece aquí, escríbenos a soporte@toogo.store.`}
            </p>
            <Button className="w-full" onClick={() => onOpenChange(false)}>Listo</Button>
          </div>
        )}

        {step === "review" && (
          <div className="space-y-4 py-2 text-center">
            <Clock className="mx-auto h-10 w-10 text-amber-500" />
            <p className="font-semibold">Tu pago está en revisión</p>
            <p className="text-sm text-muted-foreground">
              Mercado Pago lo está revisando. En cuanto se apruebe, registramos {quote?.domain} y lo conectamos a tu tienda.
            </p>
            <Button className="w-full" onClick={() => onOpenChange(false)}>Entendido</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
