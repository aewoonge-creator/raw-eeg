const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(process.env.RAW_EEG_URL||pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  if(process.env.RAW_EEG_XLS)await page.locator('#file').setInputFiles(process.env.RAW_EEG_XLS);else await page.locator('#demo').click();
  await page.waitForFunction(()=>state.data&&state.traces.length===8);
  await page.locator('#traceLayout').selectOption('overlay');
  await page.evaluate(()=>window.original=state.data.channels.map(c=>c.values.slice()));
  await page.locator('#resetPlot').click();
  const geometry=await page.locator('#plot').evaluate(c=>{const r=c.getBoundingClientRect(),g=plotGeometry(r.width,r.height);return {left:r.left+g.left,top:r.top+g.top,w:r.width-g.left-g.right,h:r.height-g.top-g.bottom};});
  const snapshot=()=>page.evaluate(()=>({start:state.start,span:state.span,y:{...currentY()}}));
  async function drag(tool,x1,y1,x2,y2){await page.locator('#plotTool').selectOption(tool);await page.mouse.move(geometry.left+x1*geometry.w,geometry.top+y1*geometry.h);await page.mouse.down();await page.mouse.move(geometry.left+x2*geometry.w,geometry.top+y2*geometry.h,{steps:8});await page.mouse.up();}
  const full=await snapshot();
  await drag('x',.2,.2,.8,.7);const x=await snapshot();assert.ok(Math.abs(x.span/full.span-.6)<.01);assert.deepEqual(x.y,full.y);
  await page.locator('#plotBack').click();assert.deepEqual(await snapshot(),full);
  await drag('y',.2,.2,.8,.7);const y=await snapshot();assert.equal(y.span,full.span);assert.ok(Math.abs((y.y.max-y.y.min)/(full.y.max-full.y.min)-.5)<.01);
  await page.locator('#plotBack').click();
  await drag('rect',.2,.2,.8,.7);const rect=await snapshot();assert.ok(rect.span<full.span);assert.ok(rect.y.max-rect.y.min<full.y.max-full.y.min);
  await page.locator('#plotBack').click();assert.deepEqual(await snapshot(),full);
  await drag('cursor',.2,.2,.8,.7);assert.deepEqual(await snapshot(),full);
  await drag('x',.2,.2,.8,.7);const beforePan=await snapshot();
  await drag('pan',.6,.4,.5,.6);const pan=await snapshot();assert.ok(pan.start>beforePan.start);assert.ok(pan.y.min>beforePan.y.min);assert.equal(pan.span,beforePan.span);
  await page.locator('#plotBack').click();assert.deepEqual(await snapshot(),beforePan);
  // Focus CH1, then repeatedly zoom in/out and pan. Count real trace-color pixels, not labels.
  for(let i=1;i<8;i++)await page.locator('#ch-'+i).uncheck();
  await page.locator('#resetPlot').click();
  async function pixels(){return page.locator('#plot').evaluate(canvas=>{const r=canvas.getBoundingClientRect(),g=plotGeometry(r.width,r.height),d=canvas.width/r.width,c=canvas.getContext('2d'),p=c.getImageData(Math.ceil(g.left*d),Math.ceil(g.top*d),Math.floor((r.width-g.left-g.right)*d),Math.floor((r.height-g.top-g.bottom)*d)).data;let count=0;for(let i=0;i<p.length;i+=4)if(p[i]<90&&p[i+1]<130&&p[i+2]<100&&p[i+3]>0)count++;return count;});}
  assert.ok(await pixels()>50);
  for(let i=0;i<12;i++){
    await page.locator('#zoomIn').click();await page.locator('#fitY').click();assert.ok(await pixels()>20,'trace survives zoom '+i);
  }
  for(let i=0;i<12;i++)await page.locator('#zoomOut').click();
  await page.locator('#fitY').click();assert.ok(await pixels()>50);
  await page.locator('#resetPlot').click();
  // Cancelled selection must never apply an unseen zoom.
  const cancelled=await snapshot();await page.locator('#plotTool').selectOption('rect');await page.mouse.move(geometry.left+50,geometry.top+50);await page.mouse.down();await page.mouse.move(geometry.left+150,geometry.top+150);await page.keyboard.press('Escape');await page.mouse.up();assert.deepEqual(await snapshot(),cancelled);
  assert.ok(await page.evaluate(()=>state.data.channels.every((c,j)=>c.values.every((v,i)=>v===original[j][i]))));
  await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1440,height:1100});
  require('node:fs').mkdirSync(path.resolve(__dirname,'../test-results'),{recursive:true});await page.screenshot({path:path.resolve(__dirname,'../test-results/scope-navigation.png'),fullPage:true});
  assert.deepEqual(errors,[]);console.log('PASS scope: X/Y/rectangle zoom, pan, cursor, history, cancellation, repeated zoom pixels, immutable samples, mobile');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
