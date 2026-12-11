const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));

 async function setFilter(on){for(let i=0;i<2;i++){if(await page.evaluate(on=>state.view===(on?'filtered':'raw'),on))return;await page.locator('#filterToggle').click();}}
 try{
  await page.goto(process.env.RAW_EEG_URL || pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  const fixture='Record #: 0\nVolts Data\nCH1\tCH2\t\n'+Array.from({length:1000},(_,i)=>`${Math.sin(i)*1e-6}\t${Math.cos(i)*2e-6}`).join('\n');
  await page.locator('#file').setInputFiles(process.env.RAW_EEG_XLS || {name:'Device_0_Volts.xls',mimeType:'application/vnd.ms-excel',buffer:Buffer.from(fixture)});
  await page.waitForFunction(()=>state.data?.format==='volts-text' && state.traces.length>0);
  assert.equal(await page.locator('#outputUnit').inputValue(),'uv');
  assert.match(await page.locator('#notice').textContent(),/실제 Hz/);
  await page.evaluate(()=>{window.sourceValues=state.data.channels.map(c=>c.values.slice());});
  if(process.env.RAW_EEG_XLS){assert.equal(await page.evaluate(()=>state.data.count),1000);assert.equal(await page.evaluate(()=>state.traces.length),8);assert.ok(Math.abs(await page.evaluate(()=>state.traces[0].values[0])+24.050474)<1e-8);}
  const initial=await page.evaluate(()=>state.span);
  await page.locator('#zoomIn').click();assert.equal(await page.evaluate(()=>state.span),initial/2);
  const rect=await page.locator('#plot').boundingBox(),x=rect.x+rect.width*.65,y=rect.y+rect.height*.3;
  await page.mouse.move(x,y);await page.mouse.wheel(0,-200);await page.waitForTimeout(100);
  assert.ok(await page.evaluate(()=>state.span)<initial/2);
  await page.locator('#plotTool').selectOption('pan');
  const beforePan=await page.evaluate(()=>state.start);
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-70,y+20,{steps:5});await page.mouse.up();
  assert.ok(await page.evaluate(()=>state.start)>beforePan);assert.ok(await page.evaluate(()=>Number.isFinite(state.scopeY.min)));
  const ySpan=await page.evaluate(()=>currentY().max-currentY().min);
  await page.keyboard.down('Shift');await page.mouse.wheel(0,-100);await page.keyboard.up('Shift');await page.waitForTimeout(100);
  assert.ok(await page.evaluate(()=>currentY().max-currentY().min)<ySpan);
  await page.locator('#resetPlot').click();assert.ok(await page.evaluate(()=>state.start===0 && state.span===state.axis.duration && state.scopeY===null));
  await setFilter(true);
  for(const order of ['1','2','3','4','5','6','7','8','9','10']){
   for(const id of ['hpOrder','lpOrder'])await page.locator('#'+id).selectOption(order);
   if(Number(order)%2===0)await page.locator('#notchOrder').selectOption(order);
   assert.ok(await page.evaluate(()=>state.traces.every(t=>!t.error&&t.values.every(Number.isFinite))));
   assert.match(await page.locator('#filterStatus').textContent(),new RegExp(order+'차'));
  }
  await page.locator('#lineMethod').selectOption('multitaper');assert.ok(await page.locator('#notchOrder').isDisabled());
  await page.locator('#compareView').click();assert.equal(await page.locator('#notchOrder').isDisabled(),false);
  await setFilter(false);assert.ok(await page.evaluate(()=>state.data.channels.every((c,j)=>c.values.every((v,i)=>v===sourceValues[j][i]))));
  await page.locator('#bipolarTab').click();assert.ok(await page.evaluate(()=>state.traces.every(t=>!t.error)));
  for(const width of [390,320]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await page.setViewportSize({width:1440,height:1000});await setFilter(true);
  require('node:fs').mkdirSync(path.resolve(__dirname,'../test-results'),{recursive:true});
  await page.screenshot({path:path.resolve(__dirname,'../test-results/xls-orders.png'),fullPage:true});
  assert.deepEqual(errors,[]);console.log('PASS: XLS import, uV, missing-Hz guidance, all orders, Multitaper/compare controls, raw preservation, bipolar, mobile layout');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
