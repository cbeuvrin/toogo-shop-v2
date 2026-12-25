import { useState, useMemo, useEffect, useRef, lazy, Suspense } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Package, Edit, Trash2, Image, Search, Crown, AlertTriangle, HelpCircle, Tag, Settings, Upload } from "lucide-react";
import { useProducts, type Product } from "@/hooks/useProducts";
import { useCategories, type Category } from "@/hooks/useCategories";
import { ProductImageGallery } from "@/components/ui/product-image-gallery";
import { ProductEditModal } from "@/components/dashboard3/EditModals/ProductEditModal";
import { usePlanRestrictions } from "@/hooks/usePlanRestrictions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useOnboardingInteraction } from "@/hooks/useOnboardingInteraction";
import { ProductsTutorialModal } from "./ProductsTutorialModal";
import { useTenantContext } from "@/contexts/TenantContext";
import { loadLowStock, stockLabel, type LowStockOverview } from "@/lib/lowStock";
import LowStockCard from "./LowStockCard";
import ReviewsCard from "./ReviewsCard";

// La importación (lector de Excel incluido) se carga solo al abrirla.
const ProductImportDialog = lazy(() => import("./ProductImportDialog"));

interface DashboardProductsProps {
  onNavigateToCategories?: () => void;
  onNavigateToVariables?: () => void;
  onNavigateToUpgrade?: () => void;
  /** "?" next to the Categorías button — opens its tutorial. */
  onCategoriesHelp?: () => void;
  /** "?" next to the Variables button — opens its tutorial. */
  onVariablesHelp?: () => void;
}

