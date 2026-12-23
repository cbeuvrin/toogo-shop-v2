import assert from 'node:assert/strict';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = process.cwd();
const require = createRequire(path.join(root, 'package.json'));
const puppeteer = require('puppeteer-core');
const output = path.join(root, 'docs/template-batch-13');
const origin = 'http://127.0.0.1:8084';
const html = path.join(root, '__template-review.html');
const source = path.join(root, 'src/__template-review.tsx');
await mkdir(output, { recursive: true });
await writeFile(html, '<html lang="es"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module" src="/src/__template-review.tsx"></script></body></html>');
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
import '@/index.css';
const art = (i, color='#DACCB9') => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="'+color+'"/><ellipse cx="400" cy="825" rx="220" ry="32" fill="#000" opacity=".08"/><rect x="255" y="320" width="290" height="485" rx="75" fill="'+['#8963A8','#AA694E','#2F51DF'][i%3]+'"/><rect x="340" y="220" width="120" height="125" rx="10" fill="#E5D6B7"/><rect x="292" y="455" width="216" height="175" rx="3" fill="#FAF5E9"/><text x="400" y="540" text-anchor="middle" fill="#3C322F" font-family="Georgia" font-size="32">TOOGO</text><text x="400" y="585" text-anchor="middle" fill="#3C322F" font-size="18">COLECCIÓN '+(i+1)+'</text></svg>');
const products = ['Sérum esencial','Bálsamo suave','Kit de cuidado','Aceite botánico','Crema de manos','Jabón natural'].map((title,i)=>({ id:'product-'+i, title, name:title, slug:'pieza-'+i, description:'Una pieza de nuestra colección de muestra.', price_mxn:120+i*90, sale_price_mxn:i===1?150:null, stock:10, product_type:'simple', status:'active', images:[{url:art(i),id:'image-'+i,sort:0}], categories:[{id:i%2?'cat-1':'cat-0',name:i%2?'Cuerpo':'Rostro',slug:i%2?'cuerpo':'rostro'}] }));
const categories=[{id:'cat-0',name:'Rostro',slug:'rostro',show_on_home:true,showOnHome:true},{id:'cat-1',name:'Cuerpo',slug:'cuerpo',show_on_home:true,showOnHome:true}];
function Review(){
 const location=useLocation(), navigate=useNavigate(), cart=useCart();
 const query=new URLSearchParams(location.search); const [variant]=useState(query.get('design')||'aurora');
 const editor=query.get('editor')==='1', device=query.get('device')||'desktop';
 const [product,setProduct]=useState(null), [edits,setEdits]=useState([]);
 const config=getTemplateEditorConfig(variant);
 const settings={template_id:variant,store_name:query.has('long')?'Un nombre de tienda bastante largo para probar el diseño':variant==='orbita'?'ÓRBITA':variant.toUpperCase(),logo_size:3.5};
 const bgs=query.has('override')?{hero:'#EEE9FD',section1:'#FAF8FF',section2:'#DED1F1',footer:'#E8DEF2'}:{};
 const hero={title:config.elements.title.defaultText,message:config.elements.message.defaultText,sectionBg:bgs,styles:query.has('override')?{title:{fontSize:72,fontSizeMobile:32,color:'#54337D'},cta2:{enabled:false},eyebrow:{enabled:true}}:{}};
 const banners=[{id:'banner-0',sort:0,imageUrl:art(0,'#DAD2E7'),position:'50% 35%'},{id:'banner-1',sort:1,imageUrl:art(1,'#E4D9C5'),position:'center'}];
 const data={logo:{url:'',alt:settings.store_name},products,categories,banners,hero,contact:{email:'hola@example.test',whatsapp:'',address:'',facebook:'',instagram:''},allColors:{}};
 const filtered=location.pathname==='/catalogo'?products.filter(p=>(!query.get('search')||p.title.toLowerCase().includes(query.get('search').toLowerCase()))&&(!query.get('category')||p.categories.some(c=>c.slug===query.get('category')))):products;
 const props={effectiveSettings:settings,storeData:{settings,tenant:{name:settings.store_name}},products:filtered,categories,banners,hero,view:location.pathname==='/catalogo'?'catalog':'home',featuredProducts:products.map(p=>p.id),contactData:data.contact,onProductClick:setProduct,navigate,addToCart:p=>cart.addItem({...p,images:p.images.map(i=>typeof i==='string'?i:i.url)}),toggleCart:cart.toggleCart};
 (window as any).review={templates:TEMPLATES,edits,items:cart.items};
 return <>{editor?<div style={{width:device==='mobile'?390:device==='tablet'?820:1280,maxWidth:'100%',margin:'auto'}}><StorePreview data={data as any} deviceMode={device as any} templateId={variant} isEditorMode={query.get('editing')!=='0'} onEditElement={(kind,id)=>setEdits([...edits,{kind,id}])} onDeleteProduct={()=>{}} onDeleteCategory={()=>{}}/></div>:<TemplateRenderer {...props}/> }<ProductDetailModal open={!!product} product={product} effectiveSettings={settings} onOpenChange={open=>{if(!open)setProduct(null)}}/></>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><TooltipProvider><AuthProvider><TenantProvider><CartProvider><BrowserRouter><Review/></BrowserRouter></CartProvider></TenantProvider></AuthProvider></TooltipProvider></QueryClientProvider>);
