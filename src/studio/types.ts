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
}

export type DashboardLayout = 'toogi-lado' | 'clasico';
export type DashboardAccent = 'toogo' | 'marca' | 'negro';

export interface DashboardDesign {
  layout: DashboardLayout;
  accent: DashboardAccent;
}
