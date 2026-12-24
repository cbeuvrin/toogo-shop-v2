// Empleados de una tienda: el dueño invita, cambia el rol o quita el acceso, y
// la persona invitada acepta (con su cuenta o creando una contraseña).
//
// Acciones (POST { action, ... }):
//   Del dueño (con sesión; dueño de la tienda o superadmin):
//     list     { tenantId }                     → empleados, límite del plan
//     invite   { tenantId, email, role }        → crea la invitación y manda el correo
//     resend   { tenantId, memberId }           → enlace nuevo y correo otra vez
//     set_role { tenantId, memberId, role }
//     remove   { tenantId, memberId }           → el acceso se corta al momento
//   De la persona invitada (con el enlace del correo):
//     preview        { token }                  → tienda, rol, correo; sin sesión
//     accept         { token }                  → con sesión del mismo correo
//     create_account { token, password }        → crea la cuenta (el enlace prueba el correo)
//
// La tabla tenant_members solo se toca aquí (llave de servicio). Los permisos
// de cada rol los pone la base (staff_can) y el panel solo esconde secciones.
//
// Historial: invitar, cambiar rol, quitar y aceptar quedan en staff_activity
// (lo demás lo anotan los disparadores de la base). Anotar nunca hace fallar
// la acción.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
import { inviteEmail } from "./email.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (error: string, code: string, status = 200) => json({ ok: false, error, code }, status);

const SITE = "https://www.toogo.store";
const INVITE_DAYS = 7;
const RESEND_COOLDOWN_MS = 60_000;
/** Empleados por plan (cuentan también las invitaciones sin aceptar). */
const LIMITS: Record<string, number> = { basic: 3, premium: 10 };

export const ROLES = {
  admin: {
    label: "Administrador",
    description: "Puede manejar casi toda la tienda: productos, pedidos, diseño, envíos y cupones. No ve el plan, los cobros, los dominios ni los usuarios.",
  },
  ventas: {
    label: "Ventas",
    description: "Ve y atiende los pedidos de la tienda.",
  },
  catalogo: {
    label: "Catálogo",
    description: "Sube y edita productos, categorías, variantes y existencias.",
  },
} as const;
type Role = keyof typeof ROLES;
const isRole = (r: unknown): r is Role => typeof r === "string" && r in ROLES;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const hashToken = async (t: string) => toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
const newToken = () => {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const inviteLink = (token: string) => `${SITE}/invitacion?t=${encodeURIComponent(token)}`;

interface Member {
  id: string;
  tenant_id: string;
  user_id: string | null;
  email: string;
  role: Role;
  status: "invited" | "active";
  invite_expires_at: string | null;
  invited_at: string;
  accepted_at: string | null;
  created_at: string;
  last_seen_at: string | null;
}
const MEMBER_COLS = "id, tenant_id, user_id, email, role, status, invite_expires_at, invited_at, accepted_at, created_at, last_seen_at";

const publicMember = (m: Member) => ({
  id: m.id,
  email: m.email,
  role: m.role,
  status: m.status,
  invitedAt: m.invited_at,
  acceptedAt: m.accepted_at,
  lastSeenAt: m.last_seen_at,
  expired: m.status === "invited" && !!m.invite_expires_at && Date.parse(m.invite_expires_at) < Date.now(),
});

async function callerOf(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  return data?.user ?? null;
}

async function isSuperadmin(userId: string) {
  const { data } = await admin.rpc("has_role", { _user_id: userId, _role: "superadmin" });
  return data === true;
}

async function storeOf(tenantId: string) {
  const { data } = await admin.from("tenants").select("id, name, plan, owner_user_id, status").eq("id", tenantId).maybeSingle();
  return data as { id: string; name: string; plan: string; owner_user_id: string; status: string } | null;
}

async function planInfo(store: { id: string; plan: string }) {
  const { data: paid } = await admin.rpc("tenant_is_paid", { _tenant_id: store.id });
  const isPaid = paid === true;
  // Una suscripción activa cuenta como Basic (igual que el panel).
  const plan = LIMITS[store.plan] ? store.plan : isPaid ? "basic" : "free";
  return { paid: isPaid, plan, limit: isPaid ? (LIMITS[plan] ?? 0) : 0 };
}

async function sendInvite(to: string, storeName: string, role: Role, token: string, memberId: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return false;
  const mail = inviteEmail({
    storeName,
    roleLabel: ROLES[role].label,
    roleDescription: ROLES[role].description,
    link: inviteLink(token),
    days: INVITE_DAYS,
  });
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `staff-invite-${memberId}-${(await hashToken(token)).slice(0, 16)}`,
      },
      body: JSON.stringify({
        from: "Toogo <hola@mail.toogo.store>",
        to: [to],
        reply_to: "soporte@toogo.store",
        subject: mail.subject,
        html: mail.html,
        attachments: [
          { path: `${SITE}/assets/toogo-logo-email.png`, filename: "toogo-logo-email.png", content_id: "toogo-logo" },
          { path: `${SITE}/assets/toogo-mascot-email.png`, filename: "toogo-mascot-email.png", content_id: "toogo-mascot" },
        ],
      }),
    });
    if (!res.ok) console.error("[store-staff] Resend", res.status, await res.text().catch(() => ""));
    return res.ok;
  } catch (e) {
    console.error("[store-staff] Resend falló", (e as Error).message);
    return false;
  }
}

