const test=require('node:test'),assert=require('node:assert/strict');
const {analyze}=require('../alpha-analysis.js');
const wave=(fs,seconds,fn)=>Float64Array.from({length:fs*seconds},(_,i)=>fn(i/fs));
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
for(const fs of [250,500])test(`physical power, ratio, peak and exact 4-second bins at ${fs} Hz`,async()=>{
  const x=wave(fs,30,t=>10000+10*Math.sin(2*Math.PI*10*t)+5*Math.sin(2*Math.PI*20*t));
  const y=Float64Array.from(x,v=>-v),copy=x.slice();
  const r=await analyze([x,y],fs);
  close(r.alpha,50);close(r.relative,80);close(r.peakHz,10);close(r.df,.25);
  assert.equal(r.duration,30);assert.equal(r.windows,14);assert.equal(r.excludedSamples,0);assert.deepEqual(x,copy);
});
test('all 60 seconds contribute; no hidden first-30-second truncation',async()=>{
  const x=wave(250,60,t=>(t<30?2:20)*Math.sin(2*Math.PI*10*t));
  const whole=await analyze([x,x],250),first=await analyze([x.slice(0,7500),x.slice(0,7500)],250);
  assert.equal(whole.duration,60);assert.equal(whole.windows,29);assert.ok(whole.alpha>first.alpha*40);
});
test('missing data and timestamp gaps are never bridged; tails are disclosed',async()=>{
  const x=wave(250,12,t=>10*Math.sin(2*Math.PI*10*t)),y=x.slice();y[1500]=NaN;
  const r=await analyze([x,y],250);assert.ok(r.excludedSamples>0);close(r.alpha,50);
  const times=wave(250,12,t=>t+(t>=6?2:0)),g=await analyze([x,x],250,{times});
  assert.equal(g.gaps,1);assert.equal(g.windows,4);close(g.alpha,50);
});
test('silence gives no relative value or fabricated alpha peak',async()=>{
  const x=new Float64Array(1000).fill(5),r=await analyze([x,x],250);
  assert.equal(r.alpha,0);assert.equal(r.relative,null);assert.equal(r.peakHz,null);
});
test('reject invalid sampling, too-short records, jitter and cancellation',async()=>{
  const x=wave(250,4,t=>Math.sin(t));
  await assert.rejects(analyze([x,x],50),/80 Hz/);
  await assert.rejects(analyze([x.slice(0,900),x.slice(0,900)],250),/4초/);
  await assert.rejects(analyze([x,x],250,{times:Float64Array.from(x,(_,i)=>i/500)}),/일치/);
  await assert.rejects(analyze([x,x],250,{cancelled:()=>true}),/취소/);
});
