/**
 * domain-purchase
 *
 * Comprar solo el dominio desde «Mis dominios» (tiendas con plan de pago).
 *
 *  action 'quote': ¿está libre? y su precio (el mismo que se cobra junto con el plan).
 *  action 'pay':   cobra con tarjeta (Mercado Pago Bricks, como las renovaciones)
 *                  y, con el pago aprobado, registra el dominio (domainOrder.ts).
 *
 * Solo el dueño de ESA tienda o un empleado administrador. El precio y la
 * disponibilidad se vuelven a revisar aquí al cobrar: nunca se confía en lo que
 * manda el navegador. Una tienda con dominio no compra otro desde aquí.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
import { MercadoPagoConfig, Payment } from "npm:mercadopago@2.0.15";
import { cleanDomain, fulfillDomainOrder } from "../_shared/domainOrder.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const PAID_PLANS = new Set(["basic", "premium", "pro"]);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => null);
    const action = body?.action;
    const tenantId = body?.tenantId;
    if ((action !== "quote" && action !== "pay") || typeof tenantId !== "string") {
      return json({ error: "Faltan datos." }, 400);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Inicia sesión de nuevo." }, 401);
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabase = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const anon = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { persistSession: false }, global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await anon.auth.getUser();
    if (!user) return json({ error: "Inicia sesión de nuevo." }, 401);

    // Solo el dueño de ESTA tienda o un empleado administrador.
    const { data: tenant } = await supabase
      .from("tenants").select("id, owner_user_id, plan").eq("id", tenantId).maybeSingle();
    if (!tenant) return json({ error: "No encontramos la tienda." }, 404);
    let allowed = tenant.owner_user_id === user.id;
    if (!allowed) {
      const { data: role } = await supabase.from("user_roles").select("role")
        .eq("user_id", user.id).eq("tenant_id", tenantId).eq("role", "tenant_admin").maybeSingle();
      allowed = !!role;
    }
    if (!allowed) {
      const { data: staffRole } = await supabase.rpc("staff_member_role", { _user_id: user.id, _tenant_id: tenantId });
      allowed = staffRole === "admin";
    }
    if (!allowed) return json({ error: "No tienes permiso en esta tienda." }, 403);

    if (!PAID_PLANS.has(tenant.plan)) {
      return json({ error: "Tu propio dominio viene con el plan Basic.", code: "NEEDS_PLAN" }, 403);
    }

    // Ya tiene dominio (o uno en camino): no se compra otro desde aquí.
    const { data: current } = await supabase
      .from("domain_purchases").select("domain")
      .eq("tenant_id", tenantId).in("status", ["processing", "pending", "active", "dns_pending"])
      .limit(1).maybeSingle();
    if (current) return json({ error: `Tu tienda ya tiene el dominio ${current.domain}.`, code: "HAS_DOMAIN" }, 409);
    const { data: inReview } = await supabase
      .from("platform_orders").select("id, metadata")
      .eq("tenant_id", tenantId).eq("order_type", "domain").eq("status", "pending").not("payment_ref", "is", null)
      .limit(1).maybeSingle();
    if (inReview) {
      return json({ error: `Tu pago del dominio ${inReview.metadata?.domain ?? ""} está en revisión. Te avisamos al aprobarse.`, code: "IN_REVIEW" }, 409);
    }

    const domain = cleanDomain(body?.domain);
    if (!domain) {
      return json({ error: "Escribe un dominio como mitienda.com (termina en .com, .mx, .com.mx, .store, .shop…)." }, 400);
    }

    // Disponibilidad y precio (los mismos que al comprarlo junto con el plan).
    const { data: check, error: checkError } = await supabase.functions.invoke("openprovider-domains", {
      body: { action: "check-availability", domain },
    });
    if (checkError || check?.status !== "success") {
      return json({ error: "No pudimos revisar el dominio. Intenta de nuevo en un momento." }, 502);
    }
    const price = Math.round(Number(check.price_mxn) || 0);
    const available = check.available === true && price > 0;

    if (action === "quote") return json({ domain, available, price_mxn: available ? price : null });

    // ---------- pay ----------
    const paymentData = body?.paymentData;
    if (!paymentData?.token) return json({ error: "Faltan los datos de la tarjeta." }, 400);
    if (!available) return json({ error: `${domain} ya no está libre. Prueba otro.`, code: "NOT_AVAILABLE" }, 409);

    const { data: order, error: orderError } = await supabase
      .from("platform_orders")
      .insert({
        tenant_id: tenantId, user_id: user.id, order_type: "domain",
        total_mxn: price, total_usd: Number((price / 20).toFixed(2)),
        payment_provider: "mercadopago", status: "pending",
        metadata: { domain, created_via: "mis-dominios" },
      })
      .select("id").single();
    if (orderError || !order) throw new Error(`No se pudo crear el pedido: ${orderError?.message}`);

    const mpAccessToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");
    if (!mpAccessToken) throw new Error("MERCADOPAGO_ACCESS_TOKEN not configured");
    const paymentClient = new Payment(new MercadoPagoConfig({ accessToken: mpAccessToken }));

    let mp: any;
    try {
      mp = await paymentClient.create({
        body: {
          transaction_amount: price,
          token: paymentData.token,
          description: `Dominio ${domain} por 1 año`,
          payment_method_id: paymentData.payment_method_id,
          installments: paymentData.installments || 1,
          ...(paymentData.issuer_id && { issuer_id: paymentData.issuer_id }),
          payer: {
            email: user.email,
            first_name: paymentData.payer?.first_name || undefined,
            last_name: paymentData.payer?.last_name || undefined,
          },
          external_reference: `domain-${order.id}`,
          metadata: { type: "domain_purchase", order_id: order.id, domain, tenant_id: tenantId },
        },
        requestOptions: { idempotencyKey: `domain_${order.id}` },
      });
    } catch (err: any) {
      console.error("[domain-purchase] MP error:", err?.message || err);
      await supabase.from("platform_orders")
        .update({ status: "failed", metadata: { domain, created_via: "mis-dominios", error: String(err?.message || err).slice(0, 300) }, updated_at: new Date().toISOString() })
        .eq("id", order.id);
      return json({ error: "No se pudo cobrar. Revisa los datos de tu tarjeta e intenta de nuevo." }, 400);
    }

    console.log(`[domain-purchase] ${domain} · pago ${mp.id} · ${mp.status}`);

    if (mp.status === "approved") {
      const r = await fulfillDomainOrder(supabase, order.id, {
        id: mp.id, amount: mp.transaction_amount, currency: mp.currency_id, tenantId,
      });
      return json({ status: "approved", domain, registered: r.ok });
    }
    if (mp.status === "in_process" || mp.status === "pending" || mp.status === "authorized") {
      // Queda en revisión: el webhook registra el dominio cuando se apruebe.
      await supabase.from("platform_orders")
        .update({ payment_ref: String(mp.id), metadata: { domain, created_via: "mis-dominios", payment_status: mp.status }, updated_at: new Date().toISOString() })
        .eq("id", order.id).eq("status", "pending");
      return json({ status: "in_process", domain });
    }
    await supabase.from("platform_orders")
      .update({ status: "failed", payment_ref: String(mp.id), metadata: { domain, created_via: "mis-dominios", payment_status: mp.status, status_detail: mp.status_detail }, updated_at: new Date().toISOString() })
      .eq("id", order.id);
    return json({ status: "rejected", domain, status_detail: mp.status_detail });
  } catch (err: any) {
    console.error("[domain-purchase] Error:", err);
    return json({ error: "Algo falló de nuestro lado. Intenta de nuevo en un momento." }, 500);
  }
});
