// Opiniones de la tienda en la portada (todos los diseños), antes del pie de
// página. Sale solo con las reseñas y la sección encendidas y 3 o más opiniones
// aprobadas: el promedio, lo que más destacan los compradores y las 3 más
// recientes con 4 o 5 estrellas y comentario. «Ver las N opiniones» abre todas.
// Usa la letra y los colores del diseño (themes.ts) y mira el fondo que tiene
// detrás: si es oscuro, las letras van claras (y al revés).
// En el editor visual (prop editor): si el vendedor las encendió pero aún no
// tiene 3 aprobadas, sale el lugar de la sección con un aviso que solo él ve.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from "@/components/ui/dialog";
import { X } from "lucide-react";
import { getProductDetailTheme, type ProductDetailTheme } from "@/templates/productDetail/themes";
import {
  STORE_TAGS, loadStoreReviews, loadStoreReviewsList, reviewDate, storeTagLabel,
  type EditorStoreReviews, type StoreOpinion, type StoreReviewsData,
} from "@/lib/reviews";
import { Stars } from "./ProductReviews";

const fmtAvg = (n: number) => n.toFixed(1).replace(".", ",");

const cardRadius = (t: ProductDetailTheme) =>
  t.buttonRadius === "rounded-none" ? "rounded-none" : t.buttonRadius === "rounded-full" ? "rounded-2xl" : "rounded-xl";

const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** ¿El texto principal del diseño es claro? (diseños oscuros como cyber). */
function textIsLight(cls: string): boolean {
  if (/\btext-white\b/.test(cls)) return true;
  const hex = cls.match(/text-\[#([0-9a-f]{6})\]/i)?.[1];
  if (hex) return lum(parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)) > 0.6;
  return /\btext-gray-(50|100|200|300)\b/.test(cls);
}

/** El color de fondo que se ve detrás del elemento: ¿es oscuro? */
function darkBehind(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const m = getComputedStyle(n).backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) continue;
    const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (a < 0.5) continue;
    return lum(r, g, b) < 0.45;
  }
  return false;
}

/** Letras del encabezado de la sección según el fondo (las tarjetas llevan su propio fondo). */
function outerTheme(base: ProductDetailTheme, dark: boolean | null): ProductDetailTheme {
  if (dark == null) return base;
  const light = textIsLight(base.textPrimary);
  if (dark && !light) {
    return {
      ...base, textPrimary: "text-white", textSecondary: "text-white/70", borderColor: "border-white/30",
      buttonSecondary: `border border-white text-white hover:bg-white/10 bg-transparent ${base.buttonRadius}`,
    };
  }
  if (!dark && light) {
    return {
      ...base, textPrimary: "text-gray-900", textSecondary: "text-gray-600", borderColor: "border-gray-300",
      buttonSecondary: `border border-gray-900 text-gray-900 hover:bg-gray-50 bg-transparent ${base.buttonRadius}`,
    };
  }
  return base;
}

const plural = (n: number) => (n === 1 ? "1 opinión" : `${n} opiniones`);

