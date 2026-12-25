// Reseñas en la ficha del producto (la misma en todos los diseños, en la
// ventana y en la página /product/:slug). Con las reseñas apagadas no se ve
// nada. Usa los colores y letras del diseño (themes.ts).
import { useCallback, useEffect, useId, useState } from "react";
import type { ProductDetailTheme } from "@/templates/productDetail/themes";
import {
  EMAIL_RE, SUBMIT_TEXT, loadProductReviews, reviewDate, submitReview,
  type ProductReviewsData, type SubmitResult,
} from "@/lib/reviews";

const STAR_COLOR = "#f5a524";
const SHOW = 3;

const StarShape = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
    <path fill="currentColor" d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z" />
  </svg>
);

/** Cinco estrellas con el promedio relleno (4.5 = cuatro y media). */
export const Stars = ({ value, size = 16 }: { value: number; size?: number }) => {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  const row = (cls: string, style?: React.CSSProperties) => (
    <span className={`flex ${cls}`} style={style}>
      {[0, 1, 2, 3, 4].map((i) => <StarShape key={i} size={size} />)}
    </span>
  );
  return (
    <span className="relative inline-flex align-middle" role="img" aria-label={`${String(value).replace(".", ",")} de 5 estrellas`}>
      {row("opacity-20")}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${pct}%` }}>
        {row("", { color: STAR_COLOR, width: size * 5 })}
      </span>
    </span>
  );
};

/** Elegir de 1 a 5 estrellas (con teclado: flechas). */
export const StarPicker = ({ value, onChange, size = 30, label = "Tu calificación" }: {
  value: number; onChange: (n: number) => void; size?: number; label?: string;
}) => {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-0.5" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={n === 1 ? "1 estrella" : `${n} estrellas`}
          tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); onChange(Math.min(5, (value || 0) + 1)); }
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); onChange(Math.max(1, (value || 1) - 1)); }
          }}
          className="rounded p-0.5 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-current"
          style={{ color: n <= shown ? STAR_COLOR : undefined }}
        >
          <span className={n <= shown ? "" : "opacity-25"}><StarShape size={size} /></span>
        </button>
      ))}
    </div>
  );
};

/** Lo que dice cada calificación al elegirla. */
export const RATING_WORD = ["", "Malo", "Regular", "Bueno", "Muy bueno", "Excelente"];

const plural = (n: number) => (n === 1 ? "1 reseña" : `${n} reseñas`);
const fmtAvg = (n: number) => n.toFixed(1).replace(".", ",");

/** Las reseñas de un producto. `reload` después de mandar una. */
export function useProductReviews(tenantId: string | null | undefined, productId: string | null | undefined) {
  const [data, setData] = useState<ProductReviewsData | null>(null);
  const reload = useCallback(() => {
    let off = false;
    void loadProductReviews(tenantId, productId).then((d) => { if (!off) setData(d); });
    return () => { off = true; };
  }, [tenantId, productId]);
  useEffect(() => {
    setData(null);
    return reload();
  }, [reload]);
  return { data, reload };
}

export const REVIEWS_ANCHOR = "resenas-producto";

/** Junto al título: ★★★★☆ 4,5 · 12 reseñas (lleva a la lista). */
export const ReviewSummary = ({ data, theme }: { data: ProductReviewsData | null; theme: ProductDetailTheme }) => {
  if (!data?.enabled || data.count === 0 || data.avg == null) return null;
  const go = () => document.getElementById(REVIEWS_ANCHOR)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <button type="button" onClick={go} className={`mt-2 inline-flex items-center gap-2 text-xs sm:text-sm ${theme.textSecondary} hover:opacity-80`}>
      <Stars value={data.avg} size={15} />
      <span>{fmtAvg(data.avg)} · {plural(data.count)}</span>
    </button>
  );
};

interface SectionProps {
  tenantId: string;
  productId: string;
  theme: ProductDetailTheme;
  data: ProductReviewsData | null;
}

/** Lista de reseñas aprobadas y el formulario para escribir una. */
export const ProductReviews = ({ tenantId, productId, theme, data }: SectionProps) => {
  const ids = useId();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [comment, setComment] = useState("");
  const [trap, setTrap] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);

  // Otro producto: empieza de cero.
  useEffect(() => {
    setAll(false); setOpen(false); setRating(0); setComment(""); setResult(null);
  }, [productId]);

  if (!data?.enabled) return null;

  const field = `w-full ${theme.buttonRadius} border ${theme.borderColor} ${theme.surfaceBg} ${theme.textPrimary} px-3 py-2.5 text-sm placeholder:opacity-60 focus:outline-none focus:ring-1 focus:ring-current`;
  const ready = rating > 0 && name.trim().length > 0 && EMAIL_RE.test(email.trim());

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || sending) return;
    // Campo invisible: si lo llenó un robot, se hace como que se mandó.
    if (trap) { setResult("ok"); setOpen(false); return; }
    setSending(true);
    const r = await submitReview(tenantId, productId, { name, email, rating, comment });
    setSending(false);
    setResult(r);
    if (r === "ok") { setOpen(false); setRating(0); setComment(""); }
  };

  const items = all ? data.items : data.items.slice(0, SHOW);

  return (
    <section id={REVIEWS_ANCHOR} aria-labelledby={`${ids}-t`} className={`scroll-mt-4 border-t ${theme.borderColor} pt-6 sm:pt-8`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id={`${ids}-t`} className={`${theme.headingFont} ${theme.textPrimary} text-lg font-semibold sm:text-xl`}>Reseñas</h3>
          {data.count > 0 && data.avg != null ? (
            <div className={`mt-1.5 flex items-center gap-2 text-sm ${theme.textSecondary}`}>
              <Stars value={data.avg} size={18} />
              <span><span className={`font-semibold ${theme.textPrimary}`}>{fmtAvg(data.avg)}</span> de 5 · {plural(data.count)}</span>
            </div>
          ) : (
            <p className={`mt-1 text-sm ${theme.textSecondary}`}>Todavía no hay reseñas de este producto. ¿Ya lo probaste?</p>
          )}
        </div>
        {!open && (
          <button type="button" onClick={() => { setOpen(true); setResult(null); }} className={`${theme.buttonSecondary} px-4 py-2 text-sm`}>
            Escribir una reseña
          </button>
        )}
      </div>

      {result && !open && (
        <p role="status" className={`mt-4 text-sm ${result === "ok" ? theme.textPrimary : theme.textAccent}`}>{SUBMIT_TEXT[result]}</p>
      )}

      {open && (
        <form onSubmit={send} className={`mt-5 space-y-4 ${theme.buttonRadius} border ${theme.borderColor} p-4 sm:p-5`}>
          <div>
            <p className={`mb-1.5 text-sm font-medium ${theme.textPrimary}`}>¿Qué te pareció?</p>
            <div className="flex items-center gap-3">
              <StarPicker value={rating} onChange={setRating} />
              {rating > 0 && <span className={`text-sm ${theme.textSecondary}`}>{RATING_WORD[rating]}</span>}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className={`text-sm ${theme.textPrimary}`}>Tu nombre</span>
              <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" placeholder="Así sale en la reseña" />
            </label>
            <label className="block space-y-1.5">
              <span className={`text-sm ${theme.textPrimary}`}>Tu correo</span>
              <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" inputMode="email" placeholder="No se publica" />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className={`text-sm ${theme.textPrimary}`}>Tu comentario <span className={theme.textSecondary}>(opcional)</span></span>
            <textarea className={`${field} min-h-[96px] resize-y`} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} placeholder="Cuéntales a otros clientes cómo te fue" />
          </label>
          {/* Para robots: las personas no lo ven. */}
          <input type="text" name="website" value={trap} onChange={(e) => setTrap(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" hidden />
          {result && result !== "ok" && <p role="alert" className={`text-sm ${theme.textAccent}`}>{SUBMIT_TEXT[result]}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={!ready || sending} className={`${theme.buttonPrimary} px-5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50`}>
              {sending ? "Mandando…" : "Mandar reseña"}
            </button>
            <button type="button" onClick={() => { setOpen(false); setResult(null); }} className={`text-sm ${theme.textSecondary} underline-offset-2 hover:underline`}>
              Cancelar
            </button>
          </div>
          <p className={`text-xs ${theme.textSecondary}`}>La tienda revisa cada reseña antes de publicarla.</p>
        </form>
      )}

      {items.length > 0 && (
        <ul className="mt-4">
          {items.map((r) => (
            <li key={r.id} className={`border-b ${theme.borderColor} py-4 last:border-b-0`}>
              <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${theme.textSecondary}`}>
                <Stars value={r.rating} size={14} />
                <span className={`text-sm font-medium ${theme.textPrimary}`}>{r.name}</span>
                {r.verified && <span>· Compró este producto</span>}
                <span>· {reviewDate(r.created_at)}</span>
              </div>
              {r.comment && <p className={`mt-1.5 whitespace-pre-line text-sm leading-relaxed ${theme.textPrimary} opacity-90`}>{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
      {!all && data.items.length > SHOW && (
        <button type="button" onClick={() => setAll(true)} className={`mt-1 text-sm ${theme.textPrimary} underline underline-offset-2 hover:opacity-80`}>
          Ver las {data.items.length} reseñas
        </button>
      )}
    </section>
  );
};
