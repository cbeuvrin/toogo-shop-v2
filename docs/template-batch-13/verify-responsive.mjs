import assert from 'node:assert/strict';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = process.cwd();
const require = createRequire(path.join(root, 'package.json'));
const puppeteer = require('puppeteer-core');
const output = path.join(root, 'docs/template-batch-13/responsive');
const origin = 'http://127.0.0.1:8084';
const html = path.join(root, '__responsive-review.html');
const source = path.join(root, 'src/__responsive-review.tsx');
await mkdir(output, { recursive: true });
await writeFile(html, '<html lang="es"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0"><div id="root"></div><script type="module" src="/src/__responsive-review.tsx"></script></body></html>');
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
 const hero={title:config.elements.title.defaultText,message:config.elements.message.defaultText,sectionBg:bgs,styles:query.has('override')?{title:{fontSize:72,fontSizeTablet:44,fontSizeMobile:32,color:'#54337D'},cta2:{enabled:false},eyebrow:{enabled:true}}:{}};
 const banners=[{id:'banner-0',sort:0,imageUrl:art(0,'#DAD2E7'),imageUrlMobile:art(1,'#D7E7DD'),imageUrlTablet:art(2,'#D8E4F0'),position:'50% 35%',positionMobile:'25% 75%',positionTablet:'60% 30%'},{id:'banner-1',sort:1,imageUrl:art(1,'#E4D9C5'),position:'center'}];
 const data={logo:{url:'',alt:settings.store_name},products,categories,banners,hero,contact:{email:'hola@example.test',whatsapp:'',address:'',facebook:'',instagram:''},allColors:{}};
 const filtered=location.pathname==='/catalogo'?products.filter(p=>(!query.get('search')||p.title.toLowerCase().includes(query.get('search').toLowerCase()))&&(!query.get('category')||p.categories.some(c=>c.slug===query.get('category')))):products;
 const props={effectiveSettings:settings,storeData:{settings,tenant:{name:settings.store_name}},products:filtered,categories,banners,hero,view:location.pathname==='/catalogo'?'catalog':'home',featuredProducts:products.map(p=>p.id),contactData:data.contact,onProductClick:setProduct,navigate,addToCart:p=>cart.addItem({...p,images:p.images.map(i=>typeof i==='string'?i:i.url)}),toggleCart:cart.toggleCart};
 (window as any).review={templates:TEMPLATES,edits,items:cart.items};
 return <>{editor?<div style={{width:device==='mobile'?Number(query.get('canvas')||390):device==='tablet'?Number(query.get('canvas')||820):Number(query.get('canvas')||1280),maxWidth:'100%',margin:'auto'}}><StorePreview data={data as any} deviceMode={device as any} templateId={variant} isEditorMode={query.get('editing')!=='0'} onEditElement={(kind,id)=>setEdits([...edits,{kind,id}])} onDeleteProduct={()=>{}} onDeleteCategory={()=>{}}/></div>:<TemplateRenderer {...props}/> }<ProductDetailModal open={!!product} product={product} effectiveSettings={settings} onOpenChange={open=>{if(!open)setProduct(null)}}/></>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><TooltipProvider><AuthProvider><TenantProvider><CartProvider><BrowserRouter><Review/></BrowserRouter></CartProvider></TenantProvider></AuthProvider></TooltipProvider></QueryClientProvider>);
