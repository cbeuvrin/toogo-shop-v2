// Comprar solo el dominio desde «Mis dominios» (plan de pago): función domain-purchase.
import { supabase } from "@/integrations/supabase/client";

export type DomainQuote = { domain: string; available: boolean; price_mxn: number | null };
export type DomainPayResult =
  | { status: "approved"; domain: string; registered: boolean }
  | { status: "in_process"; domain: string }
  | { status: "rejected"; domain: string; status_detail?: string };

export interface DomainCardData {
  token: string;
  payment_method_id: string;
  issuer_id?: string;
  installments?: number;
  payer?: { first_name?: string; last_name?: string };
}

/** El mensaje en español del servidor viaja en el cuerpo de la respuesta con error. */
async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("domain-purchase", { body });
  if (error) {
    let message = "Algo falló. Intenta de nuevo en un momento.";
    try {
      const parsed = await (error as { context?: Response }).context?.json?.();
      if (parsed?.error) message = parsed.error;
    } catch { /* sin cuerpo */ }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export const quoteDomain = (tenantId: string, domain: string) =>
  call<DomainQuote>({ action: "quote", tenantId, domain });

export const payDomain = (tenantId: string, domain: string, paymentData: DomainCardData) =>
  call<DomainPayResult>({ action: "pay", tenantId, domain, paymentData });
