/**
 * Importar productos desde Excel o CSV (con variantes), descargar el archivo de
 * ejemplo y descargar los productos de la tienda para editarlos en bloque.
 *
 * Pasos: elegir archivo → revisar (qué se crea, qué se actualiza, qué falla)
 * → importar (con avance) → resultado. Nada se guarda antes de «Importar».
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FileSpreadsheet, Download, Upload, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useTenantContext } from '@/contexts/TenantContext';
import { usePlanRestrictions } from '@/hooks/usePlanRestrictions';
import { readXlsx, writeXlsx, type Cell } from '@/lib/productImport/xlsx';
import { decodeText, parseCsv, toCsv } from '@/lib/productImport/csv';
import { mapColumns } from '@/lib/productImport/columns';
import { buildPlan, type Draft, type ExistingData } from '@/lib/productImport/plan';
import { exampleCsvRows, exampleSheets, exportSheets, type ExportProduct } from '@/lib/productImport/example';
import { loadStoreData, runImport, type Progress as RunProgress, type RunResult } from '@/lib/productImport/run';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

type StoreData = Awaited<ReturnType<typeof loadStoreData>>;
type Step = 'pick' | 'review' | 'running' | 'done';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigateToUpgrade?: () => void;
}

const download = (data: BlobPart, name: string, type: string) => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function readFile(file: File): Promise<Cell[][]> {
  if (file.size > MAX_FILE_BYTES) throw new Error('El archivo pesa más de 10 MB. Divídelo en varios.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (name.endsWith('.xls') && !isZip) throw new Error('Ese es un Excel antiguo (.xls). Ábrelo y guárdalo como «Libro de Excel (.xlsx)» o como CSV.');
  if (name.endsWith('.numbers')) throw new Error('Desde Numbers, usa Archivo → Exportar a → Excel, y sube ese archivo.');
  if (isZip) {
    const sheets = readXlsx(bytes);
    if (!sheets.length) throw new Error('El archivo de Excel no tiene hojas.');
    // La hoja con encabezados de productos (no «Instrucciones»).
    return (sheets.find((s) => mapColumns(s.rows)) ?? sheets[0]).rows;
  }
  return parseCsv(decodeText(bytes));
}

const toExisting = (data: StoreData): ExistingData => ({
  products: data.products.map((p) => ({
    id: p.id,
    title: p.title,
    sku: p.sku,
    product_type: p.product_type,
    price_mxn: p.price_mxn,
    is_example: p.is_example,
    variations: (p.product_variations ?? []).map((v) => ({ sku: v.sku })),
  })),
  categories: data.categories,
  variables: data.variables,
});

const toExport = (data: StoreData): ExportProduct[] => {
  const catName = new Map(data.categories.map((c) => [c.id, c.name]));
  const varOrder = data.variables.map((v) => v.id);
  const varName = new Map(data.variables.map((v) => [v.id, v.name]));
  return data.products
    .filter((p) => !p.is_example)
    .map((p) => {
      const pc = data.productCategories.find((x) => x.product_id === p.id);
      const assigned = data.assignments.filter((a) => a.product_id === p.id).map((a) => a.variable_id);
      return {
        title: p.title,
        description: p.description,
        price_mxn: p.price_mxn,
        sale_price_mxn: p.sale_price_mxn,
        stock: p.stock,
        sku: p.sku,
        status: p.status,
        product_type: p.product_type,
        category: pc ? catName.get(pc.category_id) ?? null : null,
        images: data.images.filter((i) => i.product_id === p.id).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map((i) => i.url),
        variableNames: varOrder.filter((id) => assigned.includes(id)).map((id) => varName.get(id)!),
        variations: [...(p.product_variations ?? [])].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)),
      };
    });
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function ProductImportDialog({ open, onOpenChange, onNavigateToUpgrade }: Props) {
  const { currentTenantId } = useTenantContext();
  const { restrictions } = usePlanRestrictions();
  const [step, setStep] = useState<Step>('pick');
  const [store, setStore] = useState<StoreData | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<Cell[][] | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [removeExamples, setRemoveExamples] = useState(true);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [progress, setProgress] = useState<RunProgress | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [exporting, setExporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const reloadStore = useCallback(async () => {
    if (!currentTenantId) return null;
    setStoreError(null);
    try {
      const data = await loadStoreData(currentTenantId);
      setStore(data);
      return data;
    } catch (err) {
      setStoreError(err instanceof Error ? err.message : 'No se pudieron leer tus productos.');
      return null;
    }
  }, [currentTenantId]);

  useEffect(() => {
    if (open) {
      setStep('pick');
      setRows(null);
      setFileName('');
      setFileError(null);
      setResult(null);
      setProgress(null);
      setOnlyErrors(false);
      setRemoveExamples(true);
      reloadStore();
    }
  }, [open, reloadStore]);

  // No cerrar la pestaña a media importación.
  useEffect(() => {
    if (step !== 'running') return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [step]);

  const plan = useMemo(() => {
    if (!rows || !store) return null;
    return buildPlan(rows, toExisting(store), {
      maxProducts: restrictions.maxProducts,
      canUseVariations: restrictions.canUseVariations,
      removeExamples,
    });
  }, [rows, store, restrictions.maxProducts, restrictions.canUseVariations, removeExamples]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    setReading(true);
    try {
      const data = store ?? (await reloadStore());
      if (!data) throw new Error('No se pudieron leer tus productos. Intenta de nuevo.');
      setRows(await readFile(file));
      setFileName(file.name);
      setOnlyErrors(false);
      setStep('review');
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'No se pudo leer el archivo.');
    } finally {
      setReading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const start = async () => {
    if (!plan || !currentTenantId) return;
    setStep('running');
    setProgress({ phase: 'prepare', done: 0, total: 0 });
    try {
      const res = await runImport(plan, { tenantId: currentTenantId, removeExamples: removeExamples && plan.examples.length > 0 }, setProgress);
      setResult(res);
    } catch (err) {
      setResult({
        created: 0,
        updated: 0,
        failed: [{ title: 'Importación', lines: [], message: err instanceof Error ? err.message : 'Error desconocido.' }],
        warnings: [],
        removedExamples: 0,
      });
    }
    setStep('done');
    reloadStore();
  };

  const exportProducts = async () => {
    if (!currentTenantId) return;
    setExporting(true);
    try {
      const data = await reloadStore();
      if (!data) return;
      const date = new Date().toISOString().slice(0, 10);
      download(writeXlsx(exportSheets(toExport(data))), `mis-productos-${date}.xlsx`, XLSX_TYPE);
    } finally {
      setExporting(false);
    }
  };

  const ownProducts = store ? store.products.filter((p) => !p.is_example).length : 0;
  const toImport = plan ? plan.counts.create + plan.counts.update : 0;
  const limitMessages = useMemo(() => {
    if (!plan) return [];
    const out: string[] = [];
    const l = plan.planLimit;
    if (l) {
      const left = l.wanted - l.fits;
      out.push(
        l.fits === 0
          ? `Tu plan gratis permite hasta ${l.max} productos y ya tienes ${l.existing}: no cabe ningún producto nuevo. Los ${l.wanted} productos nuevos del archivo no se importan (los que ya tienes sí se pueden actualizar).`
          : `Tu plan gratis permite hasta ${l.max} productos. Ya tienes ${l.existing} y el archivo trae ${l.wanted} nuevos: solo caben ${l.fits}. Se importan los primeros ${l.fits} y ${left === 1 ? 'el otro no' : `los otros ${left} no`}.`,
      );
    }
    if (plan.variantsBlocked) {
      out.push(
        plan.variantsBlocked === 1
          ? '1 producto tiene variantes (talla, color…) y las variantes son del plan Basic: no se importa.'
          : `${plan.variantsBlocked} productos tienen variantes (talla, color…) y las variantes son del plan Basic: no se importan.`,
      );
    }
    return out;
  }, [plan]);

  const visibleDrafts = useMemo(() => {
    if (!plan) return [];
    const list = onlyErrors ? plan.drafts.filter((d) => d.errors.length) : plan.drafts;
    return [...list].sort((a, b) => Number(!!b.errors.length) - Number(!!a.errors.length));
  }, [plan, onlyErrors]);

  return (
    <Dialog open={open} onOpenChange={(v) => step !== 'running' && onOpenChange(v)}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-hidden flex flex-col gap-4" onInteractOutside={(e) => step === 'running' && e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Importar productos</DialogTitle>
          <DialogDescription>
            {step === 'pick' && 'Sube un Excel o CSV con tus productos, con o sin variantes. Sirven los archivos de WooCommerce, Shopify o tu propia hoja.'}
            {step === 'review' && 'Revisa antes de guardar. Todavía no se ha cambiado nada en tu tienda.'}
            {step === 'running' && 'Guardando en tu tienda. No cierres esta ventana.'}
            {step === 'done' && 'Importación terminada.'}
          </DialogDescription>
        </DialogHeader>

        {step === 'pick' && (
          <div className="space-y-5 overflow-y-auto">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              disabled={reading || !currentTenantId}
              className={`w-full rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${dragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/25 hover:border-primary/50'}`}
            >
              {reading ? (
                <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-primary" />
              ) : (
                <Upload className="mx-auto mb-3 h-8 w-8 text-primary" />
              )}
              <p className="font-medium">{reading ? 'Leyendo el archivo…' : 'Arrastra tu archivo aquí o haz clic para elegirlo'}</p>
              <p className="mt-1 text-sm text-muted-foreground">Excel (.xlsx) o CSV, hasta 10 MB</p>
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv,.txt,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            {(fileError || storeError) && (
              <p className="flex items-start gap-2 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {fileError || storeError}
              </p>
            )}

            <div className="rounded-xl bg-muted/50 p-4 text-sm">
              <p className="font-medium">¿No tienes archivo?</p>
              <p className="mt-1 text-muted-foreground">
                Descarga el ejemplo: trae productos con talla y color, productos sin variantes y servicios, y una hoja que explica cada columna.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="rounded-[30px]" onClick={() => download(writeXlsx(exampleSheets()), 'productos-ejemplo-toogo.xlsx', XLSX_TYPE)}>
                  <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                  Ejemplo en Excel
                </Button>
                <Button size="sm" variant="outline" className="rounded-[30px]" onClick={() => download(toCsv(exampleCsvRows()), 'productos-ejemplo-toogo.csv', 'text/csv;charset=utf-8')}>
                  <Download className="mr-1.5 h-4 w-4" />
                  Ejemplo en CSV
                </Button>
              </div>
            </div>

            {ownProducts > 0 && (
              <div className="rounded-xl border p-4 text-sm">
                <p className="font-medium">¿Quieres cambiar precios o existencias de muchos productos?</p>
                <p className="mt-1 text-muted-foreground">
                  {ownProducts === 1
                    ? 'Descarga tu producto, cámbialo en Excel y vuelve a subir el archivo aquí.'
                    : `Descarga tus ${ownProducts} productos, cámbialos en Excel y vuelve a subir el archivo aquí.`}
                </p>
                <Button size="sm" variant="outline" className="mt-3 rounded-[30px]" onClick={exportProducts} disabled={exporting}>
                  {exporting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
                  Descargar mis productos
                </Button>
              </div>
            )}
          </div>
        )}

        {step === 'review' && plan && (
          <>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                <span className="truncate">{fileName}</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => setStep('pick')}>
                Elegir otro archivo
              </Button>
            </div>

            {plan.fileError ? (
              <p className="flex items-start gap-2 rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {plan.fileError}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 text-sm">
                  {plan.counts.create > 0 && <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-800">{plural(plan.counts.create, 'nuevo', 'nuevos')}</span>}
                  {plan.counts.update > 0 && <span className="rounded-full bg-sky-50 px-3 py-1 text-sky-800">{plural(plan.counts.update, 'se actualiza', 'se actualizan')}</span>}
                  {plan.counts.skip > 0 && (
                    <button type="button" onClick={() => setOnlyErrors((v) => !v)} className="rounded-full bg-red-50 px-3 py-1 text-red-800 underline-offset-2 hover:underline">
                      {plural(plan.counts.skip, 'no se importa', 'no se importan')}
                      {onlyErrors ? ' · ver todos' : ' · ver cuáles'}
                    </button>
                  )}
                </div>

                <div className="space-y-1.5 text-sm text-muted-foreground">
                  {plan.newCategories.length > 0 && <p>Se crean las categorías: {plan.newCategories.join(', ')}.</p>}
                  {plan.variableChanges.filter((v) => !v.existingId).length > 0 && (
                    <p>Se crean las variables: {plan.variableChanges.filter((v) => !v.existingId).map((v) => v.name).join(', ')}.</p>
                  )}
                  {plan.notes.map((n) => (
                    <p key={n}>{n}</p>
                  ))}
                  {plan.ignoredColumns.length > 0 && <p>Estas columnas no se usan: {plan.ignoredColumns.slice(0, 6).join(', ')}{plan.ignoredColumns.length > 6 ? '…' : ''}.</p>}
                </div>

                {plan.examples.length > 0 && (
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm">
                    <Checkbox checked={removeExamples} onCheckedChange={(v) => setRemoveExamples(v === true)} className="mt-0.5" />
                    <span>
                      Quitar {plan.examples.length === 1 ? 'el producto de ejemplo' : `los ${plan.examples.length} productos de ejemplo`} que puso Toogi
                      <span className="block text-muted-foreground">{plan.examples.map((e) => e.title).slice(0, 4).join(', ')}{plan.examples.length > 4 ? '…' : ''}</span>
                    </span>
                  </label>
                )}

                {limitMessages.length > 0 && (
                  <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                    {limitMessages.map((m) => (
                      <p key={m} className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        {m}
                      </p>
                    ))}
                    <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
                      <span>Con el plan Basic tienes productos ilimitados y con variantes.</span>
                      {onNavigateToUpgrade && (
                        <Button size="sm" variant="outline" className="rounded-[30px]" onClick={onNavigateToUpgrade}>
                          Ver planes
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border">
                  {visibleDrafts.map((d) => (
                    <DraftRow key={d.lines.join('-')} d={d} />
                  ))}
                </div>
              </>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" className="rounded-[30px]" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button className="rounded-[30px]" disabled={!toImport} onClick={start}>
                Importar {plural(toImport, 'producto', 'productos')}
              </Button>
            </div>
          </>
        )}

        {step === 'running' && progress && (
          <div className="space-y-3 py-6">
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.total ? (progress.done / progress.total) * 100 : 5)}>
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress.total ? Math.max(5, (progress.done / progress.total) * 100) : 5}%` }} />
            </div>
            <p className="text-center text-sm text-muted-foreground">
              {progress.phase === 'prepare' && 'Preparando categorías y variables…'}
              {progress.phase === 'photos' && `Copiando fotos: ${progress.done} de ${progress.total}`}
              {progress.phase === 'products' && `Guardando productos: ${progress.done} de ${progress.total}`}
              {progress.phase === 'done' && 'Terminando…'}
            </p>
          </div>
        )}

        {step === 'done' && result && (
          <>
            <div className="flex items-start gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-medium">
                  {result.created + result.updated > 0
                    ? [result.created && plural(result.created, 'producto creado', 'productos creados'), result.updated && plural(result.updated, 'actualizado', 'actualizados')]
                        .filter(Boolean)
                        .join(' y ') + '.'
                    : 'No se guardó ningún producto.'}
                </p>
                {result.removedExamples > 0 && <p>Se quitaron {plural(result.removedExamples, 'producto de ejemplo', 'productos de ejemplo')}.</p>}
              </div>
            </div>
            {limitMessages.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                <span>
                  {[
                    plan?.planLimit && `${plural(plan.planLimit.wanted - plan.planLimit.fits, 'producto no se importó', 'productos no se importaron')} porque no caben en el plan gratis (hasta ${plan.planLimit.max}).`,
                    plan?.variantsBlocked && `${plural(plan.variantsBlocked, 'producto con variantes no se importó', 'productos con variantes no se importaron')}.`,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                </span>
                {onNavigateToUpgrade && (
                  <Button size="sm" variant="outline" className="rounded-[30px]" onClick={onNavigateToUpgrade}>
                    Ver planes
                  </Button>
                )}
              </div>
            )}
            {(result.failed.length > 0 || result.warnings.length > 0) && (
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto rounded-xl border p-3 text-sm">
                {result.failed.map((f, i) => (
                  <p key={`f${i}`} className="text-destructive">
                    <strong>{f.title}</strong>
                    {f.lines.length ? ` (fila ${f.lines[0]})` : ''}: no se guardó. {f.message}
                  </p>
                ))}
                {result.warnings.map((w, i) => (
                  <p key={`w${i}`} className="text-amber-800">
                    <strong>{w.title}</strong>: {w.message}
                  </p>
                ))}
              </div>
            )}
            <div className="flex justify-end">
              <Button className="rounded-[30px]" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DraftRow({ d }: { d: Draft }) {
  const badge =
    d.action === 'create'
      ? { text: 'Nuevo', cls: 'bg-emerald-50 text-emerald-800' }
      : d.action === 'update'
        ? { text: 'Se actualiza', cls: 'bg-sky-50 text-sky-800' }
        : { text: 'No se importa', cls: 'bg-red-50 text-red-800' };
  const detail =
    d.productType === 'variable'
      ? d.variants?.length
        ? `${plural(d.variants.length, 'variante', 'variantes')} · ${d.variables?.join(' y ')}`
        : 'Con variantes'
      : d.productType === 'service'
        ? d.pricingMode === 'quote'
          ? 'Servicio · a cotizar'
          : d.price !== undefined
            ? `Servicio · $${d.price.toLocaleString('es-MX')}`
            : 'Servicio'
        : d.price !== undefined
          ? `$${d.price.toLocaleString('es-MX')}${d.salePrice ? ` → $${d.salePrice.toLocaleString('es-MX')}` : ''}${d.stock !== undefined ? ` · ${d.stock} en existencia` : ''}`
          : '';
  return (
    <div className="border-b px-3 py-2.5 text-sm last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{d.title || '(sin nombre)'}</p>
          <p className="text-xs text-muted-foreground">
            {d.lines.length > 1 ? `Filas ${d.lines[0]}–${d.lines[d.lines.length - 1]}` : `Fila ${d.lines[0]}`}
            {detail && ` · ${detail}`}
            {d.category && ` · ${d.category.name}${d.category.existingId ? '' : ' (nueva)'}`}
            {d.photos?.length ? ` · ${plural(d.photos.length, 'foto', 'fotos')}` : ''}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs ${badge.cls}`}>{badge.text}</span>
      </div>
      {d.errors.map((e) => (
        <p key={e} className="mt-1 text-xs text-destructive">
          {e}
        </p>
      ))}
      {!d.errors.length && d.warnings.map((w) => (
        <p key={w} className="mt-1 text-xs text-amber-700">
          {w}
        </p>
      ))}
    </div>
  );
}
