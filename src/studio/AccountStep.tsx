import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/components/AuthProvider';
import { canUseGoogleHere, useGoogleAuthAvailable } from '@/lib/googleAuth';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import { emailStatus, ONE_STORE_MSG, ownStore, savePhone, sendCode, signIn, verifyAndSignUp, type EmailStatus } from './studioAccount';
import { PRIMARY_BTN } from './ChatUI';
import { dashboardHandshakeUrl, type CreateProgress, type CreateStepId, type StepStatus } from './studioCreate';

// Último paso del Estudio: cuenta (nueva o existente) y luego la creación.

interface AccountWidgetProps {
  onReady: () => void;
  /** Justo antes de ir a Google: guardar lo que no debe perderse en la ida y vuelta. */
  onBeforeGoogle?: () => void;
}

export const AccountWidget = ({ onReady, onBeforeGoogle }: AccountWidgetProps) => {
  const { user, signOut } = useAuth();
  const googleAvailable = useGoogleAuthAvailable();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [terms, setTerms] = useState(false);
  const [code, setCode] = useState('');
  const [phase, setPhase] = useState<'form' | 'code'>('form');
  const [busy, setBusy] = useState(false);
  const [savingPhone, setSavingPhone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo que se sabe del correo escrito (se revisa al terminar de escribirlo).
  const [checked, setChecked] = useState<(EmailStatus & { email: string }) | null>(null);
  // Con sesión iniciada: si esa cuenta ya es dueña de una tienda.
  const [store, setStore] = useState<{ userId: string; has: boolean; host: string | null } | null>(null);

  const typed = email.trim().toLowerCase();
  const emailOk = /\S+@\S+\.\S+/.test(typed);
  const known = checked && checked.email === typed ? checked : null;

  useEffect(() => {
    if (!emailOk) return;
    let off = false;
    const t = setTimeout(() => {
      emailStatus(typed).then((st) => { if (!off) setChecked({ ...st, email: typed }); });
    }, 500);
    return () => { off = true; clearTimeout(t); };
  }, [typed, emailOk]);

  useEffect(() => {
    if (!user) return;
    let off = false;
    ownStore(user.id).then((r) => { if (!off) setStore({ userId: user.id, has: !!r, host: r?.host ?? null }); });
    return () => { off = true; };
  }, [user?.id]);

  // Mientras se verifica el código, la sesión ya queda iniciada un instante antes
  // de que arranque la creación: no mostrar el botón "Crear mi tienda" en ese parpadeo.
  // Quien entró con Google no trae teléfono: se le pide antes de crear.
  const needsPhone = !!user && !user.user_metadata?.phone;
  const digits = phone.replace(/\D/g, '');

  // Con su propio estado: con `busy` la vista de sesión iniciada se ocultaría.
  const createWithPhone = async () => {
    setSavingPhone(true);
    setError(null);
    const err = await savePhone(`+52${digits}`);
    setSavingPhone(false);
    if (err) setError(err);
    else onReady();
  };

  const storeChecked = !!user && store?.userId === user.id;

  if (user && !busy && storeChecked && store?.has) {
    const goPanel = async () => {
      if (store.host) window.location.href = await dashboardHandshakeUrl(store.host);
    };
    return (
      <div className="space-y-3">
        <p className="text-sm text-gray-600">
          Tu cuenta <b>{user.email}</b> ya tiene una tienda{store.host ? <> (<b>{store.host}</b>)</> : null}. {ONE_STORE_MSG}
        </p>
        <Button className={PRIMARY_BTN} onClick={() => signOut()}>
          Usar otro correo
        </Button>
        {store.host && (
          <button className="w-full text-center text-xs text-gray-500 underline" onClick={goPanel}>
            Ir a mi panel
          </button>
        )}
      </div>
    );
  }

  if (user && !busy) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-gray-600">
          La vas a crear con tu cuenta <b>{user.email}</b>.
        </p>
        {needsPhone && (
          <>
            <div className="flex items-center gap-2">
              <span className="rounded-md border bg-gray-50 px-3 py-2 text-sm text-gray-600">+52</span>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="Tu WhatsApp (10 dígitos)" autoFocus />
            </div>
            <p className="text-[11px] leading-snug text-gray-500">
              Después del registro, desde tu panel, activas hablar con Toogi por WhatsApp.
            </p>
          </>
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
        <Button
          className={PRIMARY_BTN}
          disabled={!storeChecked || (needsPhone && digits.length !== 10) || savingPhone}
          onClick={needsPhone ? createWithPhone : onReady}
        >
          {savingPhone ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Crear mi tienda'}
        </Button>
        <button className="w-full text-center text-xs text-gray-500 underline" onClick={() => signOut()}>
          Usar otra cuenta
        </button>
      </div>
    );
  }

  const formOk = emailOk && !known?.hasStore && password.length >= 6 && digits.length === 10 && terms;

  const submitForm = async () => {
    setBusy(true);
    setError(null);
    try {
      const st = await emailStatus(typed);
      setChecked({ ...st, email: typed });
      if (st.hasStore) {
        setError(`Ese correo ya tiene una tienda. ${ONE_STORE_MSG}`);
        return;
      }
      if (st.exists) {
        // Ya tiene cuenta pero aún sin tienda: entra con su contraseña y sigue.
        const err = await signIn(email.trim(), password);
        if (err) {
          setError(
            `Ese correo ya tiene cuenta. ${err}` +
              (googleAvailable ? ' Si te registraste con Google, entra con el botón de Google.' : ''),
          );
        }
        else onReady();
        return;
      }
      const err = await sendCode(email.trim());
      if (err) setError(err);
      else setPhase('code');
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async () => {
    setBusy(true);
    setError(null);
    const err = await verifyAndSignUp({ email: email.trim(), password, phone: `+52${digits}`, code: code.trim() });
    setBusy(false);
    if (err) setError(err);
    else onReady();
  };

  if (phase === 'code') {
    return (
      <div className="space-y-3">
        <p className="text-sm text-gray-600">Te mandé un código de 6 dígitos a <b>{email}</b>.</p>
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          placeholder="123456"
          className="text-center text-lg tracking-[0.4em]"
          autoFocus
        />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <Button className={PRIMARY_BTN} disabled={code.length !== 6 || busy} onClick={submitCode}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verificar y crear mi tienda'}
        </Button>
        <button className="w-full text-center text-xs text-gray-500 underline" onClick={() => { setPhase('form'); setCode(''); }}>
          Cambiar correo
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {googleAvailable && (
        <>
          {/* Con el botón oficial la sesión llega aquí mismo y esta vista cambia
              sola a «La vas a crear con tu cuenta…» (pide el WhatsApp). */}
          <GoogleSignInButton
            redirectTo={`${window.location.origin}/crear`}
            onBeforeRedirect={onBeforeGoogle}
            onSignedIn={() => setError(null)}
            onError={setError}
            disabled={busy}
            fallbackClassName="h-11 w-full rounded-xl border-gray-300 bg-white text-sm font-medium text-gray-800 hover:bg-gray-50"
          />
          <p className="text-center text-[11px] leading-snug text-gray-500">
            Al continuar con Google aceptas los <Link to="/terminos-condiciones" target="_blank" className="underline">Términos y Condiciones</Link> y el{' '}
            <Link to="/politica-privacidad" target="_blank" className="underline">Aviso de Privacidad</Link>.
          </p>
          <div className="flex items-center gap-3 py-1 text-[11px] text-gray-400">
            <span className="h-px flex-1 bg-gray-200" />o con tu correo<span className="h-px flex-1 bg-gray-200" />
          </div>
        </>
      )}
      <Input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} placeholder="Tu correo" autoComplete="email" autoFocus={!googleAvailable && !canUseGoogleHere()} />
      {known?.hasStore && (
        <p className="text-xs text-red-600">
          Ese correo ya está registrado y ya tiene una tienda. {ONE_STORE_MSG}{' '}
          <Link to="/auth" target="_blank" className="underline">Entrar a mi panel</Link>
        </p>
      )}
      {known?.exists && !known.hasStore && (
        <p className="text-xs text-gray-600">Ese correo ya está registrado. Escribe tu contraseña y crea la tienda con esa cuenta.</p>
      )}
      <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={known?.exists ? 'Tu contraseña' : 'Contraseña (mínimo 6)'} autoComplete={known?.exists ? 'current-password' : 'new-password'} />
      <div className="flex items-center gap-2">
        <span className="rounded-md border bg-gray-50 px-3 py-2 text-sm text-gray-600">+52</span>
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="Tu WhatsApp (10 dígitos)" />
      </div>
      <p className="text-[11px] leading-snug text-gray-500">
        Después del registro, desde tu panel, activas hablar con Toogi por WhatsApp.
      </p>
      <label className="flex items-start gap-2 text-xs text-gray-600">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5" />
        <span>
          Acepto los <Link to="/terminos-condiciones" target="_blank" className="underline">Términos y Condiciones</Link> y el{' '}
          <Link to="/politica-privacidad" target="_blank" className="underline">Aviso de Privacidad</Link>.
        </span>
      </label>
      {error && !known?.hasStore && <p className="text-xs text-red-600">{error}</p>}
      <Button className={PRIMARY_BTN} disabled={!formOk || busy} onClick={submitForm}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continuar'}
      </Button>
      <p className="text-center text-[11px] text-gray-400">Gratis para empezar. No te pedimos tarjeta.</p>
    </div>
  );
};

const STEP_LABELS: Record<CreateStepId, string> = {
  tienda: 'Reservando tu dirección y creando la tienda',
  diseno: 'Aplicando el diseño que elegiste',
  ia: 'Toogi está creando tu logo, banner y productos de ejemplo (tarda como 1 minuto)',
  panel: 'Preparando tu panel',
};
// Si pegó su lista en el paso Productos, se suben los suyos en vez de inventar.
const IA_OWN_PRODUCTS = 'Toogi está subiendo tus productos y creando tu logo y banner (tarda como 1 minuto)';

export const CreatingWidget = ({ progress, ownProducts = false }: { progress: Partial<Record<CreateStepId, CreateProgress>>; ownProducts?: boolean }) => (
  <ul className="space-y-2.5">
    {(Object.keys(STEP_LABELS) as CreateStepId[]).map((id) => {
      const p = progress[id];
      const status: StepStatus = p?.status ?? 'pendiente';
      return (
        <li key={id} className="flex items-start gap-2.5 text-sm">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
            {status === 'listo' && <Check className="h-4 w-4 text-green-600" />}
            {status === 'trabajando' && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
            {status === 'aviso' && <AlertTriangle className="h-4 w-4 text-amber-500" />}
            {status === 'pendiente' && <span className="h-2 w-2 rounded-full bg-gray-300" />}
          </span>
          <span className={status === 'pendiente' ? 'text-gray-400' : 'text-gray-800'}>
            {id === 'ia' && ownProducts ? IA_OWN_PRODUCTS : STEP_LABELS[id]}
            {p?.note && <span className="block text-xs text-amber-700">{p.note}</span>}
          </span>
        </li>
      );
    })}
  </ul>
);
