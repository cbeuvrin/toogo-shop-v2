import { useEffect, useState, useRef } from 'react';
import { List } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/hooks/use-mobile';
interface Heading {
  id: string;
  text: string;
  level: number;
}
interface TableOfContentsProps {
  headings: Heading[];
}
export function TableOfContents({
  headings
}: TableOfContentsProps) {
  const [activeId, setActiveId] = useState<string>('');
  const isMobile = useIsMobile();
  const [isOpen, setIsOpen] = useState(!isMobile); // Desktop: abierto, Móvil: cerrado
  const observerRef = useRef<IntersectionObserver | null>(null);

  // Scroll spy con cleanup adecuado
  useEffect(() => {
    if (headings.length === 0) return;

    // Limpiar observer anterior si existe
    if (observerRef.current) {
      observerRef.current.disconnect();
    }
    observerRef.current = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          setActiveId(entry.target.id);
        }
      });
    }, {
      rootMargin: '-20% 0% -35% 0%',
      threshold: 1
    });

    // Observe all heading elements
    headings.forEach(({
      id
    }) => {
      const element = document.getElementById(id);
      if (element && observerRef.current) {
        observerRef.current.observe(element);
      }
    });

    // Cleanup
    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
    };
  }, [headings]);
  if (headings.length === 0) {
    return null;
  }
  const handleClick = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      const offset = 110; // Barra flotante del blog
      const elementPosition = element.getBoundingClientRect().top + window.pageYOffset;
      const offsetPosition = elementPosition - offset;
      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth'
      });
    }
  };
  const renderHeadings = () => <nav className="space-y-1">
      {headings.map(heading => <button key={heading.id} onClick={() => handleClick(heading.id)} className={`
            w-full text-left text-sm transition-all duration-200 rounded-xl px-3 py-2
            ${heading.level === 2 ? 'font-medium' : ''}
            ${heading.level === 3 ? 'pl-6 text-muted-foreground' : ''}
            ${heading.level === 4 ? 'pl-9 text-muted-foreground text-xs' : ''}
            ${activeId === heading.id ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-secondary'}
          `}>
          {heading.text}
        </button>)}
    </nav>;
  return <>
      {/* Desktop Version - Sticky y Collapsible */}
      <div className="hidden lg:sticky lg:top-28 lg:block">
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <div className="overflow-hidden rounded-[20px] bg-background/70">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" className="h-auto w-full justify-between rounded-[20px] p-4 hover:bg-secondary">
                <div className="flex items-center gap-2">
                  <List className="w-5 h-5 text-primary" />
                  <span className="font-semibold">En este artículo</span>
                </div>
                <span className="text-muted-foreground text-sm">
                  {isOpen ? 'Cerrar' : 'Abrir'}
                </span>
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="px-4 pb-4">
              {renderHeadings()}
            </CollapsibleContent>
          </div>
        </Collapsible>
      </div>

      {/* Mobile Version - Collapsible */}
      <div className="lg:hidden mb-8">
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <div className="overflow-hidden rounded-[20px] bg-background/70">
            <CollapsibleTrigger asChild>
              <Button variant="ghost" className="h-auto w-full justify-between rounded-[20px] p-4 hover:bg-secondary">
                <div className="flex items-center gap-2">
                  <List className="w-5 h-5 text-primary" />
                  <span className="font-semibold">En este artículo</span>
                </div>
                <span className="text-muted-foreground text-sm">
                  {isOpen ? 'Cerrar' : 'Ver índice'}
                </span>
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="px-4 pb-4">
              {renderHeadings()}
            </CollapsibleContent>
          </div>
        </Collapsible>
      </div>
    </>;
}