// ── Historial ──────────────────────────────────────────────────────────────

interface Actor {
  id: string;
  email: string;
  /** owner | soporte (superadmin) | rol del empleado */
  role: string;
}

async function logTeam(tenantId: string, actor: Actor, action: string, entityId: string, title: string) {
  try {
    const { error } = await admin.from("staff_activity").insert({
      tenant_id: tenantId,
      user_id: actor.id,
      email: actor.email,
      role: actor.role,
      via: "panel",
      action,
      entity_id: entityId,
      title,
    });
    if (error) console.error("[store-staff] historial", error.message);
  } catch (e) {
    console.error("[store-staff] historial falló", (e as Error).message);
  }
}

// ── Acciones del dueño ─────────────────────────────────────────────────────

async function ownerActions(action: string, body: Record<string, unknown>, caller: { id: string; email?: string }) {
  const userId = caller.id;
  const tenantId = String(body.tenantId ?? "");
  if (!UUID_RE.test(tenantId)) return fail("Falta la tienda.", "bad_request", 400);
  const store = await storeOf(tenantId);
  if (!store) return fail("No encontré la tienda.", "not_found", 404);
  if (store.owner_user_id !== userId && !(await isSuperadmin(userId))) {
    return fail("Solo el dueño de la tienda puede manejar los usuarios.", "forbidden", 403);
  }
  const plan = await planInfo(store);
  const actor: Actor = {
    id: userId,
    email: (caller.email ?? "").toLowerCase(),
    role: store.owner_user_id === userId ? "owner" : "soporte",
  };

  const loadMembers = async () => {
    const { data, error } = await admin.from("tenant_members").select(MEMBER_COLS).eq("tenant_id", tenantId).order("created_at");
    if (error) throw error;
    return (data ?? []) as Member[];
  };
  const loadMember = async () => {
    const memberId = String(body.memberId ?? "");
    if (!UUID_RE.test(memberId)) return null;
    const { data } = await admin.from("tenant_members").select(MEMBER_COLS).eq("id", memberId).eq("tenant_id", tenantId).maybeSingle();
    return data as Member | null;
  };

  if (action === "list") {
    const members = await loadMembers();
    return json({ ok: true, members: members.map(publicMember), ...plan, used: members.length });
  }

  if (action === "invite") {
    if (!plan.paid) return fail("Los empleados son del plan Basic o Premium.", "plan");
    const email = String(body.email ?? "").trim().toLowerCase();
    const role = body.role;
    if (!EMAIL_RE.test(email) || email.length > 254) return fail("Escribe un correo válido.", "bad_email");
    if (!isRole(role)) return fail("Elige un rol.", "bad_role");

    const { data: owner } = await admin.auth.admin.getUserById(store.owner_user_id);
    if (owner?.user?.email?.toLowerCase() === email) return fail("Ese correo es el del dueño de la tienda.", "owner_email");

    const members = await loadMembers();
    if (members.some((m) => m.email === email)) {
      return fail("Ya invitaste a ese correo. Si no le llegó, toca «Reenviar».", "duplicate");
    }
    if (members.length >= plan.limit) {
      const more = plan.plan === "basic" ? " Con el plan Premium puedes tener hasta 10." : "";
      return fail(`Tu plan permite hasta ${plan.limit} usuarios y ya los tienes.${more}`, "limit");
    }

    const token = newToken();
    const { data: row, error } = await admin.from("tenant_members").insert({
      tenant_id: tenantId,
      email,
      role,
      status: "invited",
      invite_token_hash: await hashToken(token),
      invite_expires_at: new Date(Date.now() + INVITE_DAYS * 86400_000).toISOString(),
      invited_by: userId,
    }).select(MEMBER_COLS).single();
    if (error) {
      if (error.code === "23505") return fail("Ya invitaste a ese correo. Si no le llegó, toca «Reenviar».", "duplicate");
      throw error;
    }
    const emailSent = await sendInvite(email, store.name, role, token, row.id);
    await logTeam(tenantId, actor, "team.invite", row.id, `Invitó a ${email} como ${ROLES[role].label}`);
    return json({ ok: true, member: publicMember(row as Member), link: inviteLink(token), emailSent });
  }

  if (action === "resend") {
    const m = await loadMember();
    if (!m) return fail("No encontré esa invitación.", "not_found", 404);
    if (m.status !== "invited") return fail("Esa persona ya aceptó la invitación.", "already_active");
    if (!plan.paid) return fail("Los empleados son del plan Basic o Premium.", "plan");
    if (Date.now() - Date.parse(m.invited_at) < RESEND_COOLDOWN_MS) {
      return fail("Acabas de mandarla. Espera un minuto para reenviarla.", "cooldown");
    }
    const token = newToken();
    const { data: row, error } = await admin.from("tenant_members").update({
      invite_token_hash: await hashToken(token),
      invite_expires_at: new Date(Date.now() + INVITE_DAYS * 86400_000).toISOString(),
      invited_at: new Date().toISOString(),
    }).eq("id", m.id).select(MEMBER_COLS).single();
    if (error) throw error;
    const emailSent = await sendInvite(m.email, store.name, m.role, token, m.id);
    await logTeam(tenantId, actor, "team.resend", m.id, `Reenvió la invitación a ${m.email}`);
    return json({ ok: true, member: publicMember(row as Member), link: inviteLink(token), emailSent });
  }

  if (action === "set_role") {
    const m = await loadMember();
    if (!m) return fail("No encontré a esa persona.", "not_found", 404);
    if (!isRole(body.role)) return fail("Elige un rol.", "bad_role");
    const { data: row, error } = await admin.from("tenant_members").update({ role: body.role })
      .eq("id", m.id).select(MEMBER_COLS).single();
    if (error) throw error;
    if (m.role !== body.role) {
      await logTeam(tenantId, actor, "team.role", m.id,
        `Cambió el rol de ${m.email} de ${ROLES[m.role].label} a ${ROLES[body.role].label}`);
    }
    return json({ ok: true, member: publicMember(row as Member) });
  }

  if (action === "remove") {
    const m = await loadMember();
    if (!m) return json({ ok: true }); // ya no estaba
    const { error } = await admin.from("tenant_members").delete().eq("id", m.id);
    if (error) throw error;
    await logTeam(tenantId, actor, "team.remove", m.id,
      m.status === "active" ? `Quitó el acceso a ${m.email}` : `Canceló la invitación de ${m.email}`);
    return json({ ok: true });
  }

  return fail("Acción desconocida.", "bad_request", 400);
}

