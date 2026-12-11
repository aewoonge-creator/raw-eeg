const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:1100}});
  await page.goto(process.env.RAW_EEG_URL||`file:///${path.resolve(__dirname,'../index.html').replaceAll('\\','/')}`);
  const folder=process.env.EEG_RECORDING_DIR;
  await page.locator('#file').setInputFiles([path.join(folder,'Device_0_Volts.xls'),path.join(folder,'Device_0_Analysis.xls')]);
  await page.waitForFunction(()=>state.data?.count===15000&&state.axis.filterRate===500);
  assert.equal(await page.evaluate(()=>state.axis.duration),29.998);
  await page.locator('#hpOn').uncheck();await page.locator('#lpOn').uncheck();await page.locator('#notchOrder').selectOption('10');
  await page.evaluate(()=>{window.before=state.traces.map(t=>t.values.slice());window.gapBefore=layoutTraces().gap;window.yBefore=currentY();});
  await page.locator('#plot').screenshot({path:'test-results/recording-notch-off.png'});
  await page.locator('#filterToggle').click();
  const ratios=await page.evaluate(()=>{
   function band(v){const p=EEGRegionAnalysis.analyze(v,state.axis,{start:2,end:28},{method:'psd',window:4096,basis:'samples'}).psd;return p.values.reduce((s,x,i)=>s+(i*p.df>=59&&i*p.df<=61?x*p.df:0),0);}
   return state.traces.map((t,i)=>band(t.values)/band(before[i]));
  });
  assert.ok(ratios.every(r=>r<.00001),JSON.stringify(ratios));
  assert.ok(await page.evaluate(()=>gapBefore===layoutTraces().gap&&JSON.stringify(yBefore)===JSON.stringify(currentY())));
  await page.locator('#plot').screenshot({path:'test-results/recording-notch-on.png'});
  console.log('PASS: actual recording, 15000 samples / 500 Hz / 29.998 s; 59–61 Hz power ratios',ratios);
  await page.locator('#file').setInputFiles(path.join(folder,'Device_0_Volts.xls'));
  await page.waitForFunction(()=>state.axis.filterRate===250);
  assert.match(await page.locator('#rateEvidence').textContent(),/미확인/);
  await page.locator('#settingsFile').setInputFiles(path.join(folder,'Device_0_Analysis.xls'));
  await page.waitForFunction(()=>state.axis.filterRate===500);
  assert.equal(await page.locator('#rate').inputValue(),'500');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