export const DashboardProducts = ({ onNavigateToCategories, onNavigateToVariables, onNavigateToUpgrade, onCategoriesHelp, onVariablesHelp }: DashboardProductsProps) => {
  const { products, isLoading: productsLoading, saveProduct, deleteProduct } = useProducts();
  const { categories, isLoading: categoriesLoading } = useCategories();
  const { restrictions, plan } = usePlanRestrictions();
  const { markProductStepCompleted } = useOnboardingInteraction();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  // El tutorial ya no salta solo (Toogi acompaña); queda detrás del botón "?".
  const [showProductsTutorial, setShowProductsTutorial] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const { currentTenantId } = useTenantContext();

  // Inventario bajo (Basic y Premium): se vuelve a pedir cada vez que cambian los productos.
  const [lowStock, setLowStock] = useState<LowStockOverview | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [lowOnly, setLowOnly] = useState(false);
  useEffect(() => {
    if (!currentTenantId) return;
    let off = false;
    void loadLowStock(currentTenantId).then((d) => { if (!off) setLowStock(d); });
    return () => { off = true; };
  }, [currentTenantId, products]);
  // Por producto: sus existencias (simple) o cuántas variantes van por acabarse.
  const lowByProduct = useMemo(() => {
    const m = new Map<string, { stock?: number; variants: number }>();
    if (!lowStock?.paid) return m;
    for (const i of lowStock.items) {
      const cur = m.get(i.product_id) ?? { variants: 0 };
      if (i.variation_id) cur.variants += 1;
      else cur.stock = i.stock;
      m.set(i.product_id, cur);
    }
    return m;
  }, [lowStock]);
  useEffect(() => {
    if (lowOnly && lowByProduct.size === 0) setLowOnly(false);
  }, [lowOnly, lowByProduct]);

  // Filter products based on search term
  const filteredProducts = useMemo(() => {
    const base = lowOnly ? products.filter((p) => lowByProduct.has(p.id)) : products;
    if (!searchTerm.trim()) return base;
    
    const term = searchTerm.toLowerCase();
    return base.filter(product => 
      product.title.toLowerCase().includes(term) ||
      product.sku?.toLowerCase().includes(term) ||
      product.description.toLowerCase().includes(term)
    );
  }, [products, searchTerm, lowOnly, lowByProduct]);

  const handleEdit = (product: Product) => {
    setEditingProduct(product);
    setIsModalOpen(true);
  };

  const handleSave = async (productData: Omit<Product, 'id' | 'tenant_id' | 'created_at' | 'updated_at'> & { variables?: string[] }) => {
    const success = await saveProduct(productData, editingProduct?.id);
    
    if (success) {
      // Mark product step as completed when creating new product
      if (!editingProduct) {
        markProductStepCompleted();
      }
      
      setIsModalOpen(false);
      setEditingProduct(null);
    }
  };

  const handleNewProduct = () => {
    if (products.length >= restrictions.maxProducts) {
      return; // This will be handled by the disabled button
    }
    setEditingProduct(null);
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    await deleteProduct(id);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-semibold">Gestión de Productos</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowProductsTutorial(true)}
              className="text-primary hover:bg-primary/10 rounded-full w-8 h-8 p-0"
              title="Ver tutorial de productos"
            >
              <HelpCircle className="w-4 h-4" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Administra tu catálogo de productos
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Categorías + ? */}
          <div className="flex items-center">
            <Button
              variant="outline"
              size="sm"
              onClick={onNavigateToCategories}
              className="rounded-[30px] border-primary/20 text-primary hover:bg-primary/5"
            >
              <Tag className="w-4 h-4 mr-1.5" />
              Categorías
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onCategoriesHelp}
              className="text-primary hover:bg-primary/10 rounded-full w-6 h-6 p-0 ml-0.5"
              title="¿Qué son las categorías?"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </Button>
          </div>
          {/* Variables + ? */}
          <div className="flex items-center">
            <Button
              variant="outline"
              size="sm"
              onClick={onNavigateToVariables}
              className="rounded-[30px] border-primary/20 text-primary hover:bg-primary/5"
            >
              <Settings className="w-4 h-4 mr-1.5" />
              Variables
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onVariablesHelp}
              className="text-primary hover:bg-primary/10 rounded-full w-6 h-6 p-0 ml-0.5"
              title="¿Qué son las variables?"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </Button>
          </div>
          <Button
            variant="outline"
            onClick={() => setIsImportOpen(true)}
            className="rounded-[30px] border-primary/20 text-primary hover:bg-primary/5"
            title="Subir muchos productos desde Excel o CSV"
          >
            <Upload className="w-4 h-4 mr-2" />
            Importar
          </Button>
          <Button
            onClick={handleNewProduct}
            className="bg-primary hover:bg-primary/90 text-white rounded-[30px]"
            disabled={products.length >= restrictions.maxProducts}
          >
            <Plus className="w-4 h-4 mr-2" />
            Nuevo Producto
            {products.length >= restrictions.maxProducts && restrictions.maxProducts !== Infinity && (
              <Crown className="w-3 h-3 ml-1" />
            )}
          </Button>
        </div>
      </div>

      {isImportOpen && (
        <Suspense fallback={null}>
          <ProductImportDialog open={isImportOpen} onOpenChange={setIsImportOpen} onNavigateToUpgrade={onNavigateToUpgrade} />
        </Suspense>
      )}

      {/* Product Edit Modal */}
      <ProductEditModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSave}
        initialData={editingProduct}
        categories={categories.map(cat => ({
          id: cat.id,
          name: cat.name,
          slug: cat.slug,
          showOnHome: cat.showOnHome ?? true
        }))}
        onNavigateToCategories={onNavigateToCategories}
        onNavigateToVariables={onNavigateToVariables}
      />

      {/* Plan Restrictions Alert */}
      {restrictions.maxProducts !== Infinity && (
        <Alert className={products.length >= restrictions.maxProducts ? "border-orange-200 bg-orange-50" : "border-blue-200 bg-blue-50"}>
          <div className="flex items-start gap-3">
            {products.length >= restrictions.maxProducts ? (
              <AlertTriangle className="h-5 w-5 text-orange-600 flex-shrink-0 mt-0.5" />
            ) : (
              <Crown className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
            )}
            <AlertDescription>
              {products.length >= restrictions.maxProducts ? (
                <>
                  <strong>Límite alcanzado:</strong> Has alcanzado el límite de {restrictions.maxProducts} productos del Plan Gratuito. 
                  <Button size="sm" className="ml-2 bg-orange-600 hover:bg-orange-700 text-white" onClick={onNavigateToUpgrade}>
                    Actualizar a Basic - $299 MXN/mes
                  </Button>
                </>
              ) : (
                <>
                  <strong>Plan Gratuito:</strong> Puedes agregar hasta {restrictions.maxProducts} productos. 
                  Tienes {products.length}/{restrictions.maxProducts} productos. 
                  <Button size="sm" variant="outline" className="ml-2" onClick={onNavigateToUpgrade}>
                    Actualizar a Basic para productos ilimitados
                  </Button>
                </>
              )}
            </AlertDescription>
          </div>
        </Alert>
      )}

      {/* Search Bar */}
      <div ref={listRef} className="flex flex-col gap-2 sm:flex-row scroll-mt-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
          <Input
            placeholder="Buscar productos por título, SKU o descripción..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        {lowByProduct.size > 0 && (
          <Button
            variant={lowOnly ? "default" : "outline"}
            onClick={() => setLowOnly((v) => !v)}
            className="shrink-0 rounded-[30px]"
            aria-pressed={lowOnly}
          >
            Poco inventario ({lowByProduct.size})
          </Button>
        )}
      </div>

      {/* Products Table */}
      {productsLoading || categoriesLoading ? (
        <Card>
          <CardContent className="py-12 text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">Cargando productos...</p>
          </CardContent>
        </Card>
      ) : filteredProducts.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            {searchTerm || lowOnly ? (
              <>
                <Package className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                <h3 className="text-lg font-semibold mb-2">No se encontraron productos</h3>
                <p className="text-muted-foreground mb-4">
                  {searchTerm ? <>No hay productos que coincidan con "{searchTerm}"{lowOnly ? " entre los de poco inventario" : ""}</> : "Ya no hay productos con poco inventario."}
                </p>
                <Button 
                  onClick={() => { setSearchTerm(""); setLowOnly(false); }} 
                  variant="outline" 
                  className="rounded-[30px]"
                >
                  Limpiar búsqueda
                </Button>
              </>
            ) : (
              <>
                <Package className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                <h3 className="text-lg font-semibold mb-2">No hay productos</h3>
                <p className="text-muted-foreground mb-4">
                  Comienza agregando tu primer producto al catálogo
                </p>
                <Button onClick={handleNewProduct} className="bg-primary hover:bg-primary/90 text-white rounded-[30px]">
                  <Plus className="w-4 h-4 mr-2" />
                  Agregar Producto
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      ) : products.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Package className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-semibold mb-2">No hay productos</h3>
            <p className="text-muted-foreground mb-4">
              Comienza agregando tu primer producto al catálogo
            </p>
            <Button onClick={handleNewProduct} className="bg-primary hover:bg-primary/90 text-white rounded-[30px]">
              <Plus className="w-4 h-4 mr-2" />
              Agregar Producto
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Imagen</TableHead>
                  <TableHead>Título</TableHead>
                  <TableHead className="hidden md:table-cell">SKU</TableHead>
                  <TableHead className="hidden sm:table-cell">Precio</TableHead>
                  <TableHead className="hidden lg:table-cell">Stock</TableHead>
                  <TableHead className="hidden sm:table-cell">Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.map((product) => (
                  <TableRow key={product.id}>
                    <TableCell>
                      <div className="w-10 h-10 bg-muted rounded-lg overflow-hidden flex items-center justify-center">
                        {product.images.length > 0 ? (
                          <img 
                            src={product.images[0]} 
                            alt={product.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Image className="w-4 h-4 text-muted-foreground" />
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium line-clamp-2 max-w-[200px] lg:line-clamp-1">
                        {product.title}
                      </div>
                      {(() => {
                        const low = lowByProduct.get(product.id);
                        if (!low) return null;
                        const out = low.stock !== undefined && low.stock <= 0;
                        return (
                          <span className={`mt-0.5 block text-xs font-medium ${out ? "text-red-600" : "text-amber-700"}`}>
                            {low.stock !== undefined
                              ? stockLabel(low.stock)
                              : `${low.variants} ${low.variants === 1 ? "variante" : "variantes"} con poco inventario`}
                          </span>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="text-sm text-muted-foreground">
                        {product.sku || '-'}
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <div className="text-sm">
                        {product.product_type === 'service' && product.pricing_mode === 'quote' ? (
                          <div className="font-medium text-muted-foreground italic">A cotizar</div>
                        ) : (
                          <div className="font-medium">
                            {product.product_type === 'service' && product.pricing_mode === 'starting_from' ? 'Desde ' : ''}
                            ${product.price_mxn} MXN
                          </div>
                        )}
                        {product.sale_price_mxn > 0 && product.sale_price_mxn < product.price_mxn && (
                          <div className="text-xs text-green-600">Oferta: ${product.sale_price_mxn} MXN</div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <div className="text-sm">
                        {product.product_type === 'service' ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          product.stock
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <div className="flex flex-col gap-1 items-start">
                        <Badge variant={product.status === 'active' ? 'default' : 'secondary'}>
                          {product.status === 'active' ? 'Activo' : 'Inactivo'}
                        </Badge>
                        {product.product_type === 'service' && (
                          <Badge variant="outline" className="text-[10px]">Servicio</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex gap-2 justify-end">
                        <Button 
                          variant="outline" 
                          size="sm" 
                          onClick={() => handleEdit(product)} 
                          className="rounded-[30px] h-8 w-8 p-0"
                        >
                          <Edit className="w-3 h-3" />
                        </Button>
                        <Button 
                          variant="destructive" 
                          size="sm" 
                          onClick={() => handleDelete(product.id)}
                          className="rounded-[30px] h-8 w-8 p-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Orden: productos, luego inventario y luego reseñas. */}
      {currentTenantId && lowStock && (
        <LowStockCard
          tenantId={currentTenantId}
          data={lowStock}
          onChange={setLowStock}
          onEdit={(id) => { const p = products.find((x) => x.id === id); if (p) handleEdit(p); }}
          onShowAll={() => {
            setLowOnly(true); setSearchTerm("");
            // La lista queda arriba de esta tarjeta: sube para que se vea el filtro.
            window.setTimeout(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
          }}
          onUpgrade={onNavigateToUpgrade}
        />
      )}

      {/* Reseñas de productos y opiniones de la tienda (todos los planes) */}
      {currentTenantId && <ReviewsCard tenantId={currentTenantId} />}

      <ProductsTutorialModal 
        isOpen={showProductsTutorial}
        onClose={() => setShowProductsTutorial(false)}
        step={3}
      />
    </div>
  );
};