// ── Acciones de la persona invitada ────────────────────────────────────────

async function inviteByToken(token: unknown) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const { data } = await admin.from("tenant_members").select(MEMBER_COLS)
    .eq("invite_token_hash", await hashToken(token)).maybeSingle();
  return data as Member | null;
}

const inviteProblem = (m: Member | null) => {
  if (!m) return fail("Este enlace no funciona. Puede que esté incompleto o que ya lo hayan cambiado por uno nuevo.", "invalid");
  if (m.status !== "invited") return fail("Esta invitación ya se usó.", "used");
  if (!m.invite_expires_at || Date.parse(m.invite_expires_at) < Date.now()) {
    return fail("Esta invitación ya venció. Pídele al dueño de la tienda que te la reenvíe.", "expired");
  }
  return null;
};

async function activate(m: Member, userId: string) {
  const { data, error } = await admin.from("tenant_members").update({
    user_id: userId,
    status: "active",
    accepted_at: new Date().toISOString(),
    invite_token_hash: null,
    invite_expires_at: null,
  }).eq("id", m.id).eq("status", "invited").select("id");
  if (error) throw error;
  if (data?.length) {
    await logTeam(m.tenant_id, { id: userId, email: m.email, role: m.role }, "team.accept", m.id,
      `Aceptó la invitación como ${ROLES[m.role].label}`);
  }
}

