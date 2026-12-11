const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage();
  await page.goto(process.env.RAW_EEG_URL||`file:///${require('node:path').resolve(__dirname,'../index.html').replaceAll('\\','/')}`);
  for(const fs of [250,500,1000]){
   const rows=['# unit=uv',`# sample_rate_hz=${fs}`,'t_s,ch1'];
   for(let i=0;i<fs*20;i++)rows.push(`${i/fs},${15000+20*Math.sin(2*Math.PI*10*i/fs)+100*Math.sin(2*Math.PI*60*i/fs)}`);
   await page.locator('#file').setInputFiles({name:'notch-regression.csv',mimeType:'text/csv',buffer:Buffer.from(rows.join('\n'))});
   await page.waitForFunction(n=>state.data?.count===n,fs*20);
   await page.locator('#hpOn').uncheck();await page.locator('#lpOn').uncheck();await page.locator('#bpfOn').uncheck();
   await page.locator('#notchOn').check();await page.locator('#lineMethod').selectOption('notch');await page.locator('#notchHz').selectOption('60');
   await page.evaluate(()=>{window.beforeNotch=state.traces[0].values.slice();window.beforeY=currentY();window.beforeGap=layoutTraces().gap;});
   for(const order of [2,10]){
    await page.locator('#notchOrder').selectOption(String(order));
    if(await page.locator('#filterToggle').getAttribute('aria-pressed')==='false')await page.locator('#filterToggle').click();
    const result=await page.evaluate(fs=>{
     const amp=(values,hz)=>{let s=0,c=0,n=0;for(let i=fs*10;i<values.length;i++){s+=values[i]*Math.sin(2*Math.PI*hz*i/fs);c+=values[i]*Math.cos(2*Math.PI*hz*i/fs);n++;}return 2*Math.hypot(s,c)/n;};
     return {fs:state.axis.filterRate,order:Number(document.getElementById('notchOrder').value),raw60:amp(beforeNotch,60),out60:amp(state.traces[0].values,60),out10:amp(state.traces[0].values,10),sameScale:JSON.stringify(currentY())===JSON.stringify(beforeY),sameGap:layoutTraces().gap===beforeGap};
    },fs);
    assert.equal(result.fs,fs);assert.ok(result.out60/result.raw60<.001,JSON.stringify(result));assert.ok(result.out10>19);
    if(!process.env.RAW_EEG_URL){assert.ok(result.sameScale);assert.ok(result.sameGap);}
    console.log(JSON.stringify(result));
   }
   await page.locator('#filterToggle').click();assert.ok(await page.evaluate(()=>state.traces[0].values.every((v,i)=>v===beforeNotch[i])));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
