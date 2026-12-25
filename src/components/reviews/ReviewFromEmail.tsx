// Liga del correo «¿Qué te pareció tu compra?» (?resena=<token>, y si tocó una
// estrella: &p=<producto>&e=<1-5>, o &s=<1-5> la de la tienda): abre una ventana
// que pregunta primero cómo lo atendió la tienda y luego por lo que compró.
// Las reseñas llevan «Compró este producto»; la opinión de la tienda solo se
// puede dar desde aquí. Usa los colores del diseño de la tienda.
import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { getProductDetailTheme } from '@/templates/productDetail/themes';
import {
  STORE_TAGS, isToken, loadReviewRequest, submitReview, submitStoreReview, SUBMIT_TEXT,
  type ReviewRequest, type StoreTag, type SubmitResult,
} from '@/lib/reviews';
import { RATING_WORD, StarPicker } from './ProductReviews';

// Una vez por liga (React en desarrollo corre los efectos dos veces).
const handled = new Set<string>();

interface Draft {
  rating: number;
  comment: string;
  /** Ya la mandó (en esta ventana o antes). */
  sent: boolean;
}

interface ShopDraft extends Draft {
  tags: StoreTag[];
}

const NO_SHOP: ShopDraft = { rating: 0, comment: '', tags: [], sent: false };