`);
let browser;
const results=[], errors=[];
const check=(name,value,detail)=>{assert.ok(value, name+(detail?': '+detail:''));results.push({name,passed:true});};
try {
 browser=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']});
 const page=await browser.newPage();
 page.on('pageerror',error=>{errors.push(error.message);console.log('PAGE ERROR',error.message)});
 page.on('console',msg=>{if(msg.type()==='error') console.log('CONSOLE',msg.text())});
 await page.setRequestInterception(true);
 page.on('request',request=>{const url=request.url();if(url.startsWith(origin)||url.startsWith('data:')||url.startsWith('blob:'))request.continue();else if(url.includes('supabase.co'))request.respond({status:200,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'},contentType:'application/json',body:JSON.stringify(url.includes('/auth/')?{}:[])});else request.abort();});
 const load=async(design,extra='')=>{await page.goto(origin+'/__template-review.html?host=demo.toogo.store&design='+design+extra,{waitUntil:'networkidle0'});await page.waitForSelector('[data-template-id="'+design+'"]',{timeout:10000});};
 for(const [device,width,height] of [['desktop',1440,1000],['mobile',390,844]]){
  await page.setViewport({width,height,deviceScaleFactor:1});
  for(const design of ['aurora','terracota','orbita']){
   await load(design);
   const state=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,h1:document.querySelectorAll('h1').length,products:document.querySelectorAll('[data-product-id]').length,broken:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src),templates:window.review.templates.length}));
   check(design+'/'+device+': sin desbordamiento',state.width<=state.viewport+1,JSON.stringify(state));
   check(design+'/'+device+': título y productos',state.h1===1&&state.products===6);
   check(design+'/'+device+': imágenes válidas',state.broken.length===0,JSON.stringify(state.broken));
   check(design+'/'+device+': lote de 15',state.templates===15);
   await page.screenshot({path:path.join(output,design+'-'+device+'.png'),fullPage:true});
  }
 }

 await page.setViewport({width:1440,height:1000,deviceScaleFactor:1});
 for(const design of ['aurora','terracota','orbita']){
  await load(design);
  await page.evaluate(()=>localStorage.clear());
  await load(design);
  await page.click('[data-product-id="product-0"] .collection-product-photo');
  await page.waitForSelector('[role="dialog"]');await page.waitForFunction(()=>{const el=document.querySelector('[role="dialog"]');return el&&!el.getAnimations().some(a=>a.playState==='running');});
  check(design+': producto abre detalle',await page.$eval('[role="dialog"]',el=>el.textContent.includes('Sérum esencial')));
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
  await page.click('[data-product-id="product-1"] .collection-product-action');
  await page.waitForFunction(()=>window.review.items.length===1);
  const item=await page.evaluate(()=>window.review.items[0]);
  check(design+': compra rápida respeta oferta e imagen',item.price_mxn===150&&typeof item.images[0]==='string'&&item.quantity===1);
  await page.click('.collection-cart-button');
  await page.waitForSelector('[role="dialog"]');await page.waitForFunction(()=>{const el=document.querySelector('[role="dialog"]');return el&&!el.getAnimations().some(a=>a.playState==='running');});
  check(design+': carrito compartido abre con imagen',await page.$eval('[role="dialog"]',el=>el.textContent.includes('Bálsamo suave')&&el.textContent.includes('150')));
  await page.screenshot({path:path.join(output,design+'-cart.png'),fullPage:false});
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
  await page.click('.collection-button-primary');
  await page.waitForFunction(()=>location.pathname==='/catalogo');
  check(design+': CTA conserva tienda y diseño',new URL(page.url()).searchParams.get('host')==='demo.toogo.store'&&await page.$('[data-template-id="'+design+'"]'));
  await page.type('.collection-catalog-toolbar input','Bálsamo');
  await page.click('.collection-catalog-toolbar button[type="submit"]');
  await page.waitForFunction(()=>document.querySelectorAll('[data-product-id]').length===1);
  check(design+': búsqueda usa contrato del catálogo',new URL(page.url()).searchParams.get('search')==='Bálsamo');
  await page.click('.collection-category-chips button:first-child');
  await page.waitForFunction(()=>document.querySelectorAll('[data-product-id]').length===6&&document.querySelector('.collection-catalog-toolbar input').value==='');
  check(design+': Todo limpia búsqueda',await page.$eval('.collection-catalog-toolbar input',el=>el.value===''));
  await page.click('.collection-category-chips button:nth-child(2)');
  await page.waitForFunction(()=>document.querySelectorAll('[data-product-id]').length===3);
  check(design+': categoría usa slug conservando host',new URL(page.url()).searchParams.get('category')==='rostro'&&new URL(page.url()).searchParams.get('host')==='demo.toogo.store');
  await page.screenshot({path:path.join(output,design+'-catalog.png'),fullPage:true});
  for(const device of ['desktop','mobile']){
   await load(design,'&editor=1&device='+device+'&override=1');
   const state=await page.evaluate(()=>{
    const root=document.querySelector('[data-template-id]'), photo=root.querySelector('.collection-main-photo').getBoundingClientRect(), heading=root.querySelector('h1');
    return {width:root.scrollWidth,box:root.getBoundingClientRect().width,photoWidth:photo.width,photoHeight:photo.height,fontSize:getComputedStyle(heading).fontSize,buttons:root.querySelectorAll('.collection-button-secondary').length,hero:getComputedStyle(root.querySelector('.collection-hero')).backgroundColor,menu:getComputedStyle(root.querySelector('.collection-menu-button')).display};
   });
   check(design+'/'+device+': editor sin desbordamiento',state.width<=state.box+1,JSON.stringify(state));
   check(design+'/'+device+': editor conserva foto',state.photoWidth>100&&state.photoHeight>100,JSON.stringify(state));
   check(design+'/'+device+': editor aplica tamaño y visibilidad',state.fontSize===(device==='mobile'?'32px':'72px')&&state.buttons===0,JSON.stringify(state));
   check(design+'/'+device+': editor aplica fondo',state.hero==='rgb(238, 233, 253)');
   if(device==='mobile')check(design+': menú se adapta al contenedor',state.menu!=='none');
   await page.click('.collection-edit-hero_element-title h1');
   check(design+'/'+device+': título abre edición correcta',await page.evaluate(()=>window.review.edits.some(e=>e.kind==='hero_element'&&e.id==='title')));
   await page.screenshot({path:path.join(output,design+'-editor-'+device+'.png'),fullPage:true});
  }
  await load(design,'&editor=1&editing=0&device=desktop');
  await page.click('[data-product-id="product-0"] .collection-product-photo');
  await page.waitForSelector('[role="dialog"]');await page.waitForFunction(()=>{const el=document.querySelector('[role="dialog"]');return el&&!el.getAnimations().some(a=>a.playState==='running');});
  check(design+': vista previa del panel abre producto',await page.$eval('[role="dialog"]',el=>el.textContent.includes('Sérum esencial')));
  await page.keyboard.press('Escape');
  await load(design,'&long=1');
  await page.setViewport({width:390,height:844,deviceScaleFactor:1});
  check(design+': nombre largo no desborda móvil',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.setViewport({width:1440,height:1000,deviceScaleFactor:1});
 }

 check('No hubo errores de ejecución',errors.length===0,errors.join('; '));
 await writeFile(path.join(output,'browser-results.json'),JSON.stringify({results,errors},null,2)+'\n');
 console.log(JSON.stringify({checks:results.length,errors,output},null,2));
} finally { if(browser)await browser.close();await rm(html,{force:true});await rm(source,{force:true}); }
