// Descarga una foto de producto desde un enlace (Drive, Dropbox, otra tienda…)
// para la importación masiva del panel. Solo descarga y devuelve los bytes: el
// panel la reduce y la sube a Storage con la sesión del vendedor, igual que una
// foto subida a mano. No escribe nada.
//
// Protecciones (la URL la escribe el usuario):
// - Solo dueños, empleados de catálogo o administradores de la tienda (o
//   superadmin), con sesión válida.
// - Solo http/https, puertos 80/443, y nunca direcciones internas o privadas
//   (también después de cada redirección y tras resolver el nombre).
// - Máximo 10 MB, 15 s, y solo si los bytes son de verdad una imagen
//   (JPEG, PNG, GIF, WebP o AVIF). Nunca SVG ni HTML.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 4;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const ipv4Blocked = (ip: string) => {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && p[2] === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
};

const ipv6Blocked = (ip: string) => {
  const s = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (s === "::" || s === "::1") return true;
  const mapped = s.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Blocked(mapped[1]);
  if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(s)) return true; // IPv4 mapeada en hexadecimal
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s) || s.startsWith("64:ff9b:") || s.startsWith("2001:db8:");
};

const isIPv4 = (h: string) => /^\d+\.\d+\.\d+\.\d+$/.test(h);
const isIPv6 = (h: string) => h.includes(":");

async function checkUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("El enlace no es válido.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("El enlace debe empezar con https://");
  if (u.username || u.password) throw new Error("El enlace no es válido.");
  if (u.port && u.port !== "80" && u.port !== "443") throw new Error("El enlace no es válido.");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || host === "localhost" || /\.(localhost|local|internal|home|lan|corp)$/.test(host) || !host.includes(".") && !isIPv6(host)) {
    throw new Error("El enlace no es público.");
  }
  if (isIPv4(host) ? ipv4Blocked(host) : isIPv6(host) ? ipv6Blocked(host) : false) throw new Error("El enlace no es público.");
  if (!isIPv4(host) && !isIPv6(host)) {
    // El nombre no debe apuntar a una dirección interna.
    for (const type of ["A", "AAAA"] as const) {
      let addrs: string[] = [];
      try {
        addrs = await Deno.resolveDns(host, type);
      } catch {
        continue; // sin registros de este tipo (o DNS no disponible): lo decide fetch
      }
      if (addrs.some((a) => (type === "A" ? ipv4Blocked(a) : ipv6Blocked(a)))) throw new Error("El enlace no es público.");
    }
  }
  return u;
}

function sniff(b: Uint8Array): string | null {
  const s = (i: number, str: string) => [...str].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && s(1, "PNG")) return "image/png";
  if (s(0, "GIF8")) return "image/gif";
  if (s(0, "RIFF") && s(8, "WEBP")) return "image/webp";
  if (s(4, "ftyp") && (s(8, "avif") || s(8, "avis"))) return "image/avif";
  if (s(4, "ftyp") && (s(8, "heic") || s(8, "heix") || s(8, "mif1") || s(8, "heif"))) return "image/heic";
  return null;
}

async function download(start: URL): Promise<{ bytes: Uint8Array; type: string }> {
  let url = start;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ToogoImport/1.0)", Accept: "image/*,*/*;q=0.5" },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        await res.body?.cancel();
        if (!loc) throw new Error("El enlace no lleva a ninguna foto.");
        url = await checkUrl(new URL(loc, url).toString());
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new Error(res.status === 404 ? "La foto ya no existe en ese enlace." : res.status === 403 || res.status === 401 ? "La foto no es pública." : `El sitio respondió ${res.status}.`);
      }
      const declared = Number(res.headers.get("content-length") ?? 0);
      if (declared > MAX_BYTES) {
        await res.body?.cancel();
        throw new Error("La foto pesa más de 10 MB.");
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error("El enlace no trae ninguna foto.");
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          throw new Error("La foto pesa más de 10 MB.");
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let off = 0;
      for (const c of chunks) {
        bytes.set(c, off);
        off += c.byteLength;
      }
      const type = sniff(bytes);
      if (type === "image/heic") throw new Error("La foto está en formato HEIC; guárdala como JPG o PNG.");
      if (!type) {
        const ct = res.headers.get("content-type") ?? "";
        throw new Error(ct.includes("text/html") ? "El enlace abre una página, no una foto (¿está compartida como pública?)." : "El enlace no es una foto (JPG, PNG, WebP o GIF).");
      }
      return { bytes, type };
    }
    throw new Error("El enlace redirige demasiadas veces.");
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw new Error("La foto tardó demasiado en bajar.");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: userData } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (!user) return json({ error: "Tu sesión expiró. Vuelve a entrar al panel." }, 401);

  let body: { url?: unknown; tenant_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Datos incompletos." }, 400);
  }
  const { url, tenant_id } = body;
  if (typeof url !== "string" || typeof tenant_id !== "string" || url.length > 2048 || !/^[0-9a-f-]{36}$/i.test(tenant_id)) {
    return json({ error: "Datos incompletos." }, 400);
  }

  const role = (r: string, tenant: string | null) =>
    admin.rpc("has_role", { _user_id: user.id, _role: r, _tenant_id: tenant }).then(({ data }) => data === true);
  // Empleados (tenant_members) con rol de catálogo o administrador también.
  const staffRole = () =>
    admin.rpc("staff_member_role", { _user_id: user.id, _tenant_id: tenant_id })
      .then(({ data }) => data === "admin" || data === "catalogo");
  const allowed = (await role("tenant_admin", tenant_id)) || (await role("tenant_staff", tenant_id)) || (await staffRole()) || (await role("superadmin", null));
  if (!allowed) return json({ error: "No tienes permiso en esta tienda." }, 403);

  try {
    const { bytes, type } = await download(await checkUrl(url));
    return new Response(bytes, { headers: { ...cors, "Content-Type": type, "Cache-Control": "no-store" } });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "No se pudo bajar la foto." }, 422);
  }
});
