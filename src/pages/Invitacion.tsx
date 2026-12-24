// Aceptar la invitación a ser empleado de una tienda (enlace del correo:
// /invitacion?t=…). Quien ya tiene cuenta entra con su contraseña o con
// Google; quien no, crea su contraseña aquí mismo. Después abre el panel de
// esa tienda.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import { useGoogleAuthAvailable } from '@/lib/googleAuth';
import { callStaff, clearRoleCache } from '@/lib/staff';

interface Preview {
  storeName: string;
  roleLabel: string;
  roleDescription: string;
  email: string;
  hasAccount: boolean;
  paid: boolean;
}

const Invitacion = () => {
  const [params] = useSearchParams();
  const token = (params.get('t') ?? '').trim();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const googleAvailable = useGoogleAuthAvailable();

  const [preview, setPreview] = useState<Preview | null>(null);
  const [problem, setProblem] = useState<string | null>(token ? null : 'Este enlace no funciona. Puede que esté incompleto: copia el enlace completo del correo.');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    callStaff({ action: 'preview', token }).then((out) => {
      if (!alive) return;
      if (!out.ok) setProblem(out.error ?? 'Este enlace no funciona.');
      else setPreview(out as unknown as Preview);
    });
    return () => {
      alive = false;
    };
  }, [token]);

  const openPanel = useCallback((tenantId: string, userId: string) => {
    clearRoleCache(userId);
    localStorage.setItem('selectedTenantId', tenantId);
    // Carga completa: el panel vuelve a leer en qué tiendas trabaja.
    window.location.assign('/dashboard');
  }, []);

  const accept = useCallback(async (u: User) => {
    setWorking(true);
    setError(null);
    const out = await callStaff({ action: 'accept', token });
    if (!out.ok) {
      setWorking(false);
      setError(out.error ?? 'No se pudo aceptar la invitación.');
      return;
    }
    openPanel(out.tenantId as string, u.id);
  }, [token, openPanel]);

  const signInAndAccept = async () => {
    if (!preview || !password) return;
    setWorking(true);
    setError(null);
    const { data, error: e } = await supabase.auth.signInWithPassword({ email: preview.email, password });
    if (e || !data.user) {
      setWorking(false);
      setError('La contraseña no es correcta. Si no la recuerdas, toca «¿Olvidaste tu contraseña?».');
      return;
    }
    await accept(data.user);
  };

  const createAndAccept = async () => {
    if (!preview) return;
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== password2) {
      setError('Las dos contraseñas no coinciden.');
      return;
    }
    setWorking(true);
    setError(null);
    const out = await callStaff({ action: 'create_account', token, password });
    if (!out.ok) {
      setWorking(false);
      setError(out.error ?? 'No se pudo crear tu cuenta.');
      if (out.code === 'has_account') setPreview({ ...preview, hasAccount: true });
      return;
    }
    const { data, error: e } = await supabase.auth.signInWithPassword({ email: preview.email, password });
    if (e || !data.user) {
      // La cuenta ya quedó creada y con acceso: que entre normal.
      navigate('/auth');
      return;
    }
    openPanel(out.tenantId as string, data.user.id);
  };

  const signOut = async () => {
    setWorking(true);
    await supabase.auth.signOut();
    setWorking(false);
    setError(null);
  };

  const sessionEmail = user?.email?.toLowerCase() ?? null;
  const sameAccount = !!preview && sessionEmail === preview.email;

  const card = (body: ReactNode) => (
    <main className="flex min-h-screen items-center justify-center bg-[#f8fafc] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm ring-1 ring-black/5">
        <img src="/assets/toogo-logo.png" alt="Toogo" className="mx-auto mb-8 h-10 w-auto" />
        {body}
      </div>
    </main>
  );

  if (problem) {
    return card(
      <div className="text-center">
        <h1 className="mb-3 text-2xl font-semibold text-gray-900">Esta invitación no funciona</h1>
        <p className="mb-8 text-base leading-relaxed text-gray-600">{problem}</p>
        <Button asChild variant="outline"><Link to="/auth">Ir a iniciar sesión</Link></Button>
      </div>,
    );
  }

  if (!preview || authLoading) {
    return card(
      <div className="flex justify-center py-8">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>,
    );
  }

  const intro = (
    <div className="mb-6 text-center">
      <h1 className="mb-3 text-2xl font-semibold text-gray-900">Te invitaron a {preview.storeName}</h1>
      <p className="text-base leading-relaxed text-gray-600">
        Vas a ayudar en la tienda como <strong>{preview.roleLabel}</strong>. {preview.roleDescription}
      </p>
    </div>
  );

  const errorBox = error && (
    <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>
  );

  if (!preview.paid) {
    return card(
      <>
        {intro}
        <p className="text-center text-base leading-relaxed text-gray-600">
          Esta tienda ya no tiene un plan con empleados. Pídele al dueño que lo active y vuelve a abrir este enlace.
        </p>
      </>,
    );
  }

  // Ya hay sesión.
  if (user) {
    if (sameAccount) {
      return card(
        <>
          {intro}
          {errorBox}
          <Button className="w-full" onClick={() => accept(user)} disabled={working}>
            {working ? 'Un momento…' : 'Aceptar invitación'}
          </Button>
        </>,
      );
    }
    return card(
      <>
        {intro}
        <p className="mb-6 text-center text-sm leading-relaxed text-gray-600">
          Entraste con <strong>{user.email}</strong>, pero la invitación es para <strong>{preview.email}</strong>.
        </p>
        <Button className="w-full" variant="outline" onClick={signOut} disabled={working}>
          Cerrar sesión y continuar
        </Button>
      </>,
    );
  }

  const google = googleAvailable && (
    <>
      <div className="my-5 flex items-center gap-3 text-xs text-gray-400">
        <span className="h-px flex-1 bg-gray-200" />o<span className="h-px flex-1 bg-gray-200" />
      </div>
      <GoogleSignInButton
        redirectTo={window.location.href}
        onSignedIn={(u) => {
          if ((u.email ?? '').toLowerCase() !== preview.email) {
            setError(`Entraste con ${u.email}, pero la invitación es para ${preview.email}.`);
            return;
          }
          accept(u);
        }}
        onError={setError}
        disabled={working}
      />
    </>
  );

  return card(
    <>
      {intro}
      {errorBox}
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (preview.hasAccount) signInAndAccept();
          else createAndAccept();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="inv-email">Correo</Label>
          <Input id="inv-email" type="email" value={preview.email} readOnly className="bg-gray-50" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="inv-pass">{preview.hasAccount ? 'Tu contraseña de Toogo' : 'Crea tu contraseña'}</Label>
          <Input
            id="inv-pass"
            type="password"
            autoComplete={preview.hasAccount ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={preview.hasAccount ? '' : 'Al menos 8 caracteres'}
          />
        </div>
        {!preview.hasAccount && (
          <div className="space-y-2">
            <Label htmlFor="inv-pass2">Escríbela otra vez</Label>
            <Input
              id="inv-pass2"
              type="password"
              autoComplete="new-password"
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
            />
          </div>
        )}
        <Button type="submit" className="w-full" disabled={working || !password}>
          {working ? 'Un momento…' : preview.hasAccount ? 'Entrar y aceptar' : 'Crear mi cuenta y aceptar'}
        </Button>
        {preview.hasAccount && (
          <p className="text-center text-sm">
            <Link to="/auth" className="text-primary hover:underline">¿Olvidaste tu contraseña?</Link>
          </p>
        )}
      </form>
      {google}
    </>,
  );
};

export default Invitacion;
