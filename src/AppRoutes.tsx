import { Routes, Route, Navigate } from "react-router-dom";
import React, { Suspense } from "react";
import { LoadingScreen } from "./components/ui/LoadingScreen";
import { SmartHomePage } from "./components/SmartHomePage";
import { ToogoPage } from "./components/ToogoPage";

// Lazy loading of pages for code splitting optimization
const Index = React.lazy(() => import("./pages/Index"));
const LandingOriginal = React.lazy(() => import("./pages/Index"));
const Landing4 = React.lazy(() => import("./pages/Landing4"));
const LandingNueva = React.lazy(() => import("./pages/LandingNueva"));
const Auth = React.lazy(() => import("./pages/Auth"));
const Tienda = React.lazy(() => import("./pages/Tienda"));
const Catalogo = React.lazy(() => import("./pages/Catalogo"));
const Dashboard3 = React.lazy(() => import("./pages/Dashboard3"));
const Admin = React.lazy(() => import("./pages/Admin"));
const PaymentSuccess = React.lazy(() => import("./pages/PaymentSuccess"));
const PaymentError = React.lazy(() => import("./pages/PaymentError"));
const AuthHandshake = React.lazy(() => import("./pages/AuthHandshake"));
const NotFound = React.lazy(() => import("./pages/NotFound"));
const SubdomainAvailablePage = React.lazy(() => import("./pages/SubdomainAvailablePage"));
const Precios = React.lazy(() => import("./pages/Precios"));
const TerminosCondiciones = React.lazy(() => import("./pages/TerminosCondiciones"));
const PoliticaPrivacidad = React.lazy(() => import("./pages/PoliticaPrivacidad"));
const LiberacionResponsabilidad = React.lazy(() => import("./pages/LiberacionResponsabilidad"));
const StoreBeingCreated = React.lazy(() => import("./pages/StoreBeingCreated"));
const AyudaConfigurarPagos = React.lazy(() => import("./pages/AyudaConfigurarPagos"));
const MercadopagoConnected = React.lazy(() => import("./pages/MercadopagoConnected"));
const Blog = React.lazy(() => import("./pages/Blog"));
const BlogPost = React.lazy(() => import("./pages/BlogPost"));
const Soporte = React.lazy(() => import("./pages/Soporte"));
const BajaRecordatorios = React.lazy(() => import("./pages/BajaRecordatorios"));
const Invitacion = React.lazy(() => import("./pages/Invitacion"));
const ProductDetail = React.lazy(() => import("./pages/ProductDetail"));
// Estudio IA (rama studio): crear la tienda conversando, estilo Lovable.
const StudioPage = React.lazy(() => import("./studio/StudioPage"));
const StudioPreviewPage = React.lazy(() => import("./studio/StudioPreviewPage"));
// Mis plantillas (planes de pago): diseñador de plantillas propias a pantalla completa.
const TemplateDesignerPage = React.lazy(() => import("./studio/TemplateDesignerPage"));

export const AppRoutes = () => {
    return (
        <Suspense fallback={<LoadingScreen />}>
            <Routes>
                {/* SmartHomePage handles redirection logic */}
                <Route path="/" element={<SmartHomePage />} />
                <Route path="/landing4" element={<Landing4 />} />
                <Route path="/landing-nueva" element={<LandingNueva />} />
                {/* La landing nueva ya es la portada */}
                <Route path="/nueva" element={<Navigate to="/" replace />} />
                <Route path="/landing-original" element={<LandingOriginal />} />

                {/* Lazy loaded routes */}
                <Route path="/auth" element={<ToogoPage><Auth /></ToogoPage>} />
                <Route path="/tienda" element={<Tienda />} />
                <Route path="/catalogo" element={<Catalogo />} />
                <Route path="/dashboard" element={<Dashboard3 />} />
                <Route path="/admin" element={<ToogoPage><Admin /></ToogoPage>} />
                <Route path="/payment-success" element={<PaymentSuccess />} />
                <Route path="/payment-error" element={<PaymentError />} />
                <Route path="/store-being-created" element={<ToogoPage><StoreBeingCreated /></ToogoPage>} />
                <Route path="/auth/handshake" element={<ToogoPage><AuthHandshake /></ToogoPage>} />
                <Route path="/subdomain-demo" element={<SubdomainAvailablePage subdomain="test123" />} />
                <Route path="/terminos-condiciones" element={<ToogoPage><TerminosCondiciones /></ToogoPage>} />
                <Route path="/politica-privacidad" element={<ToogoPage><PoliticaPrivacidad /></ToogoPage>} />
                <Route path="/liberacion-responsabilidad" element={<ToogoPage><LiberacionResponsabilidad /></ToogoPage>} />
                <Route path="/ayuda/configurar-pagos" element={<ToogoPage><AyudaConfigurarPagos /></ToogoPage>} />
                <Route path="/mercadopago-connected" element={<ToogoPage><MercadopagoConnected /></ToogoPage>} />
                <Route path="/blog" element={<Blog />} />
                <Route path="/blog/:slug" element={<BlogPost />} />
                <Route path="/precios" element={<Precios />} />
                <Route path="/soporte" element={<ToogoPage><Soporte /></ToogoPage>} />
                <Route path="/baja" element={<ToogoPage><BajaRecordatorios /></ToogoPage>} />
                <Route path="/invitacion" element={<ToogoPage><Invitacion /></ToogoPage>} />
                <Route path="/product/:slug" element={<ProductDetail />} />
                <Route path="/crear" element={<StudioPage />} />
                <Route path="/crear/preview" element={<StudioPreviewPage />} />
                <Route path="/dashboard/plantillas/nueva" element={<TemplateDesignerPage />} />
                <Route path="/dashboard/plantillas/:id" element={<TemplateDesignerPage />} />
                {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                <Route path="*" element={<NotFound />} />
            </Routes>
        </Suspense>
    );
};