export const StoreReviewsHome = ({ tenantId, templateId, preview, editor }: {
  tenantId?: string | null;
  templateId?: string | null;
  /** Datos de muestra (revisión de legibilidad): no se consulta nada. */
  preview?: StoreReviewsData | null;
  /** Editor visual: los datos ya vienen cargados (null = todavía cargando). */
  editor?: EditorStoreReviews | null;
}) => {
  const ids = useId();
  const ref = useRef<HTMLElement>(null);
  const [loaded, setLoaded] = useState<StoreReviewsData | null>(null);
  const [dark, setDark] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const base = useMemo(() => getProductDetailTheme(templateId), [templateId]);
  const inEditor = editor !== undefined;
  const data = preview ?? (inEditor ? editor?.data ?? null : loaded);
  const placeholder = inEditor && !data?.enabled && !!editor?.on;

  useEffect(() => {
    if (preview || inEditor || !tenantId) return;
    let alive = true;
    void loadStoreReviews(tenantId).then((d) => { if (alive) setLoaded(d); });
    return () => { alive = false; };
  }, [tenantId, preview, inEditor]);

  // Se mide antes de pintar para que no se vea un parpadeo de color.
  useLayoutEffect(() => {
    if (ref.current) setDark(darkBehind(ref.current.parentElement ?? ref.current));
  }, [data?.enabled, placeholder, templateId]);

  const t = outerTheme(base, dark);
  const radius = cardRadius(base);

  if (placeholder) {
    const approved = editor?.approved ?? 0;
    return (
      <section ref={ref} data-store-reviews data-store-reviews-editor aria-labelledby={`${ids}-t`} className={`${t.fontFamily} py-10 md:py-16`}>
        <div className="mx-auto max-w-6xl px-4 md:px-6">
          <p className={`text-xs uppercase tracking-widest ${t.textSecondary}`}>Opiniones de clientes</p>
          <h2 id={`${ids}-t`} data-store-reviews-title className={`${t.headingFont} ${t.textPrimary} mt-2 text-2xl font-semibold leading-tight md:text-3xl`}>
            Lo que dicen quienes ya compraron
          </h2>
          <div className={`mt-6 border-2 border-dashed ${t.textSecondary} ${radius} px-5 py-8 text-center`} style={{ borderColor: "color-mix(in srgb, currentColor 45%, transparent)" }}>
            <p className={`text-sm ${t.textPrimary}`}>Aquí van a salir las opiniones de tus clientes.</p>
            <p data-store-reviews-sub className={`mt-1 text-sm ${t.textSecondary}`}>
              {approved < 3 ? `En tu tienda se ven cuando tengas 3 aprobadas (llevas ${approved}). ` : ""}Solo tú ves este aviso.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (!data?.enabled || data.avg == null) return null;

  const tags = STORE_TAGS.map((x) => ({ ...x, n: data.tags[x.id] ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const many = data.top.length > 1;

  return (
    <section ref={ref} data-store-reviews aria-labelledby={`${ids}-t`} className={`${t.fontFamily} py-10 md:py-16`}>
      <div className="mx-auto max-w-6xl px-4 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0">
            <p className={`text-xs uppercase tracking-widest ${t.textSecondary}`}>Opiniones de clientes</p>
            <h2 id={`${ids}-t`} data-store-reviews-title className={`${t.headingFont} ${t.textPrimary} mt-2 text-2xl font-semibold leading-tight md:text-3xl`}>
              Lo que dicen quienes ya compraron
            </h2>
            <div className="mt-3.5 flex items-center gap-3">
              <span className={`${t.textPrimary} text-4xl font-bold leading-none md:text-[42px]`}>{fmtAvg(data.avg)}</span>
              <div>
                <Stars value={data.avg} size={20} />
                <p data-store-reviews-sub className={`mt-0.5 text-sm ${t.textSecondary}`}>de 5 · {plural(data.count)} de compras reales</p>
              </div>
            </div>
          </div>
          {tags.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Lo que más destacan">
              {tags.map((x) => (
                <li key={x.id} className={`rounded-full border ${t.borderColor} ${t.textPrimary} px-3 py-1.5 text-sm`}>
                  {x.label} <span className={t.textSecondary}>· {x.n}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {data.top.length > 0 && (
          <ul className="-mr-4 mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 pr-4 md:mr-0 md:mt-8 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:pb-0 md:pr-0">
            {data.top.map((o) => (
              <li key={o.id} className={`${base.surfaceBg} border ${base.borderColor} ${radius} flex snap-start flex-col p-5 ${many ? "min-w-[82%]" : "w-full"} md:min-w-0`}>
                <Stars value={o.rating} size={16} />
                <p className={`mt-3 line-clamp-5 whitespace-pre-line text-sm leading-relaxed ${base.textPrimary}`}>«{o.comment}»</p>
                <div className="mt-auto flex items-center gap-3 pt-4">
                  {o.image && <img src={o.image} alt="" loading="lazy" className={`h-10 w-10 shrink-0 object-cover ${radius === "rounded-none" ? "" : "rounded-md"}`} />}
                  <div className="min-w-0">
                    <p className={`truncate text-sm font-semibold ${base.textPrimary}`}>{o.name}</p>
                    <p className={`truncate text-xs ${base.textSecondary}`}>{o.product ? `Compró ${o.product} · ` : ""}{reviewDate(o.created_at)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {data.count > data.top.length && (
          <div className="mt-7 text-center">
            <button type="button" data-store-reviews-more onClick={() => setOpen(true)} className={`${t.buttonSecondary} px-6 py-3 text-sm`}>
              Ver las {data.count} opiniones
            </button>
          </div>
        )}
      </div>
      {open && <AllOpinions tenantId={tenantId ?? null} theme={base} data={data} preview={!!preview} onClose={() => setOpen(false)} />}
    </section>
  );
};

const AllOpinions = ({ tenantId, theme, data, preview, onClose }: {
  tenantId: string | null;
  theme: ProductDetailTheme;
  data: StoreReviewsData;
  preview: boolean;
  onClose: () => void;
}) => {
  const [items, setItems] = useState<StoreOpinion[] | null | "error">(preview ? data.top : null);

  useEffect(() => {
    if (preview || !tenantId) return;
    let alive = true;
    void loadStoreReviewsList(tenantId).then((r) => { if (alive) setItems(r ?? "error"); });
    return () => { alive = false; };
  }, [tenantId, preview]);

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className={`${theme.pageBg} ${theme.fontFamily} ${theme.textPrimary} w-[95vw] max-w-lg max-h-[88vh] overflow-y-auto p-0 ${theme.buttonRadius === "rounded-full" ? "rounded-2xl" : theme.buttonRadius} border-0`}>
        <DialogClose asChild>
          <button className={`absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center ${theme.buttonRadius} ${theme.surfaceBg} hover:opacity-80`} aria-label="Cerrar">
            <X className={`h-4 w-4 ${theme.textPrimary}`} />
          </button>
        </DialogClose>
        <div className="p-5 sm:p-7">
          <DialogTitle className={`${theme.headingFont} pr-10 text-xl font-semibold sm:text-2xl`}>Opiniones de clientes</DialogTitle>
          <DialogDescription className={`mt-2 flex items-center gap-2 text-sm ${theme.textSecondary}`}>
            <Stars value={data.avg ?? 0} size={16} />
            <span><span className={`font-semibold ${theme.textPrimary}`}>{fmtAvg(data.avg ?? 0)}</span> de 5 · {plural(data.count)} de compras reales</span>
          </DialogDescription>
          {items === null ? (
            <p className={`mt-6 text-sm ${theme.textSecondary}`}>Cargando…</p>
          ) : items === "error" ? (
            <p className={`mt-6 text-sm ${theme.textSecondary}`}>No se pudieron cargar las opiniones. Intenta de nuevo en un momento.</p>
          ) : (
            <ul className={`mt-4 divide-y ${theme.borderColor}`}>
              {items.map((o) => (
                <li key={o.id} className={`py-4 ${theme.borderColor}`}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Stars value={o.rating} size={14} />
                    <span className="text-sm font-semibold">{o.name}</span>
                    <span className={`text-xs ${theme.textSecondary}`}>{reviewDate(o.created_at)}</span>
                  </div>
                  {o.comment && <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed">{o.comment}</p>}
                  {(o.tags?.length || o.product) && (
                    <p className={`mt-1.5 text-xs ${theme.textSecondary}`}>
                      {[o.tags?.length ? `Destacó: ${o.tags.map(storeTagLabel).join(" · ")}` : "", o.product ? `Compró ${o.product}` : ""].filter(Boolean).join(" — ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
