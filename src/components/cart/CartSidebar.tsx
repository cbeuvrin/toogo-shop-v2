import React from 'react';
import { useCart } from '@/contexts/CartContext';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Minus, Plus, X, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { CheckoutModal } from './CheckoutModal';

interface CartSidebarProps {
  checkoutConfig?: any;
}

// Keep the list scrollable while totals and checkout stay within the viewport.
// The scoped last-child selector sizes SheetContent's built-in close control.
const panelClassName = 'flex h-[100dvh] w-full flex-col gap-0 overflow-hidden p-4 sm:max-w-lg sm:p-6 [&>button:last-child]:right-2 [&>button:last-child]:top-2 [&>button:last-child]:flex [&>button:last-child]:h-11 [&>button:last-child]:w-11 [&>button:last-child]:items-center [&>button:last-child]:justify-center';

export const CartSidebar: React.FC<CartSidebarProps> = ({ checkoutConfig }) => {
  const { 
    items, 
    totalItems, 
    totalPrice, 
    updateQuantity, 
    removeItem, 
    isOpen, 
    toggleCart 
  } = useCart();
  
  const [showCheckout, setShowCheckout] = useState(false);

  if (items.length === 0) {
    return (
      <Sheet open={isOpen} onOpenChange={toggleCart}>
        <SheetContent className={panelClassName}>
          <SheetHeader className="min-h-11 shrink-0 justify-center pr-10">
            <SheetTitle className="flex shrink-0 items-center gap-2">
              <ShoppingBag className="w-5 h-5" />
              Tu Carrito
            </SheetTitle>
          </SheetHeader>
          
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto py-6 text-center">
            <ShoppingBag className="w-16 h-16 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">Tu carrito está vacío</h3>
            <p className="text-muted-foreground">
              Agrega productos para comenzar tu compra
            </p>
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <>
      <Sheet open={isOpen} onOpenChange={toggleCart}>
        <SheetContent className={panelClassName}>
          <SheetHeader className="min-h-11 shrink-0 justify-center pr-10">
            <SheetTitle className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex shrink-0 items-center gap-2">
                <ShoppingBag className="w-5 h-5" />
                Tu Carrito
              </div>
              <Badge variant="secondary">
                {totalItems} {totalItems === 1 ? 'artículo' : 'artículos'}
              </Badge>
            </SheetTitle>
          </SheetHeader>

          <ScrollArea className="-mx-4 mt-4 min-h-0 flex-1 px-4 sm:-mx-6 sm:px-6">
            <div className="space-y-4 pb-1">
              {items.map((item) => (
                <div key={item.id} className="flex items-start gap-3 rounded-lg border p-3 sm:gap-4 sm:p-4">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-muted">
                    {item.images[0] ? (
                      <img
                        src={item.images[0]}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-muted flex items-center justify-center">
                        <ShoppingBag className="w-6 h-6 text-muted-foreground" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="min-w-0 flex-1 break-words text-sm font-medium leading-tight line-clamp-2">
                        {item.title}
                      </h4>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeItem(item.id)}
                        aria-label={`Eliminar ${item.title}`}
                        className="h-11 w-11 shrink-0 p-0 text-muted-foreground hover:text-destructive"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-sm">
                        <div className="font-medium">${item.price_mxn} MXN</div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          aria-label={`Disminuir cantidad de ${item.title}`}
                          className="h-11 w-11 shrink-0 p-0"
                          disabled={item.quantity <= 1}
                        >
                          <Minus className="w-3 h-3" />
                        </Button>
                        
                        <span className="w-8 text-center text-sm font-medium">
                          {item.quantity}
                        </span>
                        
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          aria-label={`Aumentar cantidad de ${item.title}`}
                          className="h-11 w-11 shrink-0 p-0"
                          disabled={item.quantity >= item.stock}
                        >
                          <Plus className="w-3 h-3" />
                        </Button>
                      </div>
                    </div>

                    {item.quantity >= item.stock && (
                      <p className="text-xs text-destructive">
                        Stock máximo: {item.stock}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>

          <div className="mt-4 shrink-0 space-y-4 border-t pt-4 pb-[env(safe-area-inset-bottom)]">
            <div className="flex justify-between font-medium text-lg">
              <span>Total:</span>
              <span>${totalPrice.toFixed(2)} MXN</span>
            </div>

            <Button 
              className="w-full" 
              size="lg"
              onClick={() => setShowCheckout(true)}
            >
              Proceder al Checkout
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <CheckoutModal 
        open={showCheckout} 
        onOpenChange={setShowCheckout}
        preloadedConfig={checkoutConfig}
      />
    </>
  );
};