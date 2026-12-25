import { useState, useEffect, useRef } from "react";
import { useTenantAuth } from "@/hooks/useTenantAuth";
import { useTenantContext } from "@/contexts/TenantContext";
import { useTenantUrl } from "@/hooks/useTenantUrl";
import { DashboardProductsAndCategories } from "@/components/dashboard/DashboardProductsAndCategories";
import { DashboardPayments } from "@/components/dashboard/DashboardPayments";
import { DashboardAnalytics } from "@/components/dashboard/DashboardAnalytics";
import { DashboardVisualEditor } from "@/components/dashboard3/DashboardVisualEditor";
import { DashboardMiPerfil } from "@/components/dashboard/DashboardMiPerfil";
import { DashboardSocial } from "@/components/dashboard/DashboardSocial";
import { DashboardOrders } from "@/components/dashboard/DashboardOrders";
import DashboardShipping from "@/components/dashboard/DashboardShipping";
import { Store, Package, CreditCard, Globe, BarChart3, LogOut, ExternalLink, Brush, User, ChevronDown, ShoppingCart, Truck, Tag, Users, Share2, Shield, MessageSquare } from "lucide-react";
import { Navigate, Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TenantSelector } from "@/components/dashboard/TenantSelector";
import { supabase } from "@/integrations/supabase/client";
import { useFavicon } from "@/hooks/useFavicon";
import { TOOGO_BLUE, useDashboardDesign } from "@/studio/dashboardDesign";
import { ToogiDock } from "@/studio/ToogiDock";
import { ACCENT_CLASS, DashboardAccentStyle } from "@/studio/DashboardAccentStyle";
import { ToogoFont } from "@/components/ToogoFont";
import { canSeeProfileTab, canSeeSection, homeSection, isStaffRole, staffTouch } from "@/lib/staff";
type DashboardSection = "productos" | "ordenes" | "pagos" | "envios" | "analytics" | "editor-visual" | "compartir" | "mi-perfil";
// Sub-pestañas dentro de "Mi Perfil". Sirven como lista blanca de deep-links:
// un ?tab= que coincida abre Mi Perfil y después la sub-pestaña correspondiente.
const PERFIL_SUBTABS = ["mis-datos", "usuarios", "mi-plan", "mis-dominios", "cupones", "whatsapp-bot", "legal"] as const;
type ProfileSubTab = typeof PERFIL_SUBTABS[number];
const MAIN_TABS: readonly DashboardSection[] = ["mi-perfil", "editor-visual", "compartir", "productos", "ordenes", "pagos", "envios", "analytics"];

