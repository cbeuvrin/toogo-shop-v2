import assert from 'node:assert/strict';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { prepareReview,origin } from './review-fixture.mjs';
const root=process.cwd(),require=createRequire(path.join(root,'package.json')),puppeteer=require('puppeteer-core');
const output=path.join(root,'docs/template-batch-15/review');await mkdir(output,{recursive:true});
const fixture=await prepareReview(root),results=[],measurements=[],errors=[];
const check=(name,value,detail)=>{assert.ok(value,name+(detail?': '+JSON.stringify(detail):''));results.push({name,passed:true});};
const primary=[['desktop',1440,1000,false],['ipad',820,1180,true],['mobile',390,844,true]];
const sizes=process.env.REVIEW_FAST==='1'?primary:[['phone-small',320,568,true],['phone-375',375,812,true],...primary.slice(2),['phone-large',430,932,true],['phone-landscape',844,390,true],['ipad-mini',768,1024,true],...primary.slice(1,2),['ipad-pro',1024,1366,true],['ipad-landscape',1024,768,true],['ipad-air-landscape',1180,820,true],['ipad-pro-landscape',1366,1024,true],['laptop',1280,800,false],...primary.slice(0,1),['wide',1920,1080,false]];
let browser;
try{
 browser=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-sandbox','--disable-background-networking']});
 const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);
 page.on('request',r=>{const u=r.url();if(u.startsWith(origin)||u.startsWith('data:')||u.startsWith('blob:'))r.continue();else if(u.includes('supabase.co'))r.respond({status:200,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'},contentType:'application/json',body:JSON.stringify(u.includes('/auth/')?{}:[])});else r.abort();});
 const load=async(design,extra='')=>{await page.goto(fixture.url+'?host=demo.toogo.store&design='+design+extra,{waitUntil:'networkidle0'});await page.waitForSelector('[data-template-id="'+design+'"]');await page.evaluate(async()=>{await document.fonts.ready;for(const img of document.images)img.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));});};
 const waitDialog=async()=>{await page.waitForSelector('[role="dialog"]');await page.waitForFunction(()=>{const el=document.querySelector('[role="dialog"]');return el&&!el.getAnimations().some(a=>a.playState==='running');});};
 for(const[device,width,height,touch]of sizes){
  await page.setViewport({width,height,deviceScaleFactor:1,hasTouch:touch,isMobile:false});
  for(const design of ['bazar','glow']){
   await load(design);
   const state=await page.evaluate(()=>{
    const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
    const title=document.querySelector('h1'),catgrid=document.querySelector('.collection-glow-category-grid');
    return{overflow:document.documentElement.scrollWidth-innerWidth,h1:document.querySelectorAll('h1').length,title:title.textContent,hero:box('.collection-hero'),copy:box('.collection-hero-copy'),photo:box('.collection-main-photo'),titleBox:box('h1'),titleScroll:title.scrollWidth,titleWidth:title.clientWidth,cta:box('.collection-button-primary'),logo:box('.collection-logo'),tools:box('.collection-tools'),images:[...document.images].map(i=>({src:i.getAttribute('src'),width:i.naturalWidth,height:i.naturalHeight})),products:document.querySelectorAll('[data-product-id]').length,categories:document.querySelectorAll('[data-category-id]').length,catcols:catgrid?getComputedStyle(catgrid).gridTemplateColumns.split(' ').length:0,fraunces:[...document.fonts].some(f=>f.family.replaceAll(/['"]/g,'')==='Fraunces'&&f.status==='loaded'),templates:window.review.templates.length,icons:[...document.querySelectorAll('.collection-tools button')].filter(e=>getComputedStyle(e).display!=='none').map(e=>({label:e.ariaLabel,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))};
   });
   const name=design+'/'+device;measurements.push({design,device,width,height,...state});
   check(name+': sin desbordamiento',state.overflow<=1,state);
   check(name+': título completo y único',state.h1===1&&state.titleScroll<=state.titleWidth+1,state);
   if(process.env.ALLOW_PENDING_ASSETS!=='1')check(name+': fotos reales de muestra cargadas',state.images.every(i=>i.width>0&&!i.src.includes('placeholder')),state.images);
   check(name+': controles táctiles amplios',state.cta.height>=44&&state.icons.every(i=>i.width>=43.5&&i.height>=43.5),state.icons);
   check(name+': cabecera sin superposición',state.logo.right<=state.tools.x+1||design==='glow'&&width<=1000,state);
   check(name+': lote de15',state.templates===15);
   if(design==='bazar'){
    check(name+': foto primero en celular y división en tablet/ordenador',width<=760?state.photo.bottom<=state.copy.y+1:state.photo.x>=state.copy.right-1,state);
    check(name+': cuatro productos del ejemplo',state.products===4);
   }else{
    check(name+': tipografía local cargada',state.fraunces);
    check(name+': favoritas se adaptan a la pantalla',state.categories===3&&state.catcols===(width<=760?1:3),state);
   }
   if(['desktop','ipad','mobile','phone-small','ipad-mini'].includes(device)){
    await page.screenshot({path:path.join(output,design+'-'+device+'.png'),fullPage:true});
    if(['desktop','ipad','mobile'].includes(device))await page.screenshot({path:path.join(output,design+'-'+device+'-screen.png'),fullPage:false});
   }
   if(device==='desktop')await page.screenshot({path:path.join(root,'public/assets/templates/'+design+'.webp'),type:'webp',quality:82,clip:{x:0,y:0,width:1440,height:950}});
  }
  console.log('Revisado '+device+' '+width+'×'+height);
 }
 if(process.env.REVIEW_FAST!=='1'){
  await page.setViewport({width:1440,height:1000,deviceScaleFactor:1,hasTouch:false});
  for(const design of ['bazar','glow']){
   for(const[device,canvas,font]of[['desktop',1280,'72px'],['tablet',820,'44px'],['mobile',390,'32px']]){
    await load(design,'&editor=1&device='+device+'&canvas='+canvas+'&override=1');
    const state=await page.evaluate(()=>{const r=document.querySelector('[data-template-id]'),p=r.querySelector('.collection-main-photo').getBoundingClientRect(),h=r.querySelector('h1');return{width:r.getBoundingClientRect().width,scroll:r.scrollWidth,font:getComputedStyle(h).fontSize,titleWidth:h.clientWidth,titleScroll:h.scrollWidth,photo:p.width*p.height};});
    check(design+'/'+device+': editor no desborda y aplica tamaño',state.scroll<=state.width+1&&state.font===font,state);
    check(design+'/'+device+': editor mantiene imagen',state.photo>10000,state);
    await page.click('.collection-edit-hero_element-title h1');
    check(design+'/'+device+': título abre su editor',await page.evaluate(()=>window.review.edits.some(e=>e.kind==='hero_element'&&e.id==='title')));
    if(design==='glow'){
     check(design+'/'+device+': título de favoritas editable',await page.$eval('.collection-glow-favorites-heading',e=>e.textContent.includes('Tu selección')));
    }
    await page.mouse.move(1430,990);await page.screenshot({path:path.join(output,design+'-editor-'+device+'.png'),fullPage:true});
   }
   await load(design);await page.evaluate(()=>localStorage.clear());await load(design);
   await page.click('[data-product-id="product-1"] .collection-product-action');await page.waitForFunction(()=>window.review.items.length===1);
   check(design+': carrito respeta oferta',await page.evaluate(()=>window.review.items[0].price_mxn)===(design==='glow'?159:399));
   await page.click('.collection-cart-button');await waitDialog();
   check(design+': carrito abre con precio y producto',await page.$eval('[role="dialog"]',e=>e.textContent.includes('MXN')));
   await page.screenshot({path:path.join(output,design+'-cart.png'),fullPage:false});
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
   await page.click('[data-product-id="product-0"] .collection-product-photo');await waitDialog();
   check(design+': detalle temático abre',await page.$eval('[role="dialog"]',e=>!!e.querySelector('[aria-label="Cerrar"]')));
   await page.screenshot({path:path.join(output,design+'-detail.png'),fullPage:false});
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'));
   await page.click('.collection-button-primary');await page.waitForFunction(()=>location.pathname==='/catalogo');
   check(design+': CTA conserva host y plantilla',new URL(page.url()).searchParams.get('host')==='demo.toogo.store'&&!!await page.$('[data-template-id="'+design+'"]'));
   check(design+': catálogo conserva encabezado',await page.$eval('h1',e=>e.textContent==='Catálogo'));
   await page.type('.collection-catalog-toolbar input',design==='glow'?'Plumas Pastel':'Jeans');await page.click('.collection-catalog-toolbar button[type="submit"]');
   await page.waitForFunction(()=>document.querySelectorAll('[data-product-id]').length===1);
   check(design+': búsqueda funcional',await page.$$eval('[data-product-id]',e=>e.length===1));
   check(design+': catálogo muestra término buscado',await page.$eval('h1',e=>e.textContent.startsWith('Resultados para «')));
   await load(design);
   if(design==='glow'){
    await page.click('[data-category-id="cat-0"]');await page.waitForFunction(()=>location.pathname==='/catalogo');
    check('glow: favoritas filtran categoría',new URL(page.url()).searchParams.get('category')==='cuadernos'&&await page.$$eval('[data-product-id]',e=>e.length===2));
    check('glow: catálogo muestra categoría elegida',await page.$eval('h1',e=>e.textContent==='Cuadernos'));
   }
  }
  await load('glow');
  const alpha=await page.evaluate(async()=>{const blob=await window.review.crop('/assets/templates/demos/glow-hero.png',{x:0,y:0,width:200,height:200},'image/png');const bmp=await createImageBitmap(blob),c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;const ctx=c.getContext('2d');ctx.drawImage(bmp,0,0);return{type:blob.type,alpha:ctx.getImageData(0,0,1,1).data[3]};});
  check('Glow conserva transparencia al recortar PNG',alpha.type==='image/png'&&alpha.alpha===0,alpha);
 }
 check('Sin errores de ejecución',errors.length===0,errors);
 await writeFile(path.join(output,process.env.REVIEW_FAST==='1'?'snapshot-results.json':'results.json'),JSON.stringify({deviceMatrix:sizes,measurements,results,errors},null,2));
 console.log(JSON.stringify({views:measurements.length,checks:results.length,errors,output},null,2));
}finally{if(browser)await browser.close();await fixture.cleanup();}
