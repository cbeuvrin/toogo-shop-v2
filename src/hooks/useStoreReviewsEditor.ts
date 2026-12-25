// Opiniones de la tienda para el editor visual: se vuelven a pedir al abrir el
// editor y cada vez que el vendedor (o Toogi) enciende, apaga o aprueba algo,
// para que la sección salga en cuanto la activa, sin recargar la página.
import { useEffect, useState } from "react";
import { loadStoreReviewsEditor, type EditorStoreReviews } from "@/lib/reviews";

const EVENTS = ["toogo:data-updated", "toogo:store-reviews-updated"];

export function useStoreReviewsEditor(tenantId: string | null | undefined): EditorStoreReviews | null {
  const [state, setState] = useState<EditorStoreReviews | null>(null);

  useEffect(() => {
    if (!tenantId) { setState(null); return; }
    let alive = true;
    const load = () => {
      void loadStoreReviewsEditor(tenantId)
        .then((r) => { if (alive) setState(r); })
        .catch(() => { /* sin opiniones en el editor; la tienda sigue igual */ });
    };
    load();
    EVENTS.forEach((e) => window.addEventListener(e, load));
    return () => {
      alive = false;
      EVENTS.forEach((e) => window.removeEventListener(e, load));
    };
  }, [tenantId]);

  return state;
}
