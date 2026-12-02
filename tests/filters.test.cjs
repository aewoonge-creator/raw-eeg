const test=require('node:test');
const assert=require('node:assert/strict');
const Filters=require('../filters.js');
const fs=250;
const defaults={hpOn:false,hp:.5,lpOn:false,lp:45,notchOn:false,notch:60,q:30};
function axis(n){return {times:Float64Array.from({length:n},(_,i)=>i/fs),median:1/fs,filterRate:fs};}
function tone(hz,n=10000){return Float64Array.from({length:n},(_,i)=>Math.sin(2*Math.PI*hz*i/fs));}
function amplitude(values,hz){let sin=0,cos=0;const from=Math.floor(values.length/2);for(let i=from;i<values.length;i++){sin+=values[i]*Math.sin(2*Math.PI*hz*i/fs);cos+=values[i]*Math.cos(2*Math.PI*hz*i/fs);}return 2*Math.hypot(sin,cos)/(values.length-from);}
function run(values,settings){return Filters.apply(values,axis(values.length),{...defaults,...settings}).values;}
test('HPF suppresses slow drift and preserves 10 Hz passband',()=>{
  assert.ok(amplitude(run(tone(.1),{hpOn:true}),.1)<.05);
  assert.ok(amplitude(run(tone(10),{hpOn:true}),10)>.99);
});
test('LPF suppresses 90 Hz and has Butterworth -3 dB at cutoff',()=>{
  assert.ok(amplitude(run(tone(90),{lpOn:true,lp:30}),90)<.05);
  const cutoff=amplitude(run(tone(30),{lpOn:true,lp:30}),30);
  assert.ok(Math.abs(cutoff-Math.SQRT1_2)<.001,cutoff);
  assert.ok(amplitude(run(tone(10),{lpOn:true,lp:30}),10)>.99);
});
test('50/60 Hz notch and combined notch reject only their selected centers',()=>{
  for(const hz of [50,60]){
    assert.ok(amplitude(run(tone(hz),{notchOn:true,notch:hz}),hz)<.001);
    assert.ok(amplitude(run(tone(10),{notchOn:true,notch:hz}),10)>.99);
  }
  const mixed=Float64Array.from(tone(50),(v,i)=>v+Math.sin(2*Math.PI*60*i/fs));
  const out=run(mixed,{notchOn:true,notch:'both'});
  assert.ok(amplitude(out,50)<.001);assert.ok(amplitude(out,60)<.001);
});
test('all OFF returns an independent exact copy, never mutating raw samples',()=>{
  const values=Float64Array.of(100,-8388608,NaN,8388607),before=values.slice();
  const out=run(values,{});assert.notEqual(out,values);assert.deepEqual(out,before);
  run(values,{hpOn:true,lpOn:true,notchOn:true});assert.deepEqual(values,before);
});
test('constant prehistory avoids DC startup spikes',()=>{
  const values=new Float64Array(500).fill(123456);
  assert.ok(run(values,{hpOn:true}).every(v=>v===0));
  assert.ok(run(values,{lpOn:true,notchOn:true}).every(v=>v===123456));
});
test('NaN and time gaps reset filter state without synthesizing samples',()=>{
  const part=tone(10,100),values=Float64Array.from([...part,NaN,...part]);
  const output=run(values,{hpOn:true,lpOn:true});assert.ok(Number.isNaN(output[100]));
  assert.deepEqual(output.slice(0,100),output.slice(101));
  const joined=Float64Array.from([...part,...part]),a=axis(200);for(let i=100;i<200;i++)a.times[i]+=1;
  const result=Filters.apply(joined,a,{...defaults,lpOn:true});
  assert.deepEqual(result.values.slice(0,100),result.values.slice(100));assert.equal(result.resets,2);
});
test('cutoffs, Nyquist, Q and ordering are validated',()=>{
  for(const options of [{hpOn:true,hp:0},{lpOn:true,lp:125},{notchOn:true,q:0},{hpOn:true,hp:45,lpOn:true,lp:30}])assert.throws(()=>run(tone(10),options));
  assert.throws(()=>Filters.design(100,{...defaults,notchOn:true,notch:50}),/Nyquist/);
  assert.throws(()=>Filters.design(NaN,defaults),/주파수/);
});
test('grossly irregular or misconfigured timing cannot silently become filtered data',()=>{
  const a=axis(100);for(let i=1;i<100;i+=2)a.times[i]+=.002;
  assert.throws(()=>Filters.apply(tone(10,100),a,{...defaults,lpOn:true}),/시간 간격/);
  const b=axis(100);b.filterRate=1000;
  assert.throws(()=>Filters.apply(tone(10,100),b,{...defaults,lpOn:true}),/시간 간격/);
});
test('explicit sample-order mode filters existing rows without interpolation or time rewriting',()=>{
  const values=tone(10,2500),a=axis(values.length);
  for(let i=1;i<a.times.length;i++)a.times[i]+=(i%2?.001:0)+(i>=1200?1:0);
  values[600]=NaN;const source=values.slice(),times=a.times.slice();
  for(const lineMethod of ['notch','multitaper']){
    const s={...defaults,hpOn:true,lpOn:true,notchOn:true,lineMethod,timing:'samples'};
    const result=Filters.apply(values,a,s),regular=Filters.apply(values,axis(values.length),s);
    assert.deepEqual(result.values,regular.values);
    assert.equal(result.values.length,values.length);assert.equal(result.resets,2);
    assert.equal(result.irregular,true);assert.ok(result.gaps>0);
    assert.deepEqual(values,source);assert.deepEqual(a.times,times);
    assert.throws(()=>Filters.apply(values,a,{...s,timing:'strict'}),/시간 간격/);
  }
});
test('sample-order mode still rejects invalid filter and time configurations',()=>{
  const values=tone(10,100),a=axis(values.length),s={...defaults,lpOn:true,timing:'samples'};
  assert.throws(()=>Filters.apply(values,a,{...s,lp:125}),/Nyquist/);
  a.times[5]=a.times[4];assert.throws(()=>Filters.apply(values,a,s),/시간축/);
  assert.throws(()=>Filters.apply(values,axis(values.length),{...s,timing:'invalid'}),/시간 기준/);
});