async function inviteeActions(action: string, body: Record<string, unknown>, req: Request) {
  const m = await inviteByToken(body.token);
  const problem = inviteProblem(m);
  if (problem) return problem;
  const member = m!;
  const store = await storeOf(member.tenant_id);
  if (!store) return fail("Esta tienda ya no existe.", "invalid");
  const plan = await planInfo(store);

  if (action === "preview") {
    const { data: acc } = await admin.rpc("auth_user_by_email", { _email: member.email });
    const account = (acc as { id: string; confirmed: boolean }[] | null)?.[0];
    return json({
      ok: true,
      storeName: store.name,
      role: member.role,
      roleLabel: ROLES[member.role].label,
      roleDescription: ROLES[member.role].description,
      email: member.email,
      hasAccount: !!account?.confirmed,
      paid: plan.paid,
    });
  }

  if (!plan.paid) {
    return fail("Esta tienda ya no tiene un plan con empleados. Pídele al dueño que lo active.", "plan");
  }

  if (action === "accept") {
    const user = await callerOf(req);
    if (!user) return fail("Primero entra con tu cuenta.", "no_session", 401);
    if ((user.email ?? "").toLowerCase() !== member.email) {
      return fail(`Esta invitación es para ${member.email}. Cierra sesión y entra con ese correo.`, "wrong_account");
    }
    if (store.owner_user_id === user.id) return fail("Ya eres el dueño de esta tienda.", "owner_email");
    await activate(member, user.id);
    return json({ ok: true, tenantId: member.tenant_id, storeName: store.name });
  }

  if (action === "create_account") {
    const password = String(body.password ?? "");
    if (password.length < 8) return fail("La contraseña debe tener al menos 8 caracteres.", "weak_password");
    if (password.length > 72) return fail("La contraseña es demasiado larga.", "weak_password");
    const { data: acc } = await admin.rpc("auth_user_by_email", { _email: member.email });
    const account = (acc as { id: string; confirmed: boolean }[] | null)?.[0];
    let userId: string;
    if (account?.confirmed) {
      return fail("Ya tienes cuenta con este correo: entra con tu contraseña.", "has_account");
    } else if (account) {
      // Cuenta que nunca confirmó su correo: el enlace del correo lo prueba.
      const { error } = await admin.auth.admin.updateUserById(account.id, { password, email_confirm: true });
      if (error) throw error;
      userId = account.id;
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: member.email,
        password,
        email_confirm: true,
        user_metadata: { staff_of: member.tenant_id },
      });
      if (error) {
        if (/registered|exists/i.test(error.message)) return fail("Ya tienes cuenta con este correo: entra con tu contraseña.", "has_account");
        throw error;
      }
      userId = data.user.id;
    }
    await activate(member, userId);
    return json({ ok: true, email: member.email, tenantId: member.tenant_id, storeName: store.name });
  }

  return fail("Acción desconocida.", "bad_request", 400);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return fail("Método no permitido.", "bad_request", 405);
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "");
    if (["preview", "accept", "create_account"].includes(action)) return await inviteeActions(action, body, req);
    const user = await callerOf(req);
    if (!user) return fail("Tu sesión terminó. Vuelve a entrar.", "no_session", 401);
    return await ownerActions(action, body, user);
  } catch (e) {
    console.error("[store-staff] error", (e as Error)?.message ?? e);
    return fail("Algo falló de nuestro lado. Intenta de nuevo en un momento.", "server", 500);
  }
});
