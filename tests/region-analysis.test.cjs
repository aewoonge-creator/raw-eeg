const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../region-analysis.js'),F=require('../filters.js');
const fs=256,n=8192,times=Float64Array.from({length:n},(_,i)=>i/fs),axis={times,filterRate:fs,median:1/fs};
const values=Float64Array.from(times,(t,i)=>(i<n/2?2:4)*Math.sin(2*Math.PI*(i<n/2?10:20)*t));
const options={method:'both',basis:'samples',window:1024};
const peak=s=>{let k=1;for(let i=2;i<s.values.length;i++)if(s.values[i]>s.values[k])k=i;return k*s.df;};
test('separate eyes-open/closed intervals give independent FFT and PSD peaks, correct power and full-file counts',()=>{
 const a=R.analyze(values,axis,{start:0,end:16},options),b=R.analyze(values,axis,{start:16,end:32},options),all=R.analyze(values,axis,{whole:true},options);
 assert.equal(peak(a.fft),10);assert.equal(peak(b.fft),20);assert.equal(peak(a.psd),10);assert.equal(peak(b.psd),20);
 assert.ok(Math.abs(a.fft.values[160]-2)<1e-8);assert.ok(Math.abs(b.fft.values[320]-4)<1e-8);
 assert.ok(Math.abs(a.psd.values.reduce((s,v)=>s+v,0)*a.psd.df-2)<1e-8);assert.ok(Math.abs(b.psd.values.reduce((s,v)=>s+v,0)*b.psd.df-8)<1e-8);
 assert.equal(all.fft.samples,n);assert.equal(all.psd.usedSamples,n);assert.equal(a.to,b.from);
});
test('FFT rejects missing data, PSD separates runs and reports unused samples; invalid ranges fail',()=>{
 const bad=values.slice();bad[2000]=NaN;const r=R.analyze(bad,axis,{whole:true},options);assert.equal(r.fft,null);assert.ok(r.psd.usedSamples<n);assert.ok(r.errors.length);
 for(const range of [{start:-1,end:4},{start:2,end:1},{start:0,end:100},{start:0,end:0.01}])assert.throws(()=>R.analyze(values,axis,range,options));
 const a={...axis,times:Float64Array.from(times,(t,i)=>t+(i>=4096?1:0))};assert.equal(R.analyze(values,a,{whole:true},{...options,basis:'strict'}).fft,null);
});
test('BPF applies two Butterworth boundaries and matches shared filtering; input remains immutable',()=>{
 const signal=Float64Array.from(times,t=>Math.sin(2*Math.PI*2*t)+Math.sin(2*Math.PI*15*t)+Math.sin(2*Math.PI*80*t)),original=signal.slice();
 const settings={bpfOn:true,bpfLow:8,bpfHigh:30,bpfOrder:4,notchOn:false,timing:'samples'};
 const filtered=F.apply(signal,axis,settings).values;
 const r=R.analyze(filtered,axis,{start:16,end:32},options).fft;
 assert.ok(r.values[15/r.df]>.9);assert.ok(r.values[2/r.df]<.01);assert.ok(r.values[80/r.df]<.01);assert.deepEqual(signal,original);
 assert.deepEqual(filtered,F.apply(signal,axis,{hpOn:true,hp:8,hpOrder:4,lpOn:true,lp:30,lpOrder:4,notchOn:false,timing:'samples'}).values);
 assert.throws(()=>F.apply(signal,axis,{...settings,bpfHigh:200}),/Nyquist/);assert.throws(()=>F.apply(signal,axis,{...settings,bpfLow:40}),/BPF/);
});
