const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1400,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.RAW_EEG_URL||pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page.locator('#rate').fill('500');await page.locator('#applyRate').click();
  assert.match(await page.locator('#rateStatus').textContent(),/500/);
  for(const fs of [250,500,1000]){
   const rows=['Volts Data','CH1\tCH2\t'];
   for(let i=0;i<fs*20;i++)rows.push(`${.015+(20*Math.sin(2*Math.PI*10*i/fs)+100*Math.sin(2*Math.PI*60*i/fs))*1e-6}\t0.01`);
   await page.locator('#file').setInputFiles({name:`rate-${fs}.xls`,mimeType:'text/plain',buffer:Buffer.from(rows.join('\n'))});
   await page.waitForFunction(n=>state.data?.count===n,fs*20);
   await page.evaluate(()=>window.beforeRate=state.data.channels[0].values.slice());
   await page.locator('#rate').fill(String(fs));await page.locator('#applyRate').click();
   assert.equal(await page.evaluate(()=>state.axis.filterRate),fs);
   assert.equal(await page.evaluate(()=>state.axis.duration),(fs*20-1)/fs);
   await page.locator('#hpOn').uncheck();await page.locator('#lpOn').uncheck();await page.locator('#notchHz').selectOption('60');
   await page.locator('#filterToggle').click();
   const result=await page.evaluate(fs=>{
    const amp=hz=>{let re=0,im=0,n=0;for(let i=fs*10;i<state.traces[0].values.length;i++){re+=state.traces[0].values[i]*Math.cos(2*Math.PI*hz*i/fs);im+=state.traces[0].values[i]*Math.sin(2*Math.PI*hz*i/fs);n++;}return 2*Math.hypot(re,im)/n;};
    return {fs:state.axis.filterRate,out60:amp(60),out10:amp(10),unchanged:state.data.channels[0].values.every((v,i)=>v===beforeRate[i])};
   },fs);
   assert.ok(result.out60<.1,JSON.stringify(result));assert.ok(result.out10>19);assert.ok(result.unchanged);console.log(result);
   await page.locator('#rate').fill('0');await page.locator('#applyRate').click();assert.equal(await page.evaluate(()=>state.axis.filterRate),fs);
   await page.locator('#rate').fill(String(fs));await page.locator('#rate').press('Enter');
   const changed=fs===500?250:500;await page.locator('#rate').fill(String(changed));assert.match(await page.locator('#rateStatus').textContent(),/미적용/);assert.equal(await page.evaluate(()=>state.axis.filterRate),fs);
   await page.locator('#applyRate').click();assert.equal(await page.evaluate(()=>state.axis.filterRate),changed);
  }
  const csv='# unit=uv\n# sample_rate_hz=500\nt_s,ch1\n'+Array.from({length:2000},(_,i)=>`${i/500},${Math.sin(i)}`).join('\n');
  await page.locator('#file').setInputFiles({name:'timestamp.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await page.waitForFunction(()=>state.data?.count===2000);
  await page.locator('#rateUsesSamples').uncheck();await page.locator('#rate').fill('1000');await page.locator('#applyRate').click();assert.equal(await page.evaluate(()=>state.axis.duration),3.998);assert.equal(await page.evaluate(()=>state.axis.filterRate),1000);
  await page.locator('#rateUsesSamples').check();await page.locator('#applyRate').click();assert.equal(await page.evaluate(()=>state.axis.duration),1.999);
  for(const width of [390,320]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await page.setViewportSize({width:1400,height:1000});
  require('node:fs').mkdirSync(path.resolve(__dirname,'../test-results'),{recursive:true});await page.screenshot({path:path.resolve(__dirname,'../test-results/manual-rate.png'),fullPage:true});
  assert.deepEqual(errors,[]);console.log('PASS: visible manual rate before/after load; 250/500/1000 Hz notch; cache invalidation; invalid input; timestamp choice; original data; mobile');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
