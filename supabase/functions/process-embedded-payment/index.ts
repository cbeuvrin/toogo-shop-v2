import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { MercadoPagoConfig, Payment } from "npm:mercadopago@2.0.15";

interface EmbeddedPaymentRequest {
  domain: string;
  tenantName: string;
  planType: 'monthly' | 'semi_annual' | 'annual';
  domainOption?: 'keep' | 'buy' | 'transfer';
  authCode?: string;
  couponCode?: string;
  discountAmount?: number;
  appliedTo?: 'membership' | 'domain' | 'both';
  userInfo: {
    email: string;
    firstName: string;
    lastName: string;
  };
  paymentData: {
    token: string;
    payment_method_id: string;
    issuer_id?: string;
    transaction_amount: number;
    description: string;
    payer: {
      email: string;
      first_name: string;
      last_name: string;
    };
  };
}

// Utility function to round to 2 decimal places
const round2 = (n: number): number => Math.round(n * 100) / 100;

// Sitio público del dashboard (no SUPABASE_URL, que no sirve rutas de la app).
const SITE_URL = 'https://www.toogo.store';

// Meses por ciclo de cobro y su nombre visible.
const PERIOD_MONTHS: Record<string, number> = { monthly: 1, semi_annual: 6, annual: 12 };
const PLAN_LABEL: Record<string, string> = { monthly: 'Mensual', semi_annual: 'Semestral', annual: 'Anual' };

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const authHeader = req.headers.get('Authorization')!;
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);

    if (authError || !user) {
      throw new Error('User not authenticated');
    }

    const requestData: EmbeddedPaymentRequest = await req.json();
    console.log('Processing embedded payment:', requestData);

    // Get MercadoPago access token
    const mercadopagoToken = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
    if (!mercadopagoToken) {
      throw new Error('MercadoPago credentials not configured');
    }

    const tenantIdForUpgrade: string | undefined = (requestData as any).tenantId;

    // Verificar PROPIEDAD antes de cobrar: el usuario autenticado debe ser el dueño
    // del tenant. Sin esto, un usuario podía pasar el tenantId de OTRA tienda y
    // secuestrarle el dominio/plan. Antes se revisaba después de cobrar, así que
    // el 403 llegaba con la tarjeta ya cargada.
    if (tenantIdForUpgrade) {
      const { data: ownerRow, error: ownerErr } = await supabase
        .from('tenants')
        .select('owner_user_id')
        .eq('id', tenantIdForUpgrade)
        .single();
      if (ownerErr || !ownerRow || ownerRow.owner_user_id !== user.id) {
        console.warn(`[UPGRADE] Ownership check failed: user ${user.id} is not owner of tenant ${tenantIdForUpgrade}`);
        return new Response(JSON.stringify({ error: 'forbidden: not tenant owner', success: false }), {
          status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // "Mantener mi subdominio" = comprar solo el plan. No hay dominio que consultar
    // ni cobrar. Antes se consultaba igual: con `mitienda.toogo.store` OpenProvider
    // toma el TLD `.store` y revisa `mitienda.store`, un dominio ajeno. Si estaba
    // registrado la compra fallaba; si estaba libre se cobraba su precio encima del
    // plan (la pantalla mostraba dominio $0) y se intentaba registrarlo.
    const keepSubdomain = requestData.domainOption === 'keep';

    let domainPriceMXN = 0;
    if (!keepSubdomain) {
      const domainResponse = await supabase.functions.invoke('openprovider-domains', {
        body: {
          action: 'check-availability',
          domain: requestData.domain
        }
      });

      if (domainResponse.error || !domainResponse.data?.available) {
        throw new Error('Domain not available or error checking availability');
      }

      domainPriceMXN = domainResponse.data.price_mxn || 222;
    }

    // Get plan pricing
    const { data: pricingData, error: pricingError } = await supabase
      .from('system_settings')
      .select('setting_value')
      .eq('setting_key', 'membership_pricing')
      .single();

    if (pricingError) {
      throw new Error('Failed to get pricing information');
    }

    const basicPlanPriceMXN = requestData.planType === 'annual'
      ? (pricingData.setting_value?.plans?.basic_annual?.price_mxn || 3120)
      : requestData.planType === 'semi_annual'
        ? (pricingData.setting_value?.plans?.basic_semi_annual?.price_mxn || 1710)
        : (pricingData.setting_value?.plans?.basic_monthly?.price_mxn || 299);

    // Re-validate coupon on backend if provided
    let finalDiscount = 0;
    let validatedCoupon = null;

    if (requestData.couponCode && requestData.discountAmount && requestData.discountAmount > 0) {
      console.log('Re-validating coupon on backend:', requestData.couponCode);

      const couponValidation = await supabase.functions.invoke('validate-coupon', {
        body: {
          code: requestData.couponCode,
          userId: user.id,
          applicableTo: requestData.appliedTo || 'membership',
          amount: basicPlanPriceMXN
        }
      });

      if (!couponValidation.error && couponValidation.data?.isValid) {
        validatedCoupon = couponValidation.data.coupon;
        finalDiscount = round2(couponValidation.data.discountAmount);
        console.log('Coupon validated successfully on backend:', {
          code: requestData.couponCode,
          discount: finalDiscount
        });
      } else {
        console.warn('Coupon validation failed on backend:', couponValidation.error);
        // Continue without discount if validation fails
      }
    }

    // Calculate final amounts with discount applied only to membership - ROUND ALL VALUES
    const planAfterDiscount = round2(Math.max(0, basicPlanPriceMXN - finalDiscount));
    const totalPriceMXN = round2(domainPriceMXN + planAfterDiscount);

    console.log('Payment breakdown (rounded):', {
      domainPriceMXN,
      basicPlanPriceMXN,
      finalDiscount,
      planAfterDiscount,
      totalPriceMXN,
      transaction_amount_type: typeof totalPriceMXN
    });

    // Create payment with MercadoPago - ensure 2 decimal precision
    const paymentPayload: any = {
      transaction_amount: Number(totalPriceMXN.toFixed(2)), // Strict 2 decimals
      token: requestData.paymentData.token,
      description: requestData.paymentData.description,
      payment_method_id: requestData.paymentData.payment_method_id,
      installments: 1,
      payer: requestData.paymentData.payer,
      external_reference: `embedded_${user.id}_${Date.now()}`,
      metadata: {
        domain: requestData.domain,
        tenant_name: requestData.tenantName,
        plan_type: requestData.planType,
        user_id: user.id,
        payment_type: 'combined_purchase',
        coupon_code: requestData.couponCode || null,
        discount_applied: finalDiscount
      }
    };

    // Add issuer_id only if it exists
    if (requestData.paymentData.issuer_id) {
      paymentPayload.issuer_id = requestData.paymentData.issuer_id;
    }

    // ── Cobro recurrente real (suscripción de Mercado Pago) ──────────────────
    //
    // Solo para el plan solo (subdominio), sin cupón, desde una tienda existente.
    // Con cupón el descuento es del primer periodo y con dominio hay un cobro que
    // no se repite; esos siguen con el cobro único de abajo.
    //
    // El token de la tarjeta es de un solo uso, así que no se cobra aparte: MP crea
    // la suscripción con la tarjeta y hace el primer cobro él mismo, minutos
    // después, y avisa por el webhook (que avanza next_billing_date).
    const useSubscription = keepSubdomain
      && finalDiscount === 0
      && !!tenantIdForUpgrade
      && !!requestData.paymentData?.token;

    let paymentResult: any = null;
    let preapprovalId: string | null = null;

    if (useSubscription) {
      // No abrir una segunda suscripción: le cobraría dos veces cada mes.
      const { data: existingSub } = await supabase
        .from('subscriptions')
        .select('mercadopago_subscription_id, status')
        .eq('tenant_id', tenantIdForUpgrade)
        .maybeSingle();
      if (existingSub?.mercadopago_subscription_id && existingSub.status === 'active') {
        return new Response(JSON.stringify({
          error: 'Esta tienda ya tiene un cobro automático activo.',
          success: false,
        }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const months = PERIOD_MONTHS[requestData.planType] ?? 1;
      const preapprovalBody = {
        reason: `Toogo Plan Basic ${PLAN_LABEL[requestData.planType] ?? 'Mensual'}`,
        external_reference: `plan_${tenantIdForUpgrade}`,
        payer_email: requestData.paymentData.payer?.email || user.email,
        card_token_id: requestData.paymentData.token,
        auto_recurring: {
          frequency: months,
          frequency_type: 'months',
          transaction_amount: Number(basicPlanPriceMXN.toFixed(2)),
          currency_id: 'MXN',
        },
        back_url: `${SITE_URL}/dashboard?tab=mi-plan`,
        notification_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/mercadopago-webhook`,
        status: 'authorized',
      };

      console.log('[subscription] Creando suscripción en MP:', {
        tenant: tenantIdForUpgrade, planType: requestData.planType, amount: preapprovalBody.auto_recurring.transaction_amount,
      });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      let resp: Response;
      let mpBody: any = null;
      try {
        resp = await fetch('https://api.mercadopago.com/preapproval', {
          method: 'POST',
          headers: { Authorization: `Bearer ${mercadopagoToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(preapprovalBody),
          signal: controller.signal,
        });
        mpBody = await resp.json().catch(() => null);
      } catch (err) {
        // Timeout o red caída: no sabemos si MP alcanzó a crearla. Cobrar aparte
        // podría cobrar dos veces, así que se para aquí. Si MP sí la creó, el
        // webhook la reconoce por external_reference y activa el plan solo.
        clearTimeout(timer);
        console.error('[subscription] Sin respuesta de MP al crear la suscripción:', err);
        return new Response(JSON.stringify({
          error: 'No pudimos confirmar el pago con Mercado Pago. No lo intentes de nuevo todavía: revisa tu plan en unos minutos.',
          success: false,
        }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      clearTimeout(timer);

      if (resp.ok && mpBody?.id && mpBody?.status === 'authorized') {
        preapprovalId = String(mpBody.id);
        paymentResult = { id: preapprovalId, status: 'approved', billing_mode: 'subscription', preapproval_status: mpBody.status };
        console.log('✅ [subscription] Suscripción autorizada:', preapprovalId);
      } else if (resp.ok && mpBody?.id) {
        // Se creó pero no quedó autorizada: se cancela para que no cobre después
        // sin que lo sepamos, y se intenta el cobro único de abajo.
        console.error('[subscription] Suscripción creada sin autorizar, se cancela:', { id: mpBody.id, status: mpBody.status });
        try {
          await fetch(`https://api.mercadopago.com/preapproval/${mpBody.id}`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${mercadopagoToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'cancelled' }),
          });
        } catch (err) {
          console.error('[subscription] No se pudo cancelar la suscripción sin autorizar:', err);
        }
      } else if (resp.status >= 400 && resp.status < 500) {
        // MP la rechazó explícitamente, así que no existe: cobro único como antes.
        console.error('[subscription] MP rechazó la suscripción, se usa el cobro único:', { status: resp.status, body: mpBody });
      } else {
        // 5xx: igual de ambiguo que un timeout. No se cobra aparte.
        console.error('[subscription] Error de MP al crear la suscripción:', { status: resp.status, body: mpBody });
        return new Response(JSON.stringify({
          error: 'Mercado Pago no respondió bien. No lo intentes de nuevo todavía: revisa tu plan en unos minutos.',
          success: false,
        }), { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }

    // ── Cobro único (con dominio, con cupón, o si MP rechazó la suscripción) ──
    if (!paymentResult) {
    console.log('Creating MercadoPago payment:', paymentPayload);

    // Create MercadoPago payment using SDK
    const client = new MercadoPagoConfig({
      accessToken: mercadopagoToken,
      options: { timeout: 5000 }
    });
    const paymentClient = new Payment(client);

    try {
      paymentResult = await paymentClient.create({
        body: {
          transaction_amount: paymentPayload.transaction_amount,
          token: paymentPayload.token,
          description: paymentPayload.description,
          payment_method_id: paymentPayload.payment_method_id,
          installments: paymentPayload.installments,
          payer: paymentPayload.payer,
          external_reference: paymentPayload.external_reference,
          metadata: paymentPayload.metadata,
          ...(paymentPayload.issuer_id && { issuer_id: paymentPayload.issuer_id })
        },
        requestOptions: {
          idempotencyKey: `${user.id}_${Date.now()}`
        }
      });
      console.log('MercadoPago payment result:', paymentResult);
    } catch (error: any) {
      // Intelligent retry for code 4037 (Invalid transaction_amount)
      if (error.cause?.[0]?.code === 4037) {
        console.log('Retrying payment with recalculated transaction_amount...');

        // Retry with recalculated amount
        paymentResult = await paymentClient.create({
          body: {
            transaction_amount: Number(totalPriceMXN.toFixed(2)),
            token: paymentPayload.token,
            description: paymentPayload.description,
            payment_method_id: paymentPayload.payment_method_id,
            installments: paymentPayload.installments,
            payer: paymentPayload.payer,
            external_reference: paymentPayload.external_reference,
            metadata: paymentPayload.metadata,
            ...(paymentPayload.issuer_id && { issuer_id: paymentPayload.issuer_id })
          },
          requestOptions: {
            idempotencyKey: `${user.id}_${Date.now()}_retry`
          }
        });
        console.log('MercadoPago retry result:', paymentResult);
      } else {
        throw error;
      }
    }
    } // fin cobro único

    // If payment is approved, create the tenant and domain
    if (paymentResult.status === 'approved') {
      console.log('Payment approved, processing tenant...');

      let tenantId = (requestData as any).tenantId; // Check if tenantId was passed for upgrade
      let newTenant;

      if (tenantId) {
        console.log(`[UPGRADE] Updating existing tenant: ${tenantId}`);
        // (La propiedad del tenant ya se verificó antes de cobrar.)

        // Plan solo (subdominio): solo cambia el plan; los hosts se quedan como están.
        const tenantUpdate: Record<string, unknown> = { plan: 'basic' };
        if (!keepSubdomain) {
          tenantUpdate.primary_host = requestData.domain; // Set new domain as primary
          // Append new domain to extra_hosts, keeping original domain
          if (requestData.tenantName) {
            tenantUpdate.extra_hosts = [`${requestData.tenantName}.toogo.store`, requestData.domain];
          }
        }

        // Update existing tenant (Upgrade Plan + Add Domain)
        const { data: updatedTenant, error: updateError } = await supabase
          .from('tenants')
          .update(tenantUpdate)
          .eq('id', tenantId)
          .select()
          .single();

        if (updateError) {
          console.error('Error updating tenant:', updateError);
          throw new Error('Failed to update tenant');
        }
        newTenant = updatedTenant;
        console.log(`[UPGRADE] Tenant updated successfully: ${newTenant.id}`);
      } else {
        console.log('[NEW] Creating new tenant...');
        // Create tenant with purchased domain as primary_host
        const { data: createdTenant, error: tenantError } = await supabase
          .from('tenants')
          .insert({
            name: requestData.tenantName,
            primary_host: requestData.domain,
            extra_hosts: [`${requestData.tenantName}.toogo.store`],
            plan: 'basic',
            status: 'active',
            owner_user_id: user.id
          })
          .select()
          .single();

        if (tenantError) {
          console.error('Error creating tenant:', tenantError);
          throw new Error('Failed to create tenant');
        }
        newTenant = createdTenant;
      }

      // Create user role ONLY for new tenants
      if (!tenantId) {
        await supabase
          .from('user_roles')
          .insert({
            user_id: user.id,
            tenant_id: newTenant.id,
            role: 'tenant_admin'
          });
      }

      // Initialize visual_editor_data ONLY for new tenants
      if (!tenantId) {
        console.log('Initializing visual_editor_data for basic plan tenant');
        const visualEditorData = [
          {
            tenant_id: newTenant.id,
            element_type: 'contact',
            element_id: 'store_contact',
            data: {
              phone: '',
              email: requestData.userInfo.email || user.email || '',
              address: '',
              hours: 'Lunes a Viernes: 9:00 AM - 6:00 PM',
              whatsapp: '',
              facebook: '',
              instagram: ''
            }
          },
          {
            tenant_id: newTenant.id,
            element_type: 'logo',
            element_id: 'main_logo',
            data: {
              url: '',
              alt: `Logo de ${requestData.tenantName}`
            }
          },
          {
            tenant_id: newTenant.id,
            element_type: 'banner',
            element_id: 'banner_1',
            data: {
              imageUrl: '/assets/default-banner.jpg',
              sort: 0
            }
          }
        ];

        const { error: visualError } = await supabase
          .from('visual_editor_data')
          .insert(visualEditorData);

        if (visualError) {
          console.error('Error initializing visual_editor_data:', visualError);
        } else {
          console.log('Visual editor data initialized successfully');
        }
      }



      // Handle domain based on option
      if (requestData.domainOption === 'dns-only') {
        // User is bringing their own domain - set up DNS instructions
        console.log(`[DNS-Only] Usuario traerá su propio dominio: ${requestData.domain}`);

        // 1. Update tenant with dominio pendiente (no asignarlo aún)
        await supabase
          .from('tenants')
          .update({
            primary_host: null, // No asignarlo hasta verificar DNS
            status: 'active'
          })
          .eq('id', newTenant.id);

        // 2. Crear registro en domain_purchases con status 'dns_pending'
        await supabase
          .from('domain_purchases')
          .insert({
            tenant_id: newTenant.id,
            domain: requestData.domain,
            status: 'dns_pending',
            provider: 'external',
            dns_verified_bool: false,
            metadata: {
              domain_option: 'dns-only',
              user_email: requestData.userInfo.email,
              created_via: 'onboarding'
            }
          });

        // 3. Llamar a complete-domain-setup para agregar el dominio a Vercel
        console.log(`[DNS-Only] Configurando dominio en Vercel: ${requestData.domain}`);
        const setupResponse = await supabase.functions.invoke('complete-domain-setup', {
          body: {
            domain: requestData.domain,
            tenant_id: newTenant.id
          }
        });

        if (setupResponse.error) {
          console.error('[DNS-Only] Error en complete-domain-setup:', setupResponse.error);
        } else {
          console.log('[DNS-Only] Dominio agregado a Vercel:', setupResponse.data);
        }

        // 4. Enviar email con instrucciones DNS
        await supabase.functions.invoke('send-dns-instructions', {
          body: {
            email: requestData.userInfo.email,
            domain: requestData.domain,
            tenant_id: newTenant.id,
            tenant_name: requestData.tenantName
          }
        });

        console.log(`[DNS-Only] Instrucciones DNS enviadas a ${requestData.userInfo.email}`);

      } else if (domainPriceMXN > 0) {
        // Register or transfer domain via Openprovider
        const domainAction = requestData.domainOption === 'transfer' ? 'transfer' : 'purchase';

        const domainPayload: any = {
          action: domainAction,
          domain: requestData.domain,
          tenantId: newTenant.id
        };

        // Include authCode for transfers
        if (domainAction === 'transfer' && requestData.authCode) {
          domainPayload.authCode = requestData.authCode;
        }

        console.log(`Invoking openprovider-domains with action: ${domainAction}`);
        const domainResponse = await supabase.functions.invoke('openprovider-domains', {
          body: domainPayload
        });

        if (domainResponse.error) {
          console.error(`Error ${domainAction}ing domain:`, domainResponse.error);
          // Don't fail the whole transaction, just log the error
        } else {
          console.log(`Domain ${domainAction} successful:`, domainResponse.data);
        }
      }

      // Create platform order (Toogo infrastructure purchase)
      await supabase
        .from('platform_orders')
        .insert({
          tenant_id: newTenant.id,
          user_id: user.id,
          order_type: keepSubdomain ? 'subscription' : 'combined',
          total_mxn: totalPriceMXN,
          total_usd: totalPriceMXN / 20, // Approximate USD conversion
          payment_provider: 'mercadopago',
          payment_ref: paymentResult.id.toString(),
          status: 'paid',
          metadata: {
            customer_email: user.email,
            domain: requestData.domain,
            plan_type: requestData.planType,
            payment_type: 'combined_purchase',
            // 'subscription' = MP cobra solo cada periodo; payment_ref es el preapproval.
            billing_mode: preapprovalId ? 'subscription' : 'one_time',
            preapproval_id: preapprovalId,
            coupon_code: requestData.couponCode || null,
            discount_applied: finalDiscount,
            domain_price: domainPriceMXN,
            plan_price: basicPlanPriceMXN,
            plan_price_after_discount: planAfterDiscount
          }
        });

      // Apply coupon if validated successfully
      if (validatedCoupon && finalDiscount > 0) {
        console.log('Recording coupon usage:', {
          couponId: validatedCoupon.id,
          userId: user.id,
          tenantId: newTenant.id,
          discountAmount: finalDiscount,
          appliedTo: requestData.appliedTo || 'membership'
        });

        const couponResult = await supabase.functions.invoke('apply-coupon', {
          body: {
            couponId: validatedCoupon.id,
            userId: user.id,
            tenantId: newTenant.id,
            discountApplied: finalDiscount,
            appliedTo: requestData.appliedTo || 'membership'
          }
        });

        if (couponResult.error) {
          console.error('Error recording coupon usage (non-critical):', couponResult.error);
          // Don't fail the payment, just log the error
        } else {
          console.log('Coupon usage recorded successfully');
        }
      }

      // Create/update subscription record so billing info is available in dashboard
      const monthsToAdd = PERIOD_MONTHS[requestData.planType] ?? 1;
      const nextBillingDate = new Date();
      nextBillingDate.setMonth(nextBillingDate.getMonth() + monthsToAdd);

      const { error: subscriptionError } = await supabase
        .from('subscriptions')
        .upsert({
          tenant_id: newTenant.id,
          status: 'active',
          next_billing_date: nextBillingDate.toISOString(),
          amount_mxn: planAfterDiscount,
          // El periodo tiene que quedar guardado, no deducirse del monto: un cupón
          // baja amount_mxn y cualquier heurístico por precio lee mal el ciclo.
          billing_period: requestData.planType,
          // Solo se escribe cuando hay suscripción nueva. Si se mandara null en una
          // compra de dominio, una suscripción que ya cobra quedaría huérfana: MP
          // seguiría cobrando y el cron bajaría la tienda a free por "vencida".
          ...(preapprovalId ? {
            mercadopago_subscription_id: preapprovalId,
            failed_payment_attempts: 0,
            last_payment_failure_at: null,
          } : {}),
          updated_at: new Date().toISOString()
        }, { onConflict: 'tenant_id' });

      if (subscriptionError) {
        // Con suscripción de MP esto sí es grave: sin la fila, el webhook no sabe
        // a qué tienda pertenecen los cobros. Lo rescata el webhook por
        // external_reference, pero tiene que quedar a la vista en los logs.
        console.error(preapprovalId
          ? `❌ [subscription] No se guardó la fila de la suscripción ${preapprovalId}:`
          : 'Error creating subscription record (non-critical):', subscriptionError);
      } else {
        console.log('✅ Subscription record created/updated for tenant:', newTenant.id);
      }

      console.log('Tenant and domain created successfully');
    }

    return new Response(JSON.stringify({
      payment: paymentResult,
      success: paymentResult.status === 'approved',
      breakdown: {
        domain: {
          name: requestData.domain,
          price: domainPriceMXN,
          description: domainPriceMXN === 0 ? 'Dominio incluido gratis' : 'Registro de dominio por 1 año'
        },
        plan: {
          name: `Plan Básico ${PLAN_LABEL[requestData.planType] ?? 'Mensual'}`,
          price: basicPlanPriceMXN,
          description: `Plan Básico - ${PERIOD_MONTHS[requestData.planType] ?? 1} ${(PERIOD_MONTHS[requestData.planType] ?? 1) === 1 ? 'mes' : 'meses'}`,
          billing_cycle: requestData.planType,
          auto_billing: !!preapprovalId
        },
        total: {
          price: totalPriceMXN,
          description: 'Total a pagar'
        }
      }
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('Error in embedded payment:', error);
    return new Response(JSON.stringify({
      error: error.message,
      success: false
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});