import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // SECURITY: cron-only endpoint. It runs with the service role and can downgrade
  // plans / complete cancellations, so a shared secret must match. Without this,
  // any anonymous caller could trigger it (verify_jwt is false for cron access).
  const cronSecret = Deno.env.get('CRON_SECRET');
  const provided = req.headers.get('x-cron-secret');
  if (!cronSecret || provided !== cronSecret) {
    console.warn('[manage-subscriptions] Rejected: missing/invalid cron secret');
    return new Response(
      JSON.stringify({ error: 'Unauthorized' }),
      { status: 401, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
    );
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log('Running subscription management cron job...');

    // Get MercadoPago credentials from system settings
    const { data: mpSettings, error: mpError } = await supabase
      .from('system_settings')
      .select('setting_value')
      .eq('setting_key', 'membership_payment_config')
      .single();

    let mercadopagoToken = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN');
    if (!mpError && mpSettings?.setting_value?.mercadopago?.access_token) {
      mercadopagoToken = mpSettings.setting_value.mercadopago.access_token;
    }

    if (!mercadopagoToken) {
      console.error('MercadoPago credentials not configured');
      throw new Error('MercadoPago credentials not configured');
    }

    // 1. Check subscriptions with Mercado Pago Preapprovals
    console.log('Checking Mercado Pago Preapproval statuses...');
    
    const { data: preapprovalSubscriptions, error: preapprovalError } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('status', 'active')
      .not('mercadopago_subscription_id', 'is', null);

    if (!preapprovalError && preapprovalSubscriptions) {
      console.log(`Found ${preapprovalSubscriptions.length} subscriptions with Preapprovals`);
      
      for (const sub of preapprovalSubscriptions) {
        try {
          // Verify preapproval status in Mercado Pago
          const preapprovalResponse = await fetch(
            `https://api.mercadopago.com/preapproval/${sub.mercadopago_subscription_id}`,
            {
              headers: {
                'Authorization': `Bearer ${mercadopagoToken}`,
              }
            }
          );

          if (preapprovalResponse.ok) {
            const preapproval = await preapprovalResponse.json();
            
            // If preapproval is cancelled, update our subscription
            if (preapproval.status === 'cancelled' || preapproval.status === 'paused') {
              console.log(`⚠️ Preapproval ${sub.mercadopago_subscription_id} is ${preapproval.status}`);
              
              await supabase
                .from('subscriptions')
                .update({
                  status: 'cancelled',
                  updated_at: new Date().toISOString()
                })
                .eq('id', sub.id);

              await supabase
                .from('tenants')
                .update({ plan: 'free' })
                .eq('id', sub.tenant_id);
            }
          }
        } catch (error) {
          console.error(`Error checking preapproval ${sub.mercadopago_subscription_id}:`, error);
        }
      }
    }

    // 2. Suscripciones sin preapproval (el cobro heredado, "manual").
    //
    // Antes esto solo marcaba past_due y dejaba un TODO sin implementar: nadie se
    // enteraba —ni el cliente ni soporte— y el tenant conservaba su plan pagado
    // indefinidamente. Ahora son dos pasadas:
    //   A. Vencida y todavía activa -> past_due + aviso al dueño y a soporte.
    //      Avisa una sola vez: el propio cambio de status saca la fila de la
    //      consulta en la corrida siguiente.
    //   B. Vencida hace más de GRACE_DAYS -> baja el tenant a free.
    //
    // La referencia de tiempo es next_billing_date, NO updated_at: cualquier otro
    // update pisa updated_at y el periodo de gracia se reiniciaría solo.
    const GRACE_DAYS = 7;
    const today = new Date();
    const graceCutoff = new Date(today);
    graceCutoff.setDate(graceCutoff.getDate() - GRACE_DAYS);

    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    // toogo.store no tiene registros MX, así que soporte@toogo.store rebota.
    // Setea ADMIN_ALERT_EMAIL a un buzón que sí reciba.
    const adminAlertEmail = Deno.env.get('ADMIN_ALERT_EMAIL') || 'soporte@toogo.store';

    // Manda un correo y nunca lanza: un fallo de Resend no debe abortar el cron.
    const sendMail = async (to: string, subject: string, html: string) => {
      if (!resendApiKey) {
        console.warn(`[mail] RESEND_API_KEY ausente; no se envio "${subject}" a ${to}`);
        return;
      }
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: 'Toogo Store <hola@mail.toogo.store>', to: [to], subject, html }),
        });
        if (!res.ok) {
          console.error(`[mail] Resend ${res.status} al enviar "${subject}" a ${to}:`, await res.text());
        }
      } catch (err) {
        console.error(`[mail] Error al enviar "${subject}" a ${to}:`, err);
      }
    };

    const ownerOf = async (tenantId: string) => {
      const { data: tenant } = await supabase
        .from('tenants')
        .select('name, owner_user_id')
        .eq('id', tenantId)
        .maybeSingle();
      const name = tenant?.name || tenantId;
      if (!tenant?.owner_user_id) return { email: null as string | null, name };
      const { data: userData } = await supabase.auth.admin.getUserById(tenant.owner_user_id);
      return { email: userData?.user?.email || null, name };
    };
    const { data: legacySubscriptions, error: legacyError } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('status', 'active')
      .is('mercadopago_subscription_id', null)
      .lte('next_billing_date', today.toISOString());

    if (legacyError) {
      console.error('Error fetching legacy subscriptions:', legacyError);
    } else {
      console.log(`Found ${legacySubscriptions?.length || 0} legacy subscriptions (manual billing needed)`);
      
      // For legacy subscriptions, mark them as past_due and notify admin
      for (const subscription of legacySubscriptions || []) {
        console.log(`⚠️ Legacy subscription ${subscription.id} needs manual billing`);
        
        await supabase
          .from('subscriptions')
          .update({
            status: 'past_due',
            updated_at: new Date().toISOString()
          })
          .eq('id', subscription.id);

        const { email, name } = await ownerOf(subscription.tenant_id);
        const monto = Number(subscription.amount_mxn || 0).toFixed(2);

        if (email) {
          await sendMail(
            email,
            'Tu plan de Toogo necesita renovarse',
            `<p>Hola,</p>
             <p>El plan de <strong>${name}</strong> vencio y no pudimos renovarlo de forma automatica.</p>
             <p>Monto a renovar: <strong>$${monto} MXN</strong></p>
             <p><a href="https://www.toogo.store/dashboard?tab=mi-plan">Renovar mi plan</a></p>
             <p>Si no lo renuevas, en ${GRACE_DAYS} dias la tienda pasa al plan gratuito. No se borra nada.</p>
             <p>— Equipo Toogo</p>`
          );
        } else {
          console.warn(`Sin correo de dueño para el tenant ${subscription.tenant_id}`);
        }

        await sendMail(
          adminAlertEmail,
          `[Toogo] Plan vencido sin cobro: ${name}`,
          `<p>Suscripcion <code>${subscription.id}</code> del tenant <strong>${name}</strong>
             (<code>${subscription.tenant_id}</code>) vencio el ${subscription.next_billing_date}.</p>
           <p>Monto: $${monto} MXN · Dueño: ${email || 'sin correo'}</p>
           <p>No tiene preapproval, asi que no hay cobro automatico. Baja a free en ${GRACE_DAYS} dias si no renueva.</p>`
        );

        console.log(`⚠️ ${name}: marcada past_due y avisada`);
      }
    }

    // --- Pasada B: pasado el periodo de gracia -> baja a free ---
    const { data: toDowngrade, error: downgradeError } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('status', 'past_due')
      .is('mercadopago_subscription_id', null)
      .lte('next_billing_date', graceCutoff.toISOString());

    if (downgradeError) {
      console.error('Error fetching subscriptions to downgrade:', downgradeError);
    } else {
      console.log(`Pasada B: ${toDowngrade?.length || 0} suscripciones para bajar a free`);

      for (const subscription of toDowngrade || []) {
        const { email, name } = await ownerOf(subscription.tenant_id);

        const { error: planError } = await supabase
          .from('tenants')
          .update({ plan: 'free', updated_at: new Date().toISOString() })
          .eq('id', subscription.tenant_id);

        // Si no se pudo bajar el plan, no marcamos la suscripcion: que lo reintente
        // mañana, en vez de quedar en un estado donde nadie cobra y el plan sigue vivo.
        if (planError) {
          console.error(`No se pudo bajar a free el tenant ${subscription.tenant_id}:`, planError);
          continue;
        }

        await supabase
          .from('subscriptions')
          .update({ status: 'cancelled', updated_at: new Date().toISOString() })
          .eq('id', subscription.id);

        if (email) {
          await sendMail(
            email,
            'Tu tienda paso al plan gratuito',
            `<p>Hola,</p>
             <p>Pasaron ${GRACE_DAYS} dias desde que vencio el plan de <strong>${name}</strong> sin renovarse,
                asi que la tienda esta ahora en el plan gratuito.</p>
             <p>Tu tienda y tus productos siguen ahi. Puedes volver al plan de pago cuando quieras:</p>
             <p><a href="https://www.toogo.store/dashboard?tab=mi-plan">Ver planes</a></p>
             <p>— Equipo Toogo</p>`
          );
        }

        await sendMail(
          adminAlertEmail,
          `[Toogo] Bajado a free: ${name}`,
          `<p>Tenant <strong>${name}</strong> (<code>${subscription.tenant_id}</code>) bajado a free
             tras ${GRACE_DAYS} dias de gracia.</p>
           <p>Vencia el ${subscription.next_billing_date} · Dueño: ${email || 'sin correo'}</p>`
        );

        console.log(`⬇️ ${name}: bajado a plan free`);
      }
    }

    // 3. Process cancellations after 72 hours
    const cutoffDate = new Date();
    cutoffDate.setHours(cutoffDate.getHours() - 72);

    const { data: expiredCancellations, error: cancellationError } = await supabase
      .from('cancellation_requests')
      .select('*')
      .eq('status', 'pending')
      .lte('scheduled_deletion_at', new Date().toISOString());

    if (cancellationError) {
      console.error('Error fetching expired cancellations:', cancellationError);
    } else {
      console.log(`Found ${expiredCancellations?.length || 0} cancellations to process`);

      for (const cancellation of expiredCancellations || []) {
        try {
          console.log(`Processing cancellation for tenant ${cancellation.tenant_id}`);

          // Cancel subscription
          await supabase
            .from('subscriptions')
            .update({
              status: 'cancelled',
              updated_at: new Date().toISOString()
            })
            .eq('tenant_id', cancellation.tenant_id);

          // Update tenant to free plan
          await supabase
            .from('tenants')
            .update({
              plan: 'free',
              updated_at: new Date().toISOString()
            })
            .eq('id', cancellation.tenant_id);

          // Mark cancellation as completed
          await supabase
            .from('cancellation_requests')
            .update({
              status: 'completed',
              can_revert: false
            })
            .eq('id', cancellation.id);

          console.log(`Completed cancellation for tenant ${cancellation.tenant_id}`);

        } catch (error) {
          console.error(`Error processing cancellation ${cancellation.id}:`, error);
        }
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        checkedPreapprovals: preapprovalSubscriptions?.length || 0,
        legacySubscriptions: legacySubscriptions?.length || 0,
        processedCancellations: expiredCancellations?.length || 0,
        timestamp: new Date().toISOString()
      }),
      {
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
        status: 200
      }
    );

  } catch (error) {
    console.error('Error in subscription management:', error);
    return new Response(
      JSON.stringify({ 
        error: error.message || 'Internal server error',
        success: false 
      }),
      {
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
        status: 500
      }
    );
  }
});