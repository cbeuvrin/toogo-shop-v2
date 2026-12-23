import { writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
export const origin = 'http://127.0.0.1:8084';
export async function prepareReview(root = process.cwd()) {
  const html = path.join(root, '__reference-templates.html');
  const source = path.join(root, 'src/__reference-templates.tsx');
  await writeFile(html, '<html lang="es"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module" src="/src/__reference-templates.tsx"></script></body></html>');
  await writeFile(source, `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/components/AuthProvider';
import { TenantProvider } from '@/contexts/TenantContext';
import { CartProvider, useCart } from '@/contexts/CartContext';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TemplateRenderer } from '@/pages/Tienda';
import { ProductDetailModal } from '@/templates/productDetail/ProductDetailModal';
import { StorePreview } from '@/components/dashboard3/StorePreview';
import { getTemplateEditorConfig } from '@/templates/editorConfig';
import { TEMPLATES } from '@/lib/templatesCatalog';
import { getCroppedImg } from '@/utils/cropImage';
import '@/index.css';
const ASSET='/assets/templates/demos/';
function Review() {
 const location=useLocation(),navigate=useNavigate(),cart=useCart();
 const query=new URLSearchParams(location.search),[variant]=useState(query.get('design')||'bazar');
 const editor=query.get('editor')==='1',device=query.get('device')||'desktop';
 const glow=variant==='glow',config=getTemplateEditorConfig(variant);
 const [product,setProduct]=useState(null),[edits,setEdits]=useState([]);
 const groups=glow?['Cuadernos','Plumas','Agendas']:['Mujer','Hombre','Accesorios'];
 const catImages=glow?['glow-cuadernos.webp','glow-plumas.webp','glow-agendas.webp']:['bazar-chaqueta.webp','bazar-jeans.webp','bazar-lentes.webp'];
 const categories=groups.map((name,i)=>({id:'cat-'+i,name,slug:name.toLowerCase(),show_on_home:true,showOnHome:true,imageUrl:ASSET+catImages[i]}));
 const names=glow?['Cuaderno Ondas','Plumas Pastel','Agenda Nube','Cuaderno Floral','Set de plumas','Agenda de ideas']:['Chaqueta de piel','Suéter tejido','Jeans vintage','Lentes de sol'];
 const pictures=glow?['glow-cuadernos.webp','glow-plumas.webp','glow-agendas.webp','glow-cuadernos.webp','glow-plumas.webp','glow-agendas.webp']:['bazar-chaqueta.webp','bazar-sueter.webp','bazar-jeans.webp','bazar-lentes.webp'];
 const products=names.map((title,i)=>({id:'product-'+i,title,name:title,slug:'pieza-'+i,description:glow?'Una pieza de papelería para tus próximas ideas.':'Una pieza seleccionada para darle otra vida a tu estilo.',price_mxn:glow?149+i*40:349+i*100,sale_price_mxn:i===1?glow?159:399:null,stock:10,product_type:'simple',status:'active',images:[{url:ASSET+pictures[i],id:'image-'+i,sort:0}],categories:[categories[i%3]],variations:[]}));
 const storeName=query.has('long')?'Una tienda con un nombre bastante largo':glow?'glow':'bazar segunda vida';
 const settings={template_id:variant,store_name:storeName,logo_size:3.5};
 const styles=query.has('override')?{title:{fontSize:72,fontSizeTablet:44,fontSizeMobile:32,color:'#542E76'},cta1:{bgColor:'#542E76',color:'#FFFFFF'},cta2:{enabled:false},sectionTitle2:{text:'Tu selección'}}:{};
 const hero={title:config.elements.title.defaultText,message:config.elements.message.defaultText,sectionBg:query.has('override')?{hero:'#F2E9FA',section1:'#FCFAFF',section2:'#F7EFFA',footer:'#F4ECF8'}:{},styles};
 const banners=query.has('no-photo')?[]:[{id:'banner-0',sort:0,imageUrl:ASSET+(glow?'glow-hero.webp':'bazar-hero.webp'),position:'center center',positionMobile:'center center',positionTablet:'center center'}];
 const data={logo:{url:'',alt:storeName},products,categories,banners,hero,contact:{email:'hola@example.test',whatsapp:'',address:'',facebook:'',instagram:''},allColors:{}};
 const filtered=location.pathname==='/catalogo'?products.filter(p=>(!query.get('search')||p.title.toLowerCase().includes(query.get('search').toLowerCase()))&&(!query.get('category')||p.categories.some(c=>c.slug===query.get('category')))):products;
 const catalogTitle=categories.find(c=>c.slug===query.get('category'))?.name||(query.get('search')?'Resultados para «'+query.get('search')+'»':'Catálogo');
 const props={effectiveSettings:settings,storeData:{settings,tenant:{name:storeName}},products:filtered,categories,banners,hero,view:location.pathname==='/catalogo'?'catalog':'home',catalogTitle,catalogCount:filtered.length,featuredProducts:products.map(p=>p.id),contactData:data.contact,onProductClick:setProduct,navigate,toggleCart:cart.toggleCart};
 (window as any).review={templates:TEMPLATES,edits,items:cart.items,crop:getCroppedImg};
 return <>{editor?<div style={{width:Number(query.get('canvas')||(device==='mobile'?390:device==='tablet'?820:1440)),maxWidth:'100%',margin:'auto'}}><StorePreview data={data as any} deviceMode={device as any} templateId={variant} isEditorMode={query.get('editing')!=='0'} onEditElement={(kind,id)=>setEdits([...edits,{kind,id}])} onDeleteProduct={()=>{}} onDeleteCategory={()=>{}}/></div>:<TemplateRenderer {...props}/> }<ProductDetailModal open={!!product} product={product} effectiveSettings={settings} onOpenChange={open=>{if(!open)setProduct(null)}}/></>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><TooltipProvider><AuthProvider><TenantProvider><CartProvider><BrowserRouter><Review/></BrowserRouter></CartProvider></TenantProvider></AuthProvider></TooltipProvider></QueryClientProvider>);
`);
  return { url: origin + '/__reference-templates.html', cleanup: async () => { await rm(html,{force:true}); await rm(source,{force:true}); } };
}
