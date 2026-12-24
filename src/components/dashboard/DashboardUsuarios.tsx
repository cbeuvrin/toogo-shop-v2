// Usuarios de la tienda: el dueño invita a su equipo por correo y le da un rol
// (Administrador, Ventas o Catálogo). Solo en planes pagados. Todo pasa por la
// función store-staff; los permisos de cada rol los pone la base. Abajo, el
// historial de lo que hace el equipo.
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useTenantContext } from "@/contexts/TenantContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { callStaff, STAFF_ROLES, timeAgo, type StaffRole } from "@/lib/staff";
import DashboardStaffActivity from "@/components/dashboard/DashboardStaffActivity";

interface Member {
  id: string;
  email: string;
  role: StaffRole;
  status: "invited" | "active";
  invitedAt: string;
  acceptedAt: string | null;
  lastSeenAt?: string | null;
  expired: boolean;
}

interface ListState {
  members: Member[];
  paid: boolean;
  plan: string;
  limit: number;
  used: number;
}

const ROLE_ORDER: StaffRole[] = ["admin", "ventas", "catalogo"];

const openPlans = () => window.dispatchEvent(new CustomEvent("toogo:open-panel", { detail: "mi-plan" }));

const DashboardUsuarios = () => {
  const { user } = useAuth();
  const { currentTenantId, access } = useTenantContext();
  const { toast } = useToast();
  const [state, setState] = useState<ListState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("ventas");
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Enlace recién creado (solo se puede mostrar justo después de invitar o reenviar).
  const [lastLink, setLastLink] = useState<{ email: string; link: string; emailSent: boolean } | null>(null);
  // Sube cada vez que cambia el equipo, para que el historial se vuelva a cargar.
  const [activityKey, setActivityKey] = useState(0);

  const load = useCallback(async () => {
    if (!currentTenantId) return;
    const out = await callStaff({ action: "list", tenantId: currentTenantId });
    if (!out.ok) {
      setLoadError(out.error ?? "No pude cargar los usuarios.");
      return;
    }
    setLoadError(null);
    setState({
      members: out.members as Member[],
      paid: out.paid as boolean,
      plan: out.plan as string,
      limit: out.limit as number,
      used: out.used as number,
    });
  }, [currentTenantId]);

  useEffect(() => {
    setState(null);
    setLastLink(null);
    load();
  }, [load]);

  const fail = (msg?: string) =>
    toast({ title: "No se pudo", description: msg ?? "Intenta de nuevo en un momento.", variant: "destructive" });

  const invite = async () => {
    if (!currentTenantId || sending) return;
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      fail("Escribe un correo válido.");
      return;
    }
    setSending(true);
    const out = await callStaff({ action: "invite", tenantId: currentTenantId, email: clean, role });
    setSending(false);
    if (!out.ok) {
      fail(out.error);
      return;
    }
    setEmail("");
    setLastLink({ email: clean, link: out.link as string, emailSent: out.emailSent as boolean });
    setActivityKey((k) => k + 1);
    await load();
  };

  const resend = async (m: Member) => {
    if (!currentTenantId) return;
    setBusyId(m.id);
    const out = await callStaff({ action: "resend", tenantId: currentTenantId, memberId: m.id });
    setBusyId(null);
    if (!out.ok) {
      fail(out.error);
      return;
    }
    setLastLink({ email: m.email, link: out.link as string, emailSent: out.emailSent as boolean });
    setActivityKey((k) => k + 1);
    await load();
  };

  const changeRole = async (m: Member, next: StaffRole) => {
    if (!currentTenantId || next === m.role) return;
    setBusyId(m.id);
    const out = await callStaff({ action: "set_role", tenantId: currentTenantId, memberId: m.id, role: next });
    setBusyId(null);
    if (!out.ok) {
      fail(out.error);
      return;
    }
    toast({ title: "Rol cambiado", description: `${m.email} ahora es ${STAFF_ROLES[next].label}.` });
    setActivityKey((k) => k + 1);
    await load();
  };

  const remove = async (m: Member) => {
    if (!currentTenantId) return;
    setBusyId(m.id);
    const out = await callStaff({ action: "remove", tenantId: currentTenantId, memberId: m.id });
    setBusyId(null);
    if (!out.ok) {
      fail(out.error);
      return;
    }
    if (lastLink?.email === m.email) setLastLink(null);
    toast({ title: "Acceso quitado", description: `${m.email} ya no puede entrar a tu tienda.` });
    setActivityKey((k) => k + 1);
    await load();
  };

  const copyLink = async () => {
    if (!lastLink) return;
    try {
      await navigator.clipboard.writeText(lastLink.link);
      toast({ title: "Enlace copiado", description: "Pégalo en WhatsApp o donde quieras mandárselo." });
    } catch {
      fail("No pude copiarlo. Mantén presionado el enlace para copiarlo.");
    }
  };

  const header = (
    <div>
      <h1 className="text-2xl font-semibold md:text-3xl">Usuarios</h1>
      <p className="text-muted-foreground">Invita a tu equipo para que te ayude con la tienda. Cada quien ve solo lo de su rol.</p>
    </div>
  );

  if (loadError) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardContent className="space-y-4 pt-6">
            <p className="text-sm text-muted-foreground">{loadError}</p>
            <Button variant="outline" onClick={load}>Intentar de nuevo</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex h-48 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  if (!state.paid) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Disponible en el plan Basic</CardTitle>
            <CardDescription>
              Con el plan Basic puedes invitar hasta 3 personas y con el Premium hasta 10. A cada una le das un rol: Administrador, Ventas o Catálogo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={openPlans}>Ver planes</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const full = state.used >= state.limit;

  return (
    <div className="space-y-6">
      {header}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Invitar a alguien</CardTitle>
          <CardDescription>
            Le mandamos un correo con un enlace. Si no tiene cuenta en Toogo, ahí crea su contraseña.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[1fr_220px_auto] md:items-end">
            <div className="space-y-2">
              <Label htmlFor="staff-email">Correo</Label>
              <Input
                id="staff-email"
                type="email"
                inputMode="email"
                autoComplete="off"
                placeholder="nombre@correo.com"
                value={email}
                disabled={full || sending}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") invite(); }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-role">Rol</Label>
              <Select value={role} onValueChange={(v) => setRole(v as StaffRole)} disabled={full || sending}>
                <SelectTrigger id="staff-role"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLE_ORDER.map((r) => <SelectItem key={r} value={r}>{STAFF_ROLES[r].label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={invite} disabled={full || sending || !email.trim()}>
              {sending ? "Enviando…" : "Enviar invitación"}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">{STAFF_ROLES[role].description}</p>
          <p className="text-sm text-muted-foreground">
            {full
              ? state.plan === "basic"
                ? `Ya tienes los ${state.limit} usuarios de tu plan. Con el plan Premium puedes tener hasta 10.`
                : `Ya tienes los ${state.limit} usuarios de tu plan.`
              : `Usuarios: ${state.used} de ${state.limit}.`}
            {full && state.plan === "basic" && (
              <Button variant="link" className="h-auto px-1 py-0" onClick={openPlans}>Ver planes</Button>
            )}
          </p>

          {lastLink && (
            <div className="rounded-lg bg-muted/60 p-4 text-sm">
              <p className="mb-2">
                {lastLink.emailSent
                  ? <>Listo, le mandamos la invitación a <strong>{lastLink.email}</strong>. Si no le llega, revisa que busque en spam, o mándale este enlace por WhatsApp:</>
                  : <>No pude mandar el correo a <strong>{lastLink.email}</strong>. Mándale este enlace por WhatsApp para que acepte:</>}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="block min-w-0 flex-1 truncate rounded bg-background px-2 py-1.5 text-xs">{lastLink.link}</code>
                <Button variant="outline" size="sm" onClick={copyLink}>Copiar enlace</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Tu equipo</CardTitle>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {access === "owner" && user?.email && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{user.email}</p>
                <p className="text-sm text-muted-foreground">Tú</p>
              </div>
              <Badge variant="outline">Dueño</Badge>
            </div>
          )}
          {state.members.length === 0 && (
            <p className="px-6 py-4 text-sm text-muted-foreground">Todavía no has invitado a nadie.</p>
          )}
          {state.members.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{m.email}</p>
                <p className="text-sm text-muted-foreground">
                  {m.status === "active"
                    ? m.lastSeenAt ? `Ya tiene acceso · Última vez ${timeAgo(m.lastSeenAt)}` : "Ya tiene acceso"
                    : m.expired
                      ? "La invitación venció"
                      : "Invitación enviada, falta que la acepte"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <Select value={m.role} onValueChange={(v) => changeRole(m, v as StaffRole)} disabled={busyId === m.id}>
                  <SelectTrigger className="h-9 w-[132px] sm:w-[160px]" aria-label={`Rol de ${m.email}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLE_ORDER.map((r) => <SelectItem key={r} value={r}>{STAFF_ROLES[r].label}</SelectItem>)}
                  </SelectContent>
                </Select>
                {m.status === "invited" && (
                  <Button variant="outline" size="sm" onClick={() => resend(m)} disabled={busyId === m.id}>Reenviar</Button>
                )}
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="sm" className="px-2 text-red-600 hover:bg-red-50 hover:text-red-700 sm:px-3" disabled={busyId === m.id}>
                      Quitar
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>¿Quitar a {m.email}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        {m.status === "active"
                          ? "Pierde el acceso a tu tienda en este momento. Su cuenta de Toogo no se borra."
                          : "La invitación deja de funcionar."}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={() => remove(m)}>Quitar</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {currentTenantId && (access === "owner" || access === "superadmin") && (
        <DashboardStaffActivity
          tenantId={currentTenantId}
          memberEmails={state.members.map((m) => m.email)}
          currentUserId={user?.id}
          ownerEmail={access === "owner" ? user?.email?.toLowerCase() : undefined}
          refreshKey={activityKey}
        />
      )}
    </div>
  );
};

export default DashboardUsuarios;
