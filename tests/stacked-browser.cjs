const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true}),page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));

 async function setFilter(on){for(let i=0;i<2;i++){if(await page.evaluate(on=>state.view===(on?'filtered':'raw'),on))return;await page.locator('#filterToggle').click();}}
try{
 await page.goto(process.env.RAW_EEG_URL||pathToFileURL(path.resolve(__dirname,'../index.html')).href);
 if(process.env.RAW_EEG_XLS)await page.locator('#file').setInputFiles(process.env.RAW_EEG_XLS);else await page.locator('#demo').click();
 await page.waitForFunction(()=>state.data&&state.traces.length===8);assert.equal(await page.locator('#traceLayout').inputValue(),'stacked');
 await page.evaluate(()=>window.original=state.data.channels.map(c=>c.values.slice()));
 async function checkSpacing(n){const r=await page.evaluate(()=>{const l=layoutTraces();return {gap:l.gap,items:l.items,names:state.traces.map(t=>t.name),bounds:state.traces.map((t,i)=>[displayValue(i,t.min),displayValue(i,t.max)]),slope:state.traces.map((t,i)=>displayValue(i,1)-displayValue(i,0))};});assert.equal(r.items.length,n);for(let i=1;i<n;i++){assert.ok(Math.abs(r.items[i-1].offset-r.items[i].offset-r.gap)<1e-8);assert.ok(r.bounds[i-1][0]>r.bounds[i][1]);}for(const slope of r.slope)assert.ok(Math.abs(slope-1)<1e-8);return r;}
 await checkSpacing(8);
 for(const i of [1,3,4,5,7])await page.locator('#ch-'+i).uncheck();
 assert.deepEqual((await checkSpacing(3)).names,await page.evaluate(()=>[label(0),label(2),label(6)]));
 await page.locator('#ch-1').check();assert.deepEqual((await checkSpacing(4)).names,await page.evaluate(()=>[label(0),label(1),label(2),label(6)]));
 const point=await page.locator('#plot').evaluate(canvas=>{const r=canvas.getBoundingClientRect(),g=plotGeometry(r.width,r.height),yr=currentY(),v=displayValue(1,state.traces[1].values[100]);return {x:r.x+g.left+(state.axis.times[100]-state.start)/state.span*(r.width-g.left-g.right),y:r.y+g.top+(yr.max-v)/(yr.max-yr.min)*(r.height-g.top-g.bottom),name:state.traces[1].name,value:fmt(state.traces[1].values[100])};});
 await page.mouse.move(point.x,point.y);assert.ok((await page.locator('#cursor').textContent()).includes(point.name));assert.ok((await page.locator('#cursor').textContent()).includes(point.value));
 await page.locator('#zoomIn').click();await page.locator('#amplitudeIn').click();await page.locator('#plotBack').click();await page.locator('#resetPlot').click();await checkSpacing(4);
 await setFilter(true);await checkSpacing(4);await setFilter(false);
 for(let i=0;i<8;i++)await page.locator('#ch-'+i).check();await checkSpacing(8);
 assert.ok(await page.evaluate(()=>state.data.channels.every((c,j)=>c.values.every((v,i)=>v===original[j][i]))));
 require('node:fs').mkdirSync(path.resolve(__dirname,'../test-results'),{recursive:true});await page.screenshot({path:path.resolve(__dirname,'../test-results/stacked-eight.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.locator('#traceLayout').selectOption('overlay');assert.ok(await page.evaluate(()=>displayValue(0,12)===12));
 assert.deepEqual(errors,[]);console.log('PASS: 8/3/4 channels equally spaced and separated; channel order; shared amplitude scale; original-value cursor; filtering/navigation; immutable data; overlay; mobile');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