`);

let browser;
const results=[],measurements=[],errors=[];
const check=(name,ok,details)=>{assert.ok(ok,name+(details?': '+JSON.stringify(details):''));results.push({name,passed:true});};
try {
 browser=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-sandbox','--disable-background-networking']});
 const page=await browser.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);
 page.on('request',r=>{const u=r.url();if(u.startsWith(origin)||u.startsWith('data:')||u.startsWith('blob:'))r.continue();else if(u.includes('supabase.co'))r.respond({status:200,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'},contentType:'application/json',body:JSON.stringify(u.includes('/auth/')?{}:[])});else r.abort();});
 const load=async(design,extra='')=>{await page.goto(origin+'/__responsive-review.html?host=demo.toogo.store&design='+design+extra,{waitUntil:'networkidle0'});await page.waitForSelector('[data-template-id="'+design+'"]');await page.evaluate(async()=>{await document.fonts.ready;for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));});};
 const sizes=[['phone-small',320,568,true],['phone-375',375,812,true],['phone',390,844,true],['phone-large',430,932,true],['phone-landscape',844,390,true],['ipad-mini',768,1024,true],['ipad-air',820,1180,true],['ipad-pro',1024,1366,true],['ipad-landscape',1024,768,true],['ipad-air-landscape',1180,820,true],['ipad-pro-landscape',1366,1024,true],['laptop',1280,800,false],['desktop',1440,900,false],['wide',1920,1080,false]];
 for(const [device,width,height,touch]of sizes){
  await page.setViewport({width,height,deviceScaleFactor:1,isMobile:false,hasTouch:touch});
  for(const design of ['aurora','terracota','orbita']){
   await load(design);
   const state=await page.evaluate(()=>{
    const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
    const l=document.querySelector('.collection-logo-text');
    return {overflow:document.documentElement.scrollWidth-innerWidth,photo:box('.collection-main-photo'),copy:box('.collection-hero-copy'),logo:box('.collection-logo'),tools:box('.collection-tools'),logoText:{scroll:l.scrollWidth,width:l.clientWidth},icons:[...document.querySelectorAll('.collection-tools button')].filter(e=>getComputedStyle(e).display!=='none').map(e=>({label:e.ariaLabel,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})),quick:box('.collection-product-action'),grid:getComputedStyle(document.querySelector('.collection-product-grid')).gridTemplateColumns.split(' ').length,titleFont:parseFloat(getComputedStyle(document.querySelector('.collection-product-title')).fontSize),priceFont:parseFloat(getComputedStyle(document.querySelector('.collection-price')).fontSize),crop:getComputedStyle(document.querySelector('.collection-main-photo img')).objectPosition};
   });
   const label=design+'/'+device;
   measurements.push({design,device,width,height,touch,...state});
   check(label+': sin desplazamiento horizontal',state.overflow<=1,state);
   check(label+': logo y controles separados',state.logo.right<=state.tools.x+1,state);
   check(label+': nombre de muestra completo',state.logoText.scroll<=state.logoText.width+1,state.logoText);
   check(label+': imagen conserva proporción',Math.abs(state.photo.width/state.photo.height-(design==='aurora'?16/9:design==='terracota'?4/5:1))<.025,state.photo);
   check(label+': columnas según espacio',state.grid===(width<=760?2:width<=1000||design==='terracota'?3:4),state.grid);
   check(label+': controles de al menos44px',state.icons.every(i=>i.width>=43.5&&i.height>=43.5)&&state.quick.height>=43.5,{icons:state.icons,quick:state.quick});
   if(width<=1000)check(label+': producto y precio legibles',state.titleFont>=14&&state.priceFont>=14,state);
   const crop=width<768?'25% 75%':width<1024?'60% 30%':'50% 35%';
   check(label+': recorte de imagen por dispositivo',state.crop===crop,{actual:state.crop,expected:crop});
   if(['phone-small','phone','ipad-mini','ipad-air','ipad-air-landscape','laptop','desktop'].includes(device))await page.screenshot({path:path.join(output,design+'-'+device+'.png'),fullPage:true});
   if(touch&&width<=1000){
    await page.tap('.collection-menu-button');
    check(label+': menú táctil abre',!!await page.$('.collection-mobile-nav'));
    await page.tap('.collection-menu-button');
    await page.tap('[aria-label="Abrir buscador"]');
    const search=await page.$eval('.collection-search input',e=>({size:parseFloat(getComputedStyle(e).fontSize),height:e.getBoundingClientRect().height}));
    check(label+': buscador legible y táctil',search.size>=16&&search.height>=44,search);
    await page.tap('[aria-label="Abrir buscador"]');
   }
  }
  console.log('Revisado '+device+' '+width+'x'+height);
 }
 // Editor inline with tablet widths; the viewport stays desktop.
 await page.setViewport({width:1440,height:1000,deviceScaleFactor:1,hasTouch:false});
 for(const design of ['aurora','terracota','orbita'])for(const canvas of [768,820,1024]){
  await load(design,'&editor=1&device=tablet&canvas='+canvas+'&override=1');
  const state=await page.evaluate(()=>{const root=document.querySelector('[data-template-id]'),img=root.querySelector('.collection-main-photo'),r=img.getBoundingClientRect();return{width:root.getBoundingClientRect().width,scroll:root.scrollWidth,photoRatio:r.width/r.height,font:getComputedStyle(root.querySelector('h1')).fontSize,crop:getComputedStyle(img.querySelector('img')).objectPosition};});
  check(design+'/editor-'+canvas+': no desborda',state.scroll<=state.width+1,state);
  check(design+'/editor-'+canvas+': fuente y recorte de tablet',state.font==='44px'&&state.crop==='60% 30%',state);
  check(design+'/editor-'+canvas+': fotografía conserva forma',Math.abs(state.photoRatio-(design==='aurora'?16/9:design==='terracota'?4/5:1))<.025,state);
  if(canvas===820)await page.screenshot({path:path.join(output,design+'-editor-ipad.png'),fullPage:true});
 }
 // Drawer and detail are tested on short landscape screens too.
 for(const [device,width,height,touch]of sizes.filter(s=>['phone-small','phone','phone-landscape','ipad-air','ipad-air-landscape','laptop'].includes(s[0]))){
  await page.setViewport({width,height,deviceScaleFactor:1,hasTouch:touch});
  for(const design of ['aurora','terracota','orbita']){
   await load(design);await page.evaluate(()=>localStorage.clear());await load(design);
   for(const button of await page.$$('.collection-product-action'))await button.click();
   await page.click('.collection-cart-button');await page.waitForSelector('[role="dialog"]');await page.waitForFunction(()=>{const el=document.querySelector('[role="dialog"]');return el&&!el.getAnimations().some(a=>a.playState==='running');});
   const cart=await page.$eval('[role="dialog"]',el=>{const r=el.getBoundingClientRect(),checkout=[...el.querySelectorAll('button')].find(b=>b.textContent.includes('Proceder')),b=checkout.getBoundingClientRect(),v=el.querySelector('[data-radix-scroll-area-viewport]');return{width:r.width,scroll:el.scrollWidth,top:r.top,bottom:r.bottom,checkoutBottom:b.bottom,checkoutTop:b.top,viewport:innerHeight,listHeight:v.clientHeight,listScroll:v.scrollHeight,listOverflow:getComputedStyle(v).overflowY,items:el.querySelectorAll('img').length};});
   const label=design+'/'+device;
   check(label+': seis productos en carrito',cart.items===6,cart);
   check(label+': pago visible dentro de pantalla',cart.checkoutBottom<=height+1&&cart.checkoutTop>=0,cart);
   check(label+': carrito no desborda horizontal',cart.scroll<=cart.width+1,cart);
   check(label+': lista permite desplazarse cuando hace falta',cart.listHeight>20&&(cart.listScroll<=cart.listHeight+1||['auto','scroll'].includes(cart.listOverflow)),cart);
   await page.$eval('[data-radix-scroll-area-viewport]',e=>{e.scrollTop=e.scrollHeight;});
   if(design==='orbita')await page.screenshot({path:path.join(output,'cart-six-'+device+'.png'),fullPage:false});
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
   await page.click('[data-product-id="product-0"] .collection-product-photo');await page.waitForSelector('[role="dialog"]');await page.waitForFunction(()=>{const el=document.querySelector('[role="dialog"]');return el&&!el.getAnimations().some(a=>a.playState==='running');});
   const modal=await page.$eval('[role="dialog"]',el=>{const r=el.getBoundingClientRect(),close=el.querySelector('button[aria-label="Cerrar"]'),c=close.getBoundingClientRect();return{width:r.width,scroll:el.scrollWidth,height:r.height,top:r.top,bottom:r.bottom,radius:parseFloat(getComputedStyle(el).borderTopLeftRadius),closeWidth:c.width,closeHeight:c.height};});
   check(label+': detalle contenido en pantalla',modal.scroll<=modal.width+1&&modal.top>=-1&&modal.bottom<=height+1,modal);
   check(label+': detalle con esquinas moderadas',modal.radius<=32,modal);
   check(label+': cerrar detalle es táctil',modal.closeWidth>=44&&modal.closeHeight>=44,modal);
   if(['phone-small','ipad-air'].includes(device))await page.screenshot({path:path.join(output,design+'-detail-'+device+'.png'),fullPage:false});
   await page.keyboard.press('Escape');
  }
 }
 check('Sin errores de ejecución',errors.length===0,errors);
 await writeFile(path.join(output,'results.json'),JSON.stringify({deviceMatrix:sizes,measurements,results,errors},null,2));
 console.log(JSON.stringify({views:measurements.length,checks:results.length,errors,output},null,2));
}finally{if(browser)await browser.close();await rm(html,{force:true});await rm(source,{force:true});}
