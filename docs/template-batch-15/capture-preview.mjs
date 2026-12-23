import path from 'node:path';
import { createRequire } from 'node:module';
const root=process.cwd(),require=createRequire(path.join(root,'package.json')),puppeteer=require('puppeteer-core');
const browser=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-sandbox','--disable-background-networking']});
try{
 const page=await browser.newPage();await page.setViewport({width:1752,height:897,deviceScaleFactor:1});
 for(const[design,file]of[['bazar','Bazar-en-tres-pantallas.png'],['glow','Glow-en-tres-pantallas.png']]){
  await page.goto('http://127.0.0.1:8084/docs/template-batch-15/preview.html?capture='+design,{waitUntil:'networkidle0'});
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));});
  await page.screenshot({path:path.join(root,'docs/template-batch-15',file),fullPage:false});
 }
 console.log('Vistas de tres pantallas guardadas.');
}finally{await browser.close();}
