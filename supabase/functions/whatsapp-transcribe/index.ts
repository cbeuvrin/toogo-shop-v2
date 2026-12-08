import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const GEMINI_MAX_INLINE_BYTES = 15 * 1024 * 1024; // el límite de Gemini es 20 MB por petición

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

// Gemini primero: es la misma llave con la que se generan las imágenes. Antes solo
// se usaba OpenAI Whisper y, cuando esa llave dejó de servir, ninguna nota de voz
// se entendía.
async function transcribeWithGemini(bytes: Uint8Array, mimeType: string, apiKey: string): Promise<string> {
  if (bytes.length > GEMINI_MAX_INLINE_BYTES) throw new Error(`audio demasiado grande (${bytes.length} bytes)`);
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { inlineData: { mimeType, data: toBase64(bytes) } },
            { text: 'Transcribe literalmente esta nota de voz (normalmente en español de México). Responde solo con lo que se dice, sin comillas ni comentarios. Si no se entiende nada, responde exactamente: [inaudible]' },
          ],
        }],
        generationConfig: { temperature: 0, thinkingConfig: { thinkingBudget: 0 } },
      }),
    },
  );
  if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
  const json = await resp.json();
  const text = (json.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('').trim();
  if (!text || text === '[inaudible]') throw new Error('transcripción vacía o inaudible');
  return text;
}

async function transcribeWithWhisper(bytes: Uint8Array, mimeType: string, apiKey: string): Promise<string> {
  const formData = new FormData();
  formData.append('file', new Blob([bytes], { type: mimeType }), 'audio.ogg');
  formData.append('model', 'whisper-1');
  formData.append('language', 'es');
  const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}` },
    body: formData,
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
  const text = ((await resp.json()).text ?? '').trim();
  if (!text) throw new Error('transcripción vacía');
  return text;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Auth interna: solo el webhook (que conoce el secreto) puede invocar esta función.
  // Sin esto, cualquiera con la URL podía dispararla y provocar el SSRF de abajo.
  const INTERNAL_SECRET = Deno.env.get('INTERNAL_WEBHOOK_SECRET');
  if (!INTERNAL_SECRET || req.headers.get('x-internal-secret') !== INTERNAL_SECRET) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let tenantIdForLog: string | null = null;
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  try {
    const { audioUrl, tenantId } = await req.json();
    tenantIdForLog = tenantId ?? null;

    if (!audioUrl) {
      throw new Error('audioUrl is required');
    }

    // Anti-SSRF: solo descargamos de Twilio. Las credenciales de Twilio se adjuntan
    // al fetch de abajo; sin este candado, un audioUrl arbitrario las filtraba a un
    // servidor atacante. Aceptamos únicamente https en *.twilio.com / api.twilio.com.
    try {
      const parsed = new URL(audioUrl);
      const audioHost = parsed.hostname.toLowerCase();
      if (parsed.protocol !== 'https:' || (audioHost !== 'api.twilio.com' && !audioHost.endsWith('.twilio.com'))) {
        throw new Error('host not allowed');
      }
    } catch (_e) {
      return new Response(JSON.stringify({ error: 'audioUrl must be an https Twilio URL' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Twilio credentials para autenticar descarga — las media URLs de Twilio
    // requieren Account SID + Auth Token (las API Keys NO sirven para media).
    const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID')!;
    const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN')!;
    const googleKey = Deno.env.get('GOOGLE_AI_API_KEY');
    const openaiKey = Deno.env.get('OPENAI_API_KEY');

    console.log('🎤 Starting audio transcription from Twilio URL:', audioUrl);

    // Descargar audio de Twilio (requiere autenticación Basic)
    const authHeader = 'Basic ' + btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);

    const audioResponse = await fetch(audioUrl, {
      headers: { 'Authorization': authHeader }
    });

    if (!audioResponse.ok) {
      throw new Error(`Failed to download audio from Twilio: ${audioResponse.status}`);
    }

    const audioBytes = new Uint8Array(await audioResponse.arrayBuffer());
    const mimeType = (audioResponse.headers.get('content-type') || 'audio/ogg').split(';')[0].trim();
    console.log('📥 Audio downloaded, size:', audioBytes.length, mimeType);

    const providers: Array<[string, () => Promise<string>]> = [];
    if (googleKey) providers.push(['gemini', () => transcribeWithGemini(audioBytes, mimeType, googleKey)]);
    if (openaiKey) providers.push(['whisper', () => transcribeWithWhisper(audioBytes, mimeType, openaiKey)]);

    let transcribedText = '';
    let provider = '';
    const failures: string[] = [];
    for (const [name, run] of providers) {
      try {
        transcribedText = await run();
        provider = name;
        break;
      } catch (e) {
        failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
        console.error(`❌ ${name} no pudo transcribir:`, e);
      }
    }
    if (!transcribedText) {
      throw new Error(failures.length ? failures.join(' | ') : 'no hay llave de Gemini ni de OpenAI');
    }

    console.log(`✅ Transcription complete (${provider}):`, transcribedText.substring(0, 100) + '...');

    // Log del evento
    await supabase.from('whatsapp_logs').insert({
      tenant_id: tenantId,
      event_type: 'audio_transcribed',
      payload: {
        audioUrl,
        provider,
        failures: failures.length ? failures : undefined,
        textLength: transcribedText.length,
        preview: transcribedText.substring(0, 100)
      }
    });

    return new Response(
      JSON.stringify({
        text: transcribedText,
        audioUrl
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );

  } catch (error) {
    console.error('❌ Transcription error:', error);
    // Queda en la base el motivo: los registros de la función no se pueden
    // consultar desde fuera del panel de Supabase.
    await supabase.from('whatsapp_logs').insert({
      tenant_id: tenantIdForLog,
      event_type: 'audio_transcription_failed',
      payload: { error: String(error instanceof Error ? error.message : error).slice(0, 800) },
    }).then(() => {}, () => {});

    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
