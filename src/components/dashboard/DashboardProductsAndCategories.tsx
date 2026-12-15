import { useState, useEffect } from "react";
import { DashboardCategories } from "./DashboardCategories";
import { DashboardProducts } from "./DashboardProducts";
import { VariablesTab } from "./VariablesTab";
import { ProductsTutorialModal } from "./ProductsTutorialModal";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { X } from "lucide-react";

interface DashboardProductsAndCategoriesProps {
  onNavigateToUpgrade?: () => void;
}

/**
 * "Mis Productos" section. The old Categorías/Productos/Variables sub-tabs were
 * collapsed into a single products list: categories and variables are support
 * tools, so they now open as modals from buttons next to "Nuevo Producto"
 * (they can also still be created inline from the product form).
 */
export const DashboardProductsAndCategories = ({
  onNavigateToUpgrade,
}: DashboardProductsAndCategoriesProps) => {
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [variablesOpen, setVariablesOpen] = useState(false);
  const [showCategoryTutorial, setShowCategoryTutorial] = useState(false);
  const [showVariablesTutorial, setShowVariablesTutorial] = useState(false);
  // Ya no hay popup de primera visita ni tutoriales que salten solos: Toogi
  // acompaña desde el panel. Los tutoriales quedan detrás de los botones "?".

  // Onboarding still dispatches this event ('categories' | 'products' | 'variables');
  // categories/variables now open their modal, products is already the main view.
  useEffect(() => {
    const handleSetSubTab = (event: CustomEvent) => {
      const subTab = event.detail as string;
      if (subTab === "categories") setCategoriesOpen(true);
      if (subTab === "variables") setVariablesOpen(true);
    };
    window.addEventListener("setProductSubTab", handleSetSubTab as EventListener);
    return () => {
      window.removeEventListener("setProductSubTab", handleSetSubTab as EventListener);
    };
  }, []);

  return (
    <div className="space-y-6">
      <DashboardProducts
        onNavigateToCategories={() => setCategoriesOpen(true)}
        onNavigateToVariables={() => setVariablesOpen(true)}
        onNavigateToUpgrade={onNavigateToUpgrade}
        onCategoriesHelp={() => setShowCategoryTutorial(true)}
        onVariablesHelp={() => setShowVariablesTutorial(true)}
      />

      {/* Categories manager modal */}
      <Dialog open={categoriesOpen} onOpenChange={setCategoriesOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="relative">
            <DialogTitle>Mis Categorías</DialogTitle>
            <DialogClose className="absolute right-0 top-0 rounded-sm opacity-70 hover:opacity-100 transition-opacity">
              <X className="h-4 w-4" />
              <span className="sr-only">Cerrar</span>
            </DialogClose>
          </DialogHeader>
          <DashboardCategories />
        </DialogContent>
      </Dialog>

      {/* Variables manager modal */}
      <Dialog open={variablesOpen} onOpenChange={setVariablesOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="relative">
            <DialogTitle>Mis Variables</DialogTitle>
            <DialogClose className="absolute right-0 top-0 rounded-sm opacity-70 hover:opacity-100 transition-opacity">
              <X className="h-4 w-4" />
              <span className="sr-only">Cerrar</span>
            </DialogClose>
          </DialogHeader>
          <VariablesTab />
        </DialogContent>
      </Dialog>

      {/* "?" tutorials (reuse the existing step content) */}
      <ProductsTutorialModal
        isOpen={showCategoryTutorial}
        onClose={() => setShowCategoryTutorial(false)}
        step={1}
      />
      <ProductsTutorialModal
        isOpen={showVariablesTutorial}
        onClose={() => setShowVariablesTutorial(false)}
        step={2}
      />
    </div>
  );
};