test('all selectable Butterworth orders retain -3 dB cutoff with increasing stopband rejection',()=>{
  for(const [on,key,frequency,stop] of [['hpOn','hpOrder',10,2],['lpOn','lpOrder',30,70]]){
    let previous=1;
    for(const n of Array.from({length:10},(_,i)=>i+1)){
      const s={[on]:true,[key]:n,hp:10,lp:30};
      assert.equal(Filters.design(fs,{...defaults,...s}).length,Math.ceil(n/2));
      assert.ok(Math.abs(amplitude(run(tone(frequency),s),frequency)-Math.SQRT1_2)<.001);
      const rejected=amplitude(run(tone(stop),s),stop);assert.ok(rejected<previous);previous=rejected;
    }
  }
});

test('Notch order is per frequency and cascades preserve raw input and gap reset',()=>{
  for(const n of [2,4,6,8,10]){
    assert.equal(Filters.design(fs,{...defaults,notchOn:true,notch:'both',notchOrder:n}).length,n);
    assert.ok(amplitude(run(tone(60),{notchOn:true,notchOrder:n}),60)<.001);
    assert.ok(amplitude(run(tone(10),{notchOn:true,notchOrder:n}),10)>.98);
    const part=tone(10,500),input=Float64Array.from([...part,NaN,...part]),before=input.slice();
    const out=run(input,{hpOn:true,lpOn:true,notchOn:true,hpOrder:n,lpOrder:n,notchOrder:n});
    assert.deepEqual(input,before);assert.ok(Number.isNaN(out[500]));assert.deepEqual(out.slice(0,500),out.slice(501));
  }
  for(const n of [0,11,1.5,NaN])for(const [on,key] of [['hpOn','hpOrder'],['lpOn','lpOrder'],['notchOn','notchOrder']])assert.throws(()=>run(tone(10),{[on]:true,[key]:n}),/차수/);
});

test('odd-order Notch is rejected, and first-order HPF/LPF preserve independent raw arrays',()=>{
  for(const n of [1,3,5,7,9])assert.throws(()=>run(tone(10),{notchOn:true,notchOrder:n}),/차/);
  const values=tone(10),before=values.slice();
  for(const n of [1,3,5,7,9]){
    const out=run(values,{hpOn:true,hpOrder:n,lpOn:true,lpOrder:n});
    assert.ok(out.every(Number.isFinite));assert.deepEqual(values,before);
  }
});
