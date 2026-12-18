import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/components/AuthProvider';
import { emailExists, sendCode, signIn, verifyAndSignUp } from './studioAccount';
import { PRIMARY_BTN } from './ChatUI';
import type { CreateProgress, CreateStepId, StepStatus } from './studioCreate';

// Último paso del Estudio: cuenta (nueva o existente) y luego la creación.

export const AccountWidget = ({ onReady }: { onReady: () => void }) => {
  const { user, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [terms, setTerms] = useState(false);
  const [code, setCode] = useState('');
  const [phase, setPhase] = useState<'form' | 'code'>('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mientras se verifica el código, la sesión ya queda iniciada un instante antes
  // de que arranque la creación: no mostrar el botón "Crear mi tienda" en ese parpadeo.
  if (user && !busy) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-gray-600">
          La vas a crear con tu cuenta <b>{user.email}</b>.
        </p>
        <Button className={PRIMARY_BTN} onClick={onReady}>
          Crear mi tienda
        </Button>
        <button className="w-full text-center text-xs text-gray-500 underline" onClick={() => signOut()}>
          Usar otra cuenta
        </button>
      </div>
    );
  }

  const digits = phone.replace(/\D/g, '');
  const formOk = /\S+@\S+\.\S+/.test(email) && password.length >= 6 && digits.length === 10 && terms;

  const submitForm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (await emailExists(email.trim())) {
        // Ya es cliente: entra con su contraseña y sigue (puede tener varias tiendas).
        const err = await signIn(email.trim(), password);
        if (err) setError(`Ese correo ya tiene cuenta. ${err}`);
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
      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Tu correo" autoComplete="email" autoFocus />
      <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Contraseña (mínimo 6)" autoComplete="new-password" />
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
      {error && <p className="text-xs text-red-600">{error}</p>}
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
