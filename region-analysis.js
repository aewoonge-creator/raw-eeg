(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./vendor/fili.min.js'));
 else root.EEGRegionAnalysis=factory(root.Fili);
})(globalThis,function(Fili){
 'use strict';
 function bounds(times,fs,range){
  const end=times[times.length-1]+1/fs;
  if(range.whole)return {from:0,to:times.length,start:0,end};
  if(!Number.isFinite(range.start)||!Number.isFinite(range.end)||range.start<0||range.end<=range.start||range.end>end+1e-9)throw Error(`구간은 0 ~ ${end.toFixed(6)} s 안에서 시작 < 끝이어야 합니다.`);
  function lower(t){let a=0,b=times.length;while(a<b){const m=(a+b)>>>1;if(times[m]<t)a=m+1;else b=m;}return a;}
  const from=lower(range.start),to=lower(range.end);if(to-from<8)throw Error('구간에 최소 8샘플이 필요합니다.');
  return {from,to,start:range.start,end:range.end};
 }
 function runs(values,times,fs,from,to,basis){
  const result=[];let start=-1;
  for(let i=from;i<=to;i++){
   const valid=i<to&&Number.isFinite(values[i]);
   const gap=i>from&&basis!=='samples'&&(!(times[i]>times[i-1])||times[i]-times[i-1]>1.5/fs);
   if(start>=0&&(!valid||gap)){result.push([start,i]);start=-1;}
   if(valid&&start<0)start=i;
  }return result;
 }
 function transform(values,from,size,n){
  const input=new Float64Array(n);let mean=0,sumW=0,sumW2=0;
  for(let i=0;i<size;i++)mean+=values[from+i];mean/=size;
  for(let i=0;i<size;i++){const w=.5-.5*Math.cos(2*Math.PI*i/size);input[i]=(values[from+i]-mean)*w;sumW+=w;sumW2+=w*w;}
  const spectrum=new Fili.Fft(n).forward(input,'none');return {...spectrum,sumW,sumW2};
 }
 function fft(values,times,fs,b,basis){
  const count=b.to-b.from,r=runs(values,times,fs,b.from,b.to,basis);
  if(r.length!==1||r[0][0]!==b.from||r[0][1]!==b.to)throw Error('FFT 구간에 결측 또는 시간 단절이 있습니다. 연속 구간을 선택하세요.');
  const n=2**Math.ceil(Math.log2(count));if(n>1048576)throw Error('FFT는 구간당 1,048,576샘플까지 지원합니다. 더 짧은 구간 또는 전체 Welch PSD를 사용하세요.');
  const t=transform(values,b.from,count,n),valuesOut=new Float64Array(n/2+1);
  for(let k=0;k<valuesOut.length;k++)valuesOut[k]=Math.hypot(t.re[k],t.im[k])/t.sumW*(k===0||k===n/2?1:2);
  return {values:valuesOut,df:fs/n,n,samples:count,usedSamples:count,segments:1,resolution:fs/count};
 }
 function welch(values,times,fs,b,basis,requested){
  if(!Number.isInteger(Math.log2(requested))||requested<8||requested>16384)throw Error('Welch 창은 8~16384 사이 2의 거듭제곱이어야 합니다.');
  const n=Math.min(requested,2**Math.floor(Math.log2(b.to-b.from))),out=new Float64Array(n/2+1);
  let segments=0,usedSamples=0;
  for(const [start,end] of runs(values,times,fs,b.from,b.to,basis)){
   let lastEnd=start;
   for(let pos=start;pos+n<=end;pos+=n/2){
    const t=transform(values,pos,n,n);
    for(let k=0;k<out.length;k++)out[k]+=(t.re[k]**2+t.im[k]**2)/(fs*t.sumW2)*(k===0||k===n/2?1:2);
    segments++;usedSamples+=pos+n-Math.max(pos,lastEnd);lastEnd=pos+n;
   }
  }
  if(!segments)throw Error(`연속된 ${n}샘플 구간이 없습니다. Welch 창을 줄이세요.`);
  for(let k=0;k<out.length;k++)out[k]/=segments;
  return {values:out,df:fs/n,n,samples:b.to-b.from,usedSamples,segments,resolution:fs/n};
 }
 function analyze(values,axis,range,options){
  const fs=axis.filterRate;if(!(fs>0&&Number.isFinite(fs)))throw Error('분석 Hz를 확인하세요.');
  if(values.length!==axis.times.length)throw Error('신호와 시간축 길이가 다릅니다.');
  if(!['samples','strict'].includes(options.basis))throw Error('시간 기준을 확인하세요.');
  const b=bounds(axis.times,fs,range);if(b.to-b.from<8)throw Error('최소 8샘플이 필요합니다.');
  if(options.basis==='strict')for(let i=b.from+1;i<b.to;i++){
   const dt=axis.times[i]-axis.times[i-1];if(dt<=0||!Number.isFinite(dt)||(dt<=1.5/fs&&Math.abs(dt*fs-1)>.2))throw Error('구간의 시간 간격과 설정 Hz가 맞지 않습니다.');
  }
  const result={...b,fs,fft:null,psd:null,errors:[]};
  if(options.method!=='psd')try{result.fft=fft(values,axis.times,fs,b,options.basis);}catch(e){result.errors.push(e.message);}
  if(options.method!=='fft')try{result.psd=welch(values,axis.times,fs,b,options.basis,options.window);}catch(e){result.errors.push(e.message);}
  return result;
 }
 return {analyze,bounds};
});