const Dashboard3 = () => {
  const {
    isAuthenticated,
    isLoading,
    user,
    tenant
  } = useTenantAuth();
  const {
    tenantUrl
  } = useTenantUrl();
  const {
    isSuperAdmin,
    currentTenantId,
    setCurrentTenantId,
    isLoading: tenantLoading,
    access
  } = useTenantContext();
  const navigate = useNavigate();
  const [profileSubTab, setProfileSubTab] = useState<ProfileSubTab>("mis-datos");
  const [logoUrl, setLogoUrl] = useState<string>('');
  // Diseño del panel elegido en el Estudio (/crear): Toogi fijo a la derecha
  // y color del panel. Sin preferencia guardada, el panel se ve como siempre.
  // En toogo.store/dashboard no hay tienda "por dominio" (tenant sale null):
  // ahí se usa la tienda elegida del vendedor.
  const panelTenantId: string | undefined = tenant?.id || currentTenantId || undefined;
  const { design: panelDesign, update: updatePanelDesign } = useDashboardDesign(panelTenantId);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const docked = panelDesign?.layout === 'toogi-lado';
  // Panel clásico: Toogi flotante (la bolsa abajo a la derecha), cerrado al entrar.
  const [floatOpen, setFloatOpen] = useState(false);

  // Ya no hay "Configuración inicial" (la lista de 5 pasos): la tienda nace
  // armada desde el Estudio y Toogi acompaña lo demás.
  const [activeTab, setActiveTab] = useState<DashboardSection>("mi-perfil");

  // Soporte para deep-links: correos de renovación (?tab=mis-dominios) y el
  // regreso desde Mercado Pago tras contratar un plan (?tab=mi-plan).
  // Todas estas viven como sub-pestañas dentro de "mi-perfil", así que hay que
  // abrir la pestaña padre y después la hija.
  useEffect(() => {
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (tabParam && (PERFIL_SUBTABS as readonly string[]).includes(tabParam)) {
      setActiveTab("mi-perfil");
      setProfileSubTab(tabParam as ProfileSubTab);
    } else if (tabParam && (MAIN_TABS as readonly string[]).includes(tabParam)) {
      // Regreso desde el diseñador de plantillas (?tab=editor-visual) y similares.
      setActiveTab(tabParam as DashboardSection);
    }
  }, []);

  // Empleados: solo las secciones de su rol (los permisos de verdad los pone la
  // base). Si la sección abierta no es suya, se abre la que le toca.
  useEffect(() => {
    if (tenantLoading) return;
    if (!canSeeSection(access, activeTab)) {
      setActiveTab(homeSection(access) as DashboardSection);
    } else if (activeTab === "mi-perfil" && !canSeeProfileTab(access, profileSubTab)) {
      const first = PERFIL_SUBTABS.find((t) => canSeeProfileTab(access, t));
      if (first) setProfileSubTab(first);
    }
  }, [access, activeTab, profileSubTab, tenantLoading]);

  // Empleados: el dueño ve en Usuarios cuándo fue la última vez que entraron.
  useEffect(() => {
    if (!currentTenantId || !isStaffRole(access)) return;
    staffTouch(currentTenantId);
    const t = window.setInterval(() => staffTouch(currentTenantId), 10 * 60_000);
    return () => window.clearInterval(t);
  }, [access, currentTenantId]);

  // Abrir una sección desde cualquier parte del panel (p. ej. "Ver planes" en
  // Mis plantillas): window.dispatchEvent(new CustomEvent('toogo:open-panel', { detail: 'mi-plan' })).
  // Misma lógica que el onOpenPanel del Toogi fijo; el ref evita depender del orden de los hooks.
  const openPanelRef = useRef<(section: string) => void>(() => {});
  useEffect(() => {
    const onOpen = (e: Event) => openPanelRef.current((e as CustomEvent<string>).detail);
    window.addEventListener('toogo:open-panel', onOpen);
    return () => window.removeEventListener('toogo:open-panel', onOpen);
  }, []);

  // Load tenant logo
  useEffect(() => {
    if (tenant?.id) {
      supabase.from('tenant_settings').select('logo_url').eq('tenant_id', tenant.id).single().then(({
        data
      }) => {
        if (data?.logo_url) setLogoUrl(data.logo_url);
      });
    }
  }, [tenant?.id]);

  // Set favicon for Basic/Premium plans
  useFavicon({
    logoUrl,
    plan: tenant?.plan
  });

  // Simple authentication guard using useTenantAuth
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      console.log('User not authenticated for this tenant, redirecting to auth');
      navigate('/auth?reason=unauthorized', {
        replace: true
      });
    } else if (!isLoading && isAuthenticated && tenant) {
      console.log('User authenticated for tenant:', tenant.name);
      // Set the current tenant ID to match the domain
      if (currentTenantId !== tenant.id) {
        setCurrentTenantId(tenant.id);
      }
    }
  }, [isAuthenticated, isLoading, tenant, currentTenantId, setCurrentTenantId, navigate]);

  // Show loading state (también mientras se sabe qué es la persona en la tienda,
  // para que un empleado no vea por un instante las secciones del dueño)
  if (isLoading || (isAuthenticated && tenantLoading)) {
    return <div className="tg-app min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        <p className="text-muted-foreground mt-2">Cargando dashboard...</p>
      </div>
    </div>;
  }

  // Show auth redirect if not authenticated for this tenant
  if (!isAuthenticated) {
    return <div className="tg-app min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        <p className="text-muted-foreground mt-2">Redirigiendo a autenticación...</p>
      </div>
    </div>;
  }

  const tabItems = [{
    id: "mi-perfil" as const,
    icon: User,
    label: "Mi Perfil"
  }, {
    id: "editor-visual" as const,
    icon: Brush,
    label: "Editor Visual IA"
  }, {
    id: "compartir" as const,
    icon: Share2,
    label: "Compartir"
  }, {
    id: "productos" as const,
    icon: Package,
    label: "Mis Productos"
  }, {
    id: "ordenes" as const,
    icon: ShoppingCart,
    label: "Órdenes"
  }, {
    id: "pagos" as const,
    icon: CreditCard,
    label: "Pagos"
  }, {
    id: "envios" as const,
    icon: Truck,
    label: "Envíos"
  }, {
    id: "analytics" as const,
    icon: BarChart3,
    label: "Analytics"
  }];

  const openPanel = (section: string) => {
    if ((PERFIL_SUBTABS as readonly string[]).includes(section)) {
      if (!canSeeSection(access, "mi-perfil") || !canSeeProfileTab(access, section)) return;
      setActiveTab("mi-perfil");
      setProfileSubTab(section as ProfileSubTab);
    } else if (tabItems.some((t) => t.id === section)) {
      if (!canSeeSection(access, section)) return;
      setActiveTab(section as DashboardSection);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  openPanelRef.current = openPanel;
  const profileSubItems = [{
    id: "mis-datos" as const,
    icon: User,
    label: "Mis Datos"
  }, {
    id: "usuarios" as const,
    icon: Users,
    label: "Usuarios"
  }, {
    id: "mi-plan" as const,
    icon: CreditCard,
    label: "Mi Plan"
  }, {
    id: "mis-dominios" as const,
    icon: Globe,
    label: "Mis Dominios"
  }, {
    id: "cupones" as const,
    icon: Tag,
    label: "Cupones"
  }, {
    id: "whatsapp-bot" as const,
    icon: MessageSquare,
    label: "WhatsApp Bot"
  }, {
    id: "legal" as const,
    icon: Shield,
    label: "Legal"
  }];
  const visibleTabs = tabItems.filter((t) => canSeeSection(access, t.id));
  const visibleSubItems = profileSubItems.filter((t) => canSeeProfileTab(access, t.id));
  // Toogi del panel: dueño, administrador y superadmin (sus acciones son de
  // productos, pedidos, cupones, banners y marca).
  const toogiAllowed = access === null || access === "owner" || access === "admin" || access === "superadmin";
  return <div className={`min-h-screen bg-background ${ACCENT_CLASS} ${docked && !dockCollapsed && toogiAllowed ? 'lg:pr-[380px]' : ''}`}>
    {panelDesign?.accentColor && <DashboardAccentStyle color={panelDesign.accentColor} />}
    <ToogoFont />
    {/* Barra: píldora blanca como la de la portada */}
    <header className="px-3 pt-3 md:px-6 md:pt-4">
      <div className="mx-auto flex h-14 w-full items-center justify-between gap-2 rounded-full bg-white px-2 shadow-[0_10px_30px_rgba(17,17,17,0.06)] ring-1 ring-black/5 md:h-16 md:w-[80%] md:min-w-[720px] md:max-w-none md:px-3">
        <div className="flex min-w-0 items-center gap-2 md:gap-3">
          <Link to="/dashboard" className="flex shrink-0 items-center gap-1 pl-1" aria-label="Toogo, inicio del panel">
            <img src="/assets/toogo-mascot.png" alt="" className="h-9 w-9 object-contain md:h-10 md:w-10" />
            <img src="/assets/l2/toogo-wordmark.webp" alt="Toogo" className="hidden h-5 w-auto sm:block" />
          </Link>
          <h1 className="sr-only">Panel de tu tienda</h1>
          <span aria-hidden className="hidden h-6 w-px bg-border md:block" />
          <TenantSelector />
          <span className="hidden truncate text-sm text-muted-foreground 2xl:inline">{user.email}</span>
        </div>

        <div className="flex shrink-0 items-center gap-1 md:gap-2">
          <Button asChild variant="ghost" className="rounded-full text-xs text-foreground md:text-sm" disabled={!tenantUrl}>
            <a href={tenantUrl || '#'} target="_blank" rel="noopener noreferrer" className={!tenantUrl ? 'pointer-events-none opacity-50' : ''}>
              <ExternalLink className="mr-1 h-3 w-3 md:mr-2 md:h-4 md:w-4" />
              <span className="hidden md:inline">Ver Tienda</span>
              <span className="md:hidden">Ver tienda</span>
            </a>
          </Button>

          {isSuperAdmin && (
            <Button asChild variant="secondary" className="rounded-full text-xs md:text-sm">
              <Link to="/admin">
                <Shield className="mr-1 h-3 w-3 md:mr-2 md:h-4 md:w-4" />
                Admin
              </Link>
            </Button>
          )}

          <Button variant="ghost" onClick={() => {
            supabase.auth.signOut();
            navigate('/auth', {
              replace: true
            });
          }} className="rounded-full text-xs text-red-600 hover:bg-red-50 hover:text-red-700 md:text-sm">
            <LogOut className="mr-1 h-3 w-3 md:mr-2 md:h-4 md:w-4" />
            <span className="hidden md:inline">Cerrar Sesión</span>
            <span className="md:hidden">Salir</span>
          </Button>
        </div>
      </div>
    </header>


    {/* Main Content */}
    <main className="w-full md:w-[80%] mx-auto px-4 md:px-6 py-4 md:py-6">
      <Tabs value={activeTab} onValueChange={value => setActiveTab(value as DashboardSection)}>
        {/* Tab Navigation */}
        <div className="relative">
          <TabsList style={{ gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))` }} className="grid w-full mb-4 h-auto gap-1 rounded-full bg-white p-1.5 shadow-[0_10px_30px_rgba(17,17,17,0.05)] ring-1 ring-black/5">
            {visibleTabs.map(tab => <TabsTrigger key={tab.id} value={tab.id} className="flex items-center justify-center rounded-full px-2 md:px-4 py-2 md:py-3 text-xs md:text-sm font-medium data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm data-[state=inactive]:bg-transparent data-[state=inactive]:text-foreground/70 hover:data-[state=inactive]:text-foreground hover:data-[state=inactive]:bg-black/[0.03] transition-all duration-200">
              <tab.icon className="w-4 h-4 md:w-4 md:h-4 flex-shrink-0" />
              <span className={`hidden ${docked && !dockCollapsed ? '2xl:inline' : 'lg:inline'} md:ml-2`}>{tab.label}</span>
            </TabsTrigger>)}
          </TabsList>

        </div>

        {/* Profile Sub-menu - appears below main tabs when Mi Perfil is active */}
        {activeTab === "mi-perfil" && <div className="relative mb-8">
          {/* Sub-menu container */}
          <div className="overflow-x-auto rounded-full bg-white p-1.5 shadow-[0_10px_30px_rgba(17,17,17,0.05)] ring-1 ring-black/5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="mx-auto flex w-max items-center gap-1">
              {visibleSubItems.map(item => <Button key={item.id} variant={profileSubTab === item.id ? "default" : "ghost"} size="sm" onClick={() => setProfileSubTab(item.id)} className={`text-xs md:text-sm rounded-full ${profileSubTab === item.id ? "bg-primary text-primary-foreground hover:bg-primary/90" : "text-foreground/70 hover:bg-primary/10 hover:text-primary"}`}>
                <item.icon className="w-3 h-3 md:w-4 md:h-4 mr-1 md:mr-2" />
                {item.label}
              </Button>)}
            </div>
          </div>
        </div>}

        {/* Tab Contents */}
        <TabsContent value="productos">
          <DashboardProductsAndCategories onNavigateToUpgrade={() => {
            setActiveTab("mi-perfil");
            setProfileSubTab("mi-plan");
          }} />
        </TabsContent>

        <TabsContent value="ordenes">
          <DashboardOrders />
        </TabsContent>

        <TabsContent value="editor-visual">
          <DashboardVisualEditor />
        </TabsContent>

        <TabsContent value="compartir">
          <DashboardSocial />
        </TabsContent>

        <TabsContent value="pagos">
          <DashboardPayments />
        </TabsContent>

        <TabsContent value="envios">
          <DashboardShipping />
        </TabsContent>

        <TabsContent value="analytics">
          <DashboardAnalytics />
        </TabsContent>

        <TabsContent value="mi-perfil">
          <DashboardMiPerfil activeSubTab={profileSubTab} onSubTabChange={setProfileSubTab} />
        </TabsContent>
      </Tabs>
    </main>
    {/* Toogi del panel (el agente que conoce tu tienda): fijo a la derecha o
        flotante en el panel clásico. Antes, en el clásico salía el chat de
        ventas de la portada. */}
    {panelTenantId && toogiAllowed && (
      <ToogiDock
        // Una plática por tienda: al cambiar de tienda, Toogi empieza con la
        // suya y nunca usa lo que se habló (o la imagen que generó) en otra.
        key={panelTenantId}
        tenantId={panelTenantId}
        accent={panelDesign?.accentColor || TOOGO_BLUE}
        floating={!docked}
        collapsed={docked ? dockCollapsed : !floatOpen}
        onCollapsedChange={docked ? setDockCollapsed : (v) => setFloatOpen(!v)}
        onToggleFloating={() => {
          if (docked) { setFloatOpen(true); updatePanelDesign({ layout: 'clasico' }); }
          else { setDockCollapsed(false); updatePanelDesign({ layout: 'toogi-lado' }); }
        }}
        onOpenPanel={openPanel}
      />
    )}
  </div>;
};
export default Dashboard3;