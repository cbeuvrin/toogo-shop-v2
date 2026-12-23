import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronLeft, ExternalLink, CheckCircle2, AlertCircle } from 'lucide-react';
import toogoLogo from '@/assets/toogo-logo-help.png';
import toogoMascot from '@/assets/toogo-mascot-help.png';

// Las tiendas cobran con Mercado Pago (conexión OAuth, botón "Conectar con MercadoPago")
// y con pedidos por WhatsApp. PayPal y Stripe no están disponibles en el checkout de las
// tiendas: no los anuncies aquí hasta que funcionen de punta a punta.
type Provider = 'mercadopago' | 'whatsapp';
const PROVIDERS: Provider[] = ['mercadopago', 'whatsapp'];

const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <div className="flex gap-4">
    <div className="flex-shrink-0">
      <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold">
        {n}
      </div>
    </div>
    <div className="flex-1">
      <h3 className="font-semibold mb-2">{title}</h3>
      {children}
    </div>
  </div>
);

const AyudaConfigurarPagos = () => {
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<Provider>('mercadopago');

  useEffect(() => {
    const provider = searchParams.get('provider') as Provider | null;
    if (provider && PROVIDERS.includes(provider)) {
      setActiveTab(provider);
    }
  }, [searchParams]);

  const tabClass = (tab: Provider) =>
    `rounded-[30px] min-w-[180px] ${activeTab === tab ? 'bg-primary hover:bg-primary/90 text-primary-foreground' : ''}`;

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#E0E0E0' }}>
      {/* Header */}
      <nav className="w-full max-w-[95%] lg:max-w-[80%] mx-auto px-4 lg:px-6 py-4 lg:py-6">
        <div className="flex items-center justify-between bg-white rounded-full px-4 lg:px-8 py-3 lg:py-4 shadow-sm border border-gray-100">
          <div className="flex items-center gap-4">
            <img src={toogoLogo} alt="Toogo" className="h-8 lg:h-10 w-auto" />
            <h1 className="text-lg lg:text-xl font-semibold">Centro de Ayuda</h1>
          </div>
          <Button variant="outline" asChild className="rounded-full">
            <Link to="/dashboard">
              <ChevronLeft className="mr-2 h-4 w-4" />
              <span className="hidden sm:inline">Volver</span>
            </Link>
          </Button>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="max-w-[95%] lg:max-w-[80%] mx-auto px-4 lg:px-6 py-8 lg:py-16">
        <div className="flex flex-col lg:flex-row items-center gap-8 lg:gap-12 bg-white rounded-2xl lg:rounded-3xl p-8 lg:p-12 shadow-lg mb-8">
          <div className="flex-shrink-0">
            <img
              src={toogoMascot}
              alt="Mascota de Toogo"
              className="w-48 lg:w-64 h-auto animate-bounce-slow"
            />
          </div>
          <div className="flex-1 text-center lg:text-left">
            <h2 className="text-4xl lg:text-5xl font-bold mb-4">
              ¡Hola! Te ayudo a configurar tus métodos de pago
            </h2>
            <p className="text-lg text-muted-foreground mb-6">
              Tu tienda cobra de dos formas y puedes activar las dos: con tarjeta a través de
              Mercado Pago, y con pedidos por WhatsApp en los que acuerdas el pago con tu cliente.
            </p>
            <div className="flex flex-wrap gap-2 justify-center lg:justify-start">
              <Badge variant="outline" className="text-sm">
                <CheckCircle2 className="mr-1 h-3 w-3" />
                Sin copiar claves
              </Badge>
              <Badge variant="outline" className="text-sm">
                <CheckCircle2 className="mr-1 h-3 w-3" />
                Paso a paso
              </Badge>
              <Badge variant="outline" className="text-sm">
                <CheckCircle2 className="mr-1 h-3 w-3" />
                Listo en minutos
              </Badge>
            </div>
          </div>
        </div>

        {/* Botones de forma de pago */}
        <div className="flex flex-col sm:flex-row gap-4 mb-8 justify-center">
          <Button
            onClick={() => setActiveTab('mercadopago')}
            variant={activeTab === 'mercadopago' ? 'default' : 'outline'}
            className={tabClass('mercadopago')}
          >
            💳 Mercado Pago
          </Button>
          <Button
            onClick={() => setActiveTab('whatsapp')}
            variant={activeTab === 'whatsapp' ? 'default' : 'outline'}
            className={tabClass('whatsapp')}
          >
            💬 Pedidos por WhatsApp
          </Button>
        </div>

        {/* Mercado Pago */}
        {activeTab === 'mercadopago' && (
          <Card className="rounded-2xl lg:rounded-3xl shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="text-2xl">💳</span>
                Conectar Mercado Pago
              </CardTitle>
              <CardDescription>
                Tus clientes pagan con tarjeta de crédito, débito o saldo de Mercado Pago sin salir de
                tu tienda, y el dinero llega directo a tu cuenta. No tienes que copiar ni pegar claves.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <Step n={1} title="Ten lista tu cuenta de Mercado Pago">
                <p className="text-muted-foreground mb-3">
                  Si todavía no tienes cuenta, puedes crearla durante la conexión. Te recomendamos usar
                  una cuenta para tu negocio y completar tus datos fiscales (RFC si estás en México es
                  importante para reducir retenciones).
                </p>
                <Button variant="outline" size="sm" asChild>
                  <a href="https://www.mercadopago.com.mx/hub/registration/landing" target="_blank" rel="noopener noreferrer">
                    Registrarse en Mercado Pago
                    <ExternalLink className="ml-2 h-3 w-3" />
                  </a>
                </Button>
              </Step>

              <Step n={2} title="Entra a «Pagos» en tu panel">
                <p className="text-muted-foreground mb-3">
                  En tu panel de TOOGO abre la sección <strong>Pagos</strong> y da clic en el botón azul{' '}
                  <strong>«Conectar con MercadoPago»</strong>.
                </p>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/dashboard">Ir a mi panel</Link>
                </Button>
              </Step>

              <Step n={3} title="Inicia sesión y autoriza la conexión">
                <p className="text-muted-foreground">
                  Mercado Pago te pide entrar con tu cuenta y autorizar a TOOGO. Al terminar, regresas
                  solo a tu panel.
                </p>
              </Step>

              <Step n={4} title="Listo: ya puedes cobrar con tarjeta">
                <p className="text-muted-foreground mb-3">
                  En <strong>Pagos</strong> verás <strong>«Conectado»</strong> con el correo de tu cuenta. Desde
                  ese momento tu tienda muestra el pago con tarjeta en el checkout, y cuando un pago se
                  aprueba, el pedido aparece en <strong>Órdenes</strong> como pagado.
                </p>
                <div className="bg-muted/50 border rounded-lg p-4 flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
                  <p className="text-sm">
                    ¿Lo tenías configurado con claves? Si en <strong>Pagos</strong> ves{' '}
                    <strong>«Método antiguo»</strong>, da clic en <strong>«Reconectar con MercadoPago»</strong>.
                  </p>
                </div>
              </Step>
            </CardContent>
          </Card>
        )}

        {/* WhatsApp */}
        {activeTab === 'whatsapp' && (
          <Card className="rounded-2xl lg:rounded-3xl shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="text-2xl">💬</span>
                Recibir pedidos por WhatsApp
              </CardTitle>
              <CardDescription>
                Tu cliente arma su carrito y te manda el pedido completo por WhatsApp. Ustedes acuerdan el
                pago: transferencia, depósito o efectivo al entregar.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <Step n={1} title="Activa WhatsApp en «Pagos»">
                <p className="text-muted-foreground">
                  En tu panel abre <strong>Pagos</strong> y prende el interruptor de <strong>WhatsApp</strong>.
                </p>
              </Step>

              <Step n={2} title="Escribe tu número y guarda">
                <p className="text-muted-foreground">
                  Escríbelo con código de país (por ejemplo <strong>+52</strong> para México) y da clic en{' '}
                  <strong>«Guardar configuración de pago»</strong>.
                </p>
              </Step>

              <Step n={3} title="Te llega el pedido completo">
                <p className="text-muted-foreground">
                  Cuando un cliente compra, se le abre WhatsApp con su pedido ya escrito para mandártelo:
                  productos, envío, total y sus datos de entrega. El pedido también queda en{' '}
                  <strong>Órdenes</strong> como pendiente.
                </p>
              </Step>

              <Step n={4} title="Confirma el pago y márcalo como pagado">
                <p className="text-muted-foreground mb-3">
                  Cuando el dinero esté en tu cuenta, cambia el pedido a <strong>Pagado</strong> desde{' '}
                  <strong>Órdenes</strong>, o pídeselo a Toogi por WhatsApp: «marca el pedido de Ana como pagado».
                </p>
                <div className="bg-muted/50 border rounded-lg p-4 flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
                  <p className="text-sm">
                    Antes de enviar, revisa en la app de tu banco que el dinero sí llegó. Una captura de
                    pantalla no es un pago.
                  </p>
                </div>
              </Step>
            </CardContent>
          </Card>
        )}

        {/* Footer Help Section */}
        <Card className="mt-12">
          <CardContent className="pt-6">
            <div className="flex flex-col md:flex-row items-center gap-6">
              <img
                src={toogoMascot}
                alt="Mascota de Toogo"
                className="w-32 h-32"
              />
              <div className="flex-1 text-center md:text-left">
                <h3 className="text-2xl font-bold mb-2">¿Necesitas más ayuda?</h3>
                <p className="text-muted-foreground mb-4">
                  Si tienes problemas para conectar tus pagos, el equipo de soporte de Toogo está para ayudarte.
                </p>
                <div className="flex flex-wrap gap-3 justify-center md:justify-start">
                  <Button variant="default" asChild>
                    <a href="mailto:soporte@toogo.store">
                      Contactar Soporte
                    </a>
                  </Button>
                  <Button variant="outline" asChild>
                    <Link to="/dashboard">
                      Volver al Dashboard
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
};

export default AyudaConfigurarPagos;
