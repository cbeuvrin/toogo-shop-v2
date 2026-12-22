import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const { email } = await req.json()

    if (!email) {
      return new Response(
        JSON.stringify({ error: 'Email is required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    // Create admin client
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Busca en todas las páginas: listUsers() sin opciones solo trae 50 usuarios,
    // y pasando de 50 cuentas un correo registrado salía como nuevo.
    const target = String(email).trim().toLowerCase()
    let existingUser: { id: string; email?: string; email_confirmed_at?: string | null } | null = null
    for (let page = 1; page <= 100 && !existingUser; page++) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 })
      if (error) {
        console.error('Error checking users:', error)
        return new Response(
          JSON.stringify({ error: 'Failed to check email' }),
          { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        )
      }
      existingUser = data.users.find(user => user.email?.toLowerCase() === target) ?? null
      if (data.users.length < 1000) break
    }

    if (existingUser) {
      // Cada cuenta puede ser dueña de una sola tienda (user_roles: único por
      // usuario y rol): el Estudio lo avisa en cuanto escriben el correo.
      const { count } = await supabaseAdmin
        .from('user_roles')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', existingUser.id)
        .eq('role', 'tenant_admin')
      return new Response(
        JSON.stringify({ 
          exists: true, 
          confirmed: existingUser.email_confirmed_at !== null,
          has_store: (count ?? 0) > 0
        }),
        { 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      )
    }

    return new Response(
      JSON.stringify({ exists: false, confirmed: false, has_store: false }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Error in check-email-exists function:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})