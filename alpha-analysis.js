(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory();
  else root.EEGAlpha=factory();
})(globalThis,function(){
  'use strict';
  // Exact DFT bins via Goertzel: 4 s means 1000/2000 samples at 250/500 Hz,
  // not a rounded power-of-two FFT length. Only the required 0–40 Hz is evaluated.
  function plan(fs,n){
    const df=fs/n, kmax=Math.min(Math.floor(n/2),Math.ceil(40/df));
    const window=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n));
    return {fs,n,df,window,norm:fs*window.reduce((s,v)=>s+v*v,0),
      coefficients:Float64Array.from({length:kmax+1},(_,k)=>2*Math.cos(2*Math.PI*k/n))};
  }
  function periodogram(values,start,p){
    let mean=0;for(let j=0;j<p.n;j++)mean+=values[start+j];mean/=p.n;
    const x=Float64Array.from(p.window,(w,j)=>(values[start+j]-mean)*w);
    return Float64Array.from(p.coefficients,(c,k)=>{
      let a=0,b=0;for(let j=0;j<p.n;j++){const next=x[j]+c*a-b;b=a;a=next;}
      return Math.max(0,a*a+b*b-c*a*b)/p.norm*(k===0||2*k===p.n?1:2);
    });
  }
  function integrate(power,df,lo,hi){
    const at=f=>{const k=Math.min(Math.floor(f/df),power.length-1),q=f/df-k;return power[k]+q*((power[k+1]??power[k])-power[k]);};
    let sum=0,last=lo,previous=at(lo);
    for(let k=Math.floor(lo/df)+1;k*df<hi;k++){const f=k*df,y=power[k];sum+=(f-last)*(previous+y)/2;last=f;previous=y;}
    return sum+(hi-last)*(previous+at(hi))/2;
  }
  async function analyze(channels,fs,{times=null,onProgress=()=>{},cancelled=()=>false}={}){
    if(!Number.isFinite(fs)||fs<80)throw new Error('1–40 Hz 상대 파워 계산에는 80 Hz 이상의 샘플링 주파수가 필요합니다.');
    const length=channels[0]?.length;
    if(channels.length!==2||!length||channels.some(c=>c.length!==length))throw new Error('같은 길이의 O1·O2 두 채널을 선택하세요.');
    const n=Math.round(fs*4),hop=Math.floor(n/2);
    if(length<n)throw new Error('4초 이상의 기록이 필요합니다. 짧은 기록의 창을 자동 축소하지 않습니다.');
    if(times&&times.length!==length)throw new Error('시간 열과 채널 길이가 다릅니다.');
    if(times)for(let i=0;i<length;i++)if(!Number.isFinite(times[i])||(i&&times[i]<=times[i-1]))throw new Error('시간 열이 유효하지 않거나 증가하지 않습니다.');
    const p=plan(fs,n),power=new Float64Array(p.coefficients.length);
    let count=0,covered=0,runStart=0,previousEnd=0,jitter=0,gaps=0;
    for(let i=1;times&&i<length;i++){
      const dt=times[i]-times[i-1];
      if(dt>1.5/fs)gaps++;else if(Math.abs(dt*fs-1)>.05)jitter++;
    }
    if(jitter)throw new Error('시간 간격과 설정 Hz가 일치하지 않습니다. 파일 / 시간 설정을 확인하세요.');
    async function consume(end){
      previousEnd=runStart;
      for(let start=runStart;start+n<=end;start+=hop){
        if(cancelled())throw new Error('계산이 취소되었습니다.');
        for(const values of channels){const psd=periodogram(values,start,p);for(let k=0;k<power.length;k++)power[k]+=psd[k]/2;}
        covered+=start+n-Math.max(previousEnd,start);previousEnd=start+n;count++;
        if(count%8===0){onProgress((start+n)/length);await new Promise(resolve=>setTimeout(resolve,0));}
      }
    }
    for(let i=0;i<=length;i++){
      const invalid=i<length&&channels.some(c=>!Number.isFinite(c[i]));
      const gap=times&&i>0&&i<length&&times[i]-times[i-1]>1.5/fs;
      if(i===length||invalid||gap){await consume(i);runStart=invalid?i+1:i;}
    }
    if(!count)throw new Error('두 채널에 공통으로 유효한 연속 4초 구간이 없습니다.');
    for(let k=0;k<power.length;k++)power[k]/=count;
    const alpha=integrate(power,p.df,8,13),total=integrate(power,p.df,1,40);
    let peakIndex=Math.ceil(8/p.df);
    for(let k=peakIndex+1;k*p.df<=13;k++)if(power[k]>power[peakIndex])peakIndex=k;
    const peakHz=alpha>0?peakIndex*p.df:null;
    onProgress(1);
    return {alpha,relative:total>0?100*alpha/total:null,peakHz,rms:Math.sqrt(alpha),
      edgePeak:peakHz!==null&&(peakIndex===Math.ceil(8/p.df)||peakIndex===Math.floor(13/p.df)),
      fs,samples:length,duration:length/fs,windowSamples:n,df:p.df,windows:count,
      usedSamples:covered,excludedSamples:length-covered,gaps,power};
  }
  return {analyze,integrate};
});