export const ReviewFromEmail = ({ tenantId, templateId }: { tenantId?: string | null; templateId?: string | null }) => {
  const { toast } = useToast();
  const theme = useMemo(() => getProductDetailTheme(templateId), [templateId]);
  const [token, setToken] = useState<string | null>(null);
  const [req, setReq] = useState<ReviewRequest | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [shop, setShop] = useState<ShopDraft>(NO_SHOP);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<SubmitResult | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    const url = new URL(window.location.href);
    const t = url.searchParams.get('resena');
    if (!isToken(t) || handled.has(t)) return;
    handled.add(t);
    const pick = url.searchParams.get('p');
    const stars = Number(url.searchParams.get('e'));
    const shopStars = Number(url.searchParams.get('s'));
    // Que recargar la página no lo vuelva a abrir.
    ['resena', 'p', 'e', 's'].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);

    void loadReviewRequest(tenantId, t).then((r) => {
      if (!r) {
        toast({ title: 'Esta liga ya no funciona', description: 'Puedes dejar tu reseña desde la página del producto.' });
        return;
      }
      if (!r.enabled) {
        toast({ title: 'Esta tienda ya no está recibiendo reseñas', description: 'Gracias por tu compra.' });
        return;
      }
      const d: Record<string, Draft> = {};
      for (const i of r.items) d[i.product_id] = { rating: i.rating ?? 0, comment: i.comment ?? '', sent: i.rating != null };
      // Tocó una estrella en el correo: esa calificación ya va puesta.
      if (pick && d[pick] && stars >= 1 && stars <= 5) d[pick] = { ...d[pick], rating: Math.round(stars), sent: false };
      let sh: ShopDraft = r.shop
        ? { rating: r.shop.rating, comment: r.shop.comment ?? '', tags: r.shop.tags ?? [], sent: true }
        : NO_SHOP;
      if (shopStars >= 1 && shopStars <= 5) sh = { ...sh, rating: Math.round(shopStars), sent: false };
      setToken(t);
      setReq(r);
      setName(r.name ?? '');
      setDrafts(d);
      setShop(sh);
      setOpen(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  if (!req || !tenantId || !token) return null;

  const set = (id: string, p: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...p, sent: false } }));
  const setS = (p: Partial<ShopDraft>) => setShop((x) => ({ ...x, ...p, sent: false }));
  const toSend = req.items.filter((i) => drafts[i.product_id]?.rating > 0 && !drafts[i.product_id]?.sent);
  const shopToSend = shop.rating > 0 && !shop.sent;
  const total = toSend.length + (shopToSend ? 1 : 0);
  const ready = name.trim().length > 0 && total > 0;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || sending) return;
    setSending(true);
    setError(null);
    let bad: SubmitResult | null = null;
    if (shopToSend) {
      const r = await submitStoreReview(tenantId, token, { name, rating: shop.rating, tags: shop.tags, comment: shop.comment });
      if (r === 'ok') setShop((x) => ({ ...x, sent: true }));
      else bad = r;
    }
    for (const i of toSend) {
      const d = drafts[i.product_id];
      const r = await submitReview(tenantId, i.product_id, { name, email: '', rating: d.rating, comment: d.comment }, token);
      if (r === 'ok') setDrafts((x) => ({ ...x, [i.product_id]: { ...x[i.product_id], sent: true } }));
      else bad = bad ?? r;
    }
    setSending(false);
    if (bad) setError(bad);
    else setDone(true);
  };

  const field = `w-full ${theme.buttonRadius} border ${theme.borderColor} ${theme.surfaceBg} ${theme.textPrimary} px-3 py-2.5 text-sm placeholder:opacity-60 focus:outline-none focus:ring-1 focus:ring-current`;
  const one = req.items.length === 1;
  const store = req.store || 'la tienda';

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className={`${theme.pageBg} ${theme.fontFamily} ${theme.textPrimary} w-[95vw] max-w-lg max-h-[92vh] overflow-y-auto p-0 ${theme.buttonRadius} border-0`}>
        <DialogClose asChild>
          <button className={`absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center ${theme.buttonRadius} ${theme.surfaceBg} hover:opacity-80`} aria-label="Cerrar">
            <X className={`h-4 w-4 ${theme.textPrimary}`} />
          </button>
        </DialogClose>
        <div className="p-5 sm:p-7">
          <DialogTitle className={`${theme.headingFont} pr-10 text-xl font-semibold sm:text-2xl`}>
            {done ? '¡Gracias!' : '¿Qué te pareció tu compra?'}
          </DialogTitle>
          <DialogDescription className={`mt-2 text-sm ${theme.textSecondary}`}>
            {done
              ? `Lo que nos contaste saldrá en la tienda cuando ${store} lo revise.`
              : req.items.length === 0 ? `Cuéntanos cómo te atendió ${store}.`
                : one ? 'Cuéntanos cómo te atendieron y califica tu producto. Puedes contestar solo una parte.'
                  : 'Cuéntanos cómo te atendieron y califica lo que compraste. Puedes contestar solo una parte.'}
          </DialogDescription>

          {done ? (
            <button type="button" onClick={() => setOpen(false)} className={`${theme.buttonPrimary} mt-6 w-full px-5 py-3 text-sm`}>
              Seguir viendo la tienda
            </button>
          ) : (
            <form onSubmit={send} className="mt-5 space-y-5">
              <div className={`${theme.buttonRadius} border ${theme.borderColor} p-3 sm:p-4`}>
                <p className="text-sm font-medium">¿Cómo te atendió {store}?</p>
                <p className={`text-xs ${theme.textSecondary}`}>Entrega, atención y empaque.</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3">
                  <StarPicker value={shop.rating} onChange={(n) => setS({ rating: n })} size={28} label={`Calificación de ${store}`} />
                  {shop.rating > 0 && <span className={`text-xs ${theme.textSecondary}`}>{shop.sent ? 'Ya la mandaste' : RATING_WORD[shop.rating]}</span>}
                </div>
                {shop.rating > 0 && (
                  <>
                    <div role="group" aria-label="Lo que destacas" className="mt-3 flex flex-wrap gap-2">
                      {STORE_TAGS.map((x) => {
                        const on = shop.tags.includes(x.id);
                        return (
                          <button
                            key={x.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setS({ tags: on ? shop.tags.filter((y) => y !== x.id) : [...shop.tags, x.id] })}
                            className={`rounded-full px-3 py-1.5 text-sm ${on ? 'border-2 border-current font-semibold' : `border ${theme.borderColor} ${theme.textSecondary}`}`}
                          >
                            {on ? '✓ ' : ''}{x.label}
                          </button>
                        );
                      })}
                    </div>
                    <textarea
                      className={`${field} mt-3 min-h-[72px] resize-y`}
                      value={shop.comment}
                      onChange={(e) => setS({ comment: e.target.value })}
                      maxLength={1000}
                      placeholder="Cuéntales a otros cómo te atendieron (opcional)"
                      aria-label={`Comentario sobre ${store}`}
                    />
                  </>
                )}
              </div>
              {req.items.length > 0 && <ul className="space-y-4">
                {req.items.map((i) => {
                  const d = drafts[i.product_id];
                  return (
                    <li key={i.product_id} className={`${theme.buttonRadius} border ${theme.borderColor} p-3 sm:p-4`}>
                      <div className="flex items-center gap-3">
                        {i.image
                          ? <img src={i.image} alt="" className={`h-14 w-14 shrink-0 object-cover ${theme.buttonRadius}`} />
                          : <div className={`h-14 w-14 shrink-0 ${theme.surfaceBg} ${theme.buttonRadius}`} />}
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-medium">{i.title}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3">
                            <StarPicker value={d.rating} onChange={(n) => set(i.product_id, { rating: n })} size={26} label={`Calificación de ${i.title}`} />
                            {d.rating > 0 && <span className={`text-xs ${theme.textSecondary}`}>{d.sent ? 'Ya la mandaste' : RATING_WORD[d.rating]}</span>}
                          </div>
                        </div>
                      </div>
                      {d.rating > 0 && (
                        <textarea
                          className={`${field} mt-3 min-h-[72px] resize-y`}
                          value={d.comment}
                          onChange={(e) => set(i.product_id, { comment: e.target.value })}
                          maxLength={1000}
                          placeholder="Tu comentario (opcional)"
                          aria-label={`Comentario de ${i.title}`}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>}
              <label className="block space-y-1.5">
                <span className="text-sm">Tu nombre</span>
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" placeholder="Así sale en la reseña" />
              </label>
              {error && <p role="alert" className={`text-sm ${theme.textAccent}`}>{SUBMIT_TEXT[error]}</p>}
              <button type="submit" disabled={!ready || sending} className={`${theme.buttonPrimary} w-full px-5 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-50`}>
                {sending ? 'Mandando…' : total > 1 ? `Mandar mis ${total} calificaciones` : 'Mandar mi calificación'}
              </button>
              <p className={`text-xs ${theme.textSecondary}`}>Sale con tu nombre, nunca con tu correo, cuando la tienda lo revisa.</p>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
