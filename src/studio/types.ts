import type { ThemeProposal } from '@/lib/applyThemeProposal';
import type { Palette } from './designEngine';

// Lo que el Estudio va aprendiendo del vendedor durante la entrevista.
export type StyleId = 'minimalista' | 'elegante' | 'divertido' | 'natural' | 'atrevido' | 'editorial';
export type PaymentsChoice = 'mercadopago' | 'whatsapp' | 'ambos';
export type LogoChoice = 'subido' | 'ia' | 'solo-nombre';

export interface StudioBrief {
  idea: string;              // "vendo velas artesanales de soya"
  storeName: string;
  subdomain: string;         // sin ".toogo.store"
  style: StyleId | null;
  logoChoice: LogoChoice | null;
  logoDataUrl: string | null; // logo subido, solo vive en el navegador hasta crear la tienda
  logoColors: string[];       // colores dominantes del logo subido
  palette: Palette | null;    // paleta elegida en el paso Color (null = sorpréndeme)
  paletteName: string | null;
  payments: PaymentsChoice | null;
  /** Paso Productos: pegó su lista o quiere unos de ejemplo (null = aún no; también sesiones de antes del paso). */
  productsChoice?: ProductsChoice | null;
  /** Lo que pegó, tal cual (para volver a editarlo). */
  productsText?: string;
  /** Su lista ya revisada. */
  products?: StudioProduct[];
}

export type ProductsChoice = 'lista' | 'ejemplos';

/** Un producto de la lista del vendedor. price null = no trae precio (se guarda oculto). */
export interface StudioProduct {
  title: string;
  price: number | null;
  description: string;
}

export interface SampleProduct {
  title: string;
  price: number;
  description: string;
  category: string;
}

// Una propuesta de diseño = tema aplicable (mismo formato que el Diseñador IA)
// + el contenido de muestra con el que se pinta la vista previa.
export interface DesignProposal extends ThemeProposal {
  id: string;
  heroTitle: string;
  heroMessage: string;
  categories: string[];
  products: SampleProduct[];
  emoji: string;
  /** Texto del botón de la portada según el giro (p. ej. calzado: «Ver modelos»); sin valor, el del diseño. */
  ctaLabel?: string;
  /** 'ia' = dirección creativa de studio-directions; sin valor = motor local. */
  source?: 'ia' | 'local';
  /** Id de la dirección del catálogo (minimalista, editorial, lujo…). */
  direction?: string;
  directionLabel?: string;
  /** Brief, concepto de logo y dirección fotográfica: ai-quick-setup los usa al crear la tienda. */
  creative?: {
    brand: { audience: string; personality: string[]; positioning: string; tone: string };
    logo: { mark: string; layout: string; concept: string; typography: string; reason: string };
    photo: { setting: string; lighting: string; mood: string; composition: string; banner_scene: string };
  };
}

export type DashboardLayout = 'toogi-lado' | 'clasico';
export type DashboardAccent = 'toogo' | 'marca' | 'negro';

export interface DashboardDesign {
  layout: DashboardLayout;
  accent: DashboardAccent;
}
