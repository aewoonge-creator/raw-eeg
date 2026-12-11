const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const page=await browser.newPage({viewport:{width:1600,height:1100}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));

 async function setFilter(on){for(let i=0;i<2;i++){if(await page.evaluate(on=>state.view===(on?'filtered':'raw'),on))return;await page.locator('#filterToggle').click();}}
 try{
    await page.goto(process.env.RAW_EEG_URL||pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    const csv='# unit=uv\nCH7,CH8\n'+Array.from({length:7500},(_,i)=>{const x=10*Math.sin(2*Math.PI*10*i/250);return `${x},${-x}`;}).join('\n');
    await page.locator('#file').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
    await page.waitForFunction(()=>state.data?.count===7500);
    await page.locator('#alphaCalculate').click();
    await page.waitForFunction(()=>!document.getElementById('alphaCalculate').disabled);
    assert.match(await page.locator('#alphaMessage').innerText(),/실제 샘플링/);
    // Settings may be in a collapsed details element.
    await page.locator('#rate').evaluate(el=>el.closest('details').open=true);
    await page.locator('#applyTime').click();await page.locator('#alphaCalculate').click();
    await page.waitForFunction(()=>alphaRows.length===1);
    assert.ok(Math.abs(await page.evaluate(()=>alphaRows[0].alpha)-50)<1e-5);
    await page.locator('#zoomIn').click();await setFilter(true);
    await page.locator('#alphaCalculate').click();await page.waitForFunction(()=>alphaRows.length===2);
    assert.equal(await page.evaluate(()=>alphaRows[0].alpha),await page.evaluate(()=>alphaRows[1].alpha));
    await page.locator('#alphaO2').selectOption('0');await page.locator('#alphaCalculate').click();
    await page.waitForFunction(()=>!document.getElementById('alphaCalculate').disabled);
    assert.match(await page.locator('#alphaMessage').innerText(),/서로 다른/);
    const download=page.waitForEvent('download');await page.locator('#alphaCsv').click();
    const exported=await download;const stream=await exported.createReadStream();let text='';for await(const chunk of stream)text+=chunk;
    assert.match(text,/relative_alpha_1_40_pct/);assert.match(text,/synthetic.csv/);
    await page.locator('#alphaClear').click();assert.equal(await page.evaluate(()=>alphaRows.length),0);
    if(process.env.ALPHA_FIXTURES){
      const fixtures=JSON.parse(fs.readFileSync(process.env.ALPHA_FIXTURES,'utf8'));
      for(let i=0;i<fixtures.length;i++){
        const f=fixtures[i];await page.locator('#file').setInputFiles(f.source);
        await page.waitForFunction(name=>document.getElementById('filename').textContent===name,path.basename(f.source));
        await page.locator('#rate').evaluate(el=>el.closest('details').open=true);
        await page.locator('#rate').fill(String(f.fs));await page.locator('#applyTime').click();
        await page.locator('#alphaCalculate').click();await page.waitForFunction(n=>alphaRows.length===n,i+1);
        const r=await page.evaluate(i=>alphaRows[i],i);
        assert.ok(Math.abs(r.alpha-f.full.occipital_alpha)<1e-6,JSON.stringify(r));
        assert.ok(Math.abs(r.relative-f.full.occipital_relative_pct)<1e-6);
        assert.equal(r.peakHz,f.full.occipital_peak);assert.equal(r.duration,f.duration);
        console.log(f.id,r.alpha,r.relative,r.peakHz,r.duration);
      }
      if(process.env.ALPHA_SCREENSHOT)await page.locator('.alpha-section').screenshot({path:process.env.ALPHA_SCREENSHOT});
    }
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    assert.deepEqual(errors,[]);console.log('Alpha browser checks passed (desktop, mobile, export, full-record invariance).');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
