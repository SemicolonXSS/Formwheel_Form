const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
(async()=>{
 const server = http.createServer((req,res)=>{
  const file = path.resolve(root, '.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  let content;try{content=fs.readFileSync(file);}catch{res.writeHead(404).end();return;}
  res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css':'text/plain');res.end(content);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try {
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 for (const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.__dbAccess=0;window.firebase={apps:[],initializeApp(){},database(){return {ref(){window.__dbAccess++;throw Error('dry run must not touch database')}}},auth(){return {onAuthStateChanged(){window.__dbAccess++;throw Error('dry run must not authenticate')}}}}});
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await page.goto(origin+'/index.html');
  await page.click('#dryRunBtn'); await page.getByText('설문 제목을 입력해주세요.').waitFor({state:'visible'});
  page.on('dialog',d=>d.accept());
  await page.click('#fr-apply-template');
  await page.click('#dryRunBtn');
  await page.locator('#respondCard button').filter({hasText:'제출'}).click();
  await page.getByText('하나 이상의 질문에 답해주세요.').waitFor({state:'visible'});
  await page.locator('#respondCard input[type=radio]').first().check();
  await page.locator('#respondCard input[type=text]').fill('연습');
  await page.locator('#respondCard input[type=checkbox]').nth(0).check();
  await page.locator('#respondCard input[type=checkbox]').nth(1).check();
  await page.locator('#respondCard button').filter({hasText:'제출'}).click();
  await page.getByText('테스트 제출 완료 · 1건').waitFor();
  await page.getByText('연습 · 1회').waitFor();
  await page.getByText('설명 · 1회',{exact:true}).waitFor();
  await page.getByText('실습 · 1회',{exact:true}).waitFor();
  await page.getByRole('button',{name:'다른 테스트 응답 제출'}).click();
  await page.locator('#respondCard input[type=checkbox]').nth(0).check();
  await page.locator('#respondCard button').filter({hasText:'제출'}).click();
  await page.getByText('테스트 제출 완료 · 2건').waitFor();
  await page.getByText('설명 · 2회',{exact:true}).waitFor();
  await page.getByRole('button',{name:'편집기로 돌아가기'}).click();
  assert.equal(await page.locator('#title').inputValue(),'수업 만족도');
  assert.equal(await page.evaluate(()=>localStorage.getItem('formwheel_last_published_id')),null);
  assert.equal(await page.evaluate(()=>window.__dbAccess),0);assert.deepEqual(errors,[]);
  await page.close();console.log('PASS dry-run workflow '+width+'px · zero Firebase calls');
 }
 }finally{await browser?.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
