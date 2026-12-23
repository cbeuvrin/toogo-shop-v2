import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTenantContext } from '@/contexts/TenantContext';
import { copyText, facebookShareUrl, recordActivation, useActivation, whatsappShareUrl } from '@/lib/activation';

// Compartir la liga de la tienda (WhatsApp, Facebook o copiarla). Cuenta para
// el paso «Comparte tu tienda» de la activación.
export const ShareStoreLinks = () => {
  const { currentTenantId, availableTenants } = useTenantContext();
  const activation = useActivation(currentTenantId);
  const tenant = availableTenants.find((t) => t.id === currentTenantId);
  const url = tenant?.primary_host ? `https://${tenant.primary_host}` : activation?.store_url ?? null;
  const name = tenant?.name ?? activation?.store_name ?? null;
  const [copied, setCopied] = useState<boolean | null>(null);

  if (!currentTenantId || !url) return null;

  const shared = (channel: 'whatsapp' | 'facebook' | 'copy') =>
    void recordActivation(currentTenantId, { action: 'shared', value: channel });

  const btn = 'rounded-full px-4 py-2 text-sm font-medium transition';
  return (
    <Card>
      <CardHeader>
        <CardTitle>Comparte tu tienda</CardTitle>
        <CardDescription>Manda la liga a tus clientes por WhatsApp o publícala en tus redes.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="break-all rounded-xl bg-muted px-4 py-3 text-sm font-medium">{url.replace(/^https?:\/\//, '')}</p>
        <div className="flex flex-wrap gap-2">
          <button
            className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90`}
            onClick={() => { window.open(whatsappShareUrl(name, url), '_blank', 'noopener'); shared('whatsapp'); }}
          >
            Por WhatsApp
          </button>
          <button
            className={`${btn} bg-white text-gray-800 ring-1 ring-black/10 hover:bg-gray-50`}
            onClick={() => { window.open(facebookShareUrl(url), '_blank', 'noopener,width=640,height=560'); shared('facebook'); }}
          >
            Facebook
          </button>
          <button
            className={`${btn} bg-white text-gray-800 ring-1 ring-black/10 hover:bg-gray-50`}
            onClick={() => {
              void copyText(url).then((ok) => {
                setCopied(ok);
                if (ok) shared('copy');
                window.setTimeout(() => setCopied(null), 2200);
              });
            }}
          >
            {copied === null ? 'Copiar la liga' : copied ? 'Liga copiada' : 'No se pudo copiar'}
          </button>
        </div>
      </CardContent>
    </Card>
  );
};
