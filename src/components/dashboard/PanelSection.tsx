// Piezas de Mis Productos que comparten Inventario y Reseñas: una sección que
// se abre y se cierra (cerrada de entrada, con lo importante a la vista en la
// barra) y los números de página al pie cuando hay más de 10.
import { forwardRef, useId, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PAGE_SIZE, pageList } from "@/lib/paging";

interface SectionProps {
  title: string;
  /** Lo que se ve con la sección cerrada (cuántos, promedio…). */
  summary?: ReactNode;
  /** Algo que pide atención, en una pastilla junto al título («2 por aprobar»). */
  badge?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
  children: ReactNode;
}

export const PanelSection = forwardRef<HTMLDivElement, SectionProps>(
  ({ title, summary, badge, open, onOpenChange, className = "", children }, ref) => {
    const id = useId();
    return (
      <Card ref={ref} data-state={open ? "open" : "closed"} className={`scroll-mt-4 ${className}`}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => onOpenChange(!open)}
          className="flex w-full items-center justify-between gap-3 rounded-[inherit] px-6 py-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{title}</span>
              {badge && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{badge}</span>
              )}
            </span>
            {summary && <span className="mt-0.5 block text-sm text-muted-foreground">{summary}</span>}
          </span>
          <ChevronDown aria-hidden className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <CardContent id={id} role="region" aria-label={title} className="space-y-4 border-t pb-4 pt-4">{children}</CardContent>
        )}
      </Card>
    );
  },
);
PanelSection.displayName = "PanelSection";

interface PagerProps {
  page: number;
  total: number;
  onChange: (page: number) => void;
  label: string;
}

/** Números de página al pie. No sale con 10 o menos. */
export const Pager = ({ page, total, onChange, label }: PagerProps) => {
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages <= 1) return null;
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-center gap-1 pt-1">
      {pageList(page, pages).map((n, i) => n === "…" ? (
        <span key={`gap-${i}`} className="px-1 text-sm text-muted-foreground" aria-hidden>…</span>
      ) : (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          aria-label={`Página ${n}`}
          aria-current={n === page ? "page" : undefined}
          className={`h-9 min-w-9 rounded-full px-3 text-sm transition-colors ${n === page ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
        >
          {n}
        </button>
      ))}
    </nav>
  );
};
