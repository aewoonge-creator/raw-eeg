(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./vendor/fili.min.js'),require('./line-noise.js'));
  else root.EEGFilters = factory(root.Fili,root.EEGLineNoise);
})(globalThis, function (Fili, LineNoise) {
  'use strict';
  function normalize(settings) {
    if(!settings.bpfOn)return settings;
    if(!Number.isFinite(settings.bpfLow)||!Number.isFinite(settings.bpfHigh)||settings.bpfLow>=settings.bpfHigh)throw new Error('BPF 하한은 상한보다 작아야 합니다.');
    return {...settings,bpfOn:false,hpOn:true,lpOn:true,hp:settings.bpfLow,lp:settings.bpfHigh,hpOrder:settings.bpfOrder,lpOrder:settings.bpfOrder};
  }
  function order(settings) {
    const result=settings.order || ['hp','lp','line'];
    if(!Array.isArray(result) || result.length!==3 || new Set(result).size!==3 || result.some(x=>!['hp','lp','line'].includes(x)))throw new Error('필터 순서에 HPF, LPF, 전원 잡음이 각각 한 번 필요합니다.');
    return result;
  }
  function frequencies(fs,settings) {
    if(![50,60,'both'].includes(settings.notch))throw new Error('전원 주파수는 50 Hz 또는 60 Hz를 선택하세요.');
    const result=[];
    for(const hz of settings.notch==='both'?[50,60]:[settings.notch]){
      if(hz>=fs/2)throw new Error(`전원 주파수는 Nyquist ${fs/2} Hz보다 작아야 합니다.`);
      for(let f=hz;f<fs/2;f+=hz){result.push(f);if(!settings.harmonics)break;}
    }
    return [...new Set(result)].sort((a,b)=>a-b);
  }
  function design(fs, settings) {
    settings=normalize(settings);
    if (!(Number.isFinite(fs) && fs > 0)) throw new Error('필터 샘플링 주파수를 확인하세요.');
    order(settings);
    const stages = {hp:[],lp:[],line:[]}, c = new Fili.IirCoeffs();
    function frequency(name, value) {
      if (!(Number.isFinite(value) && value > 0 && value < fs / 2)) {
        throw new Error(`${name}: 0 Hz보다 크고 Nyquist ${Number((fs/2).toFixed(3))} Hz보다 작아야 합니다.`);
      }
    }
    if (settings.hpOn) frequency('HPF', settings.hp);
    if (settings.lpOn) frequency('LPF', settings.lp);
    if (settings.hpOn && settings.lpOn && settings.hp >= settings.lp) throw new Error('HPF 주파수는 LPF보다 작아야 합니다.');
    function degree(key) {
      const n = settings[key] ?? 2;
      if (!Number.isInteger(n) || n < 1 || n > 10 || (key==='notchOrder' && n%2)) throw new Error('필터 차수: HPF/LPF는 1~10차, Notch는 2·4·6·8·10차를 선택하세요.');
      return n;
    }
    // Distinct conjugate-pole Q values preserve the Butterworth cutoff at every order.
    for (const [stage, enabled, hz, key, method] of [
      ['hp',settings.hpOn,settings.hp,'hpOrder','highpass'],
      ['lp',settings.lpOn,settings.lp,'lpOrder','lowpass']
    ]) if (enabled) {
      const n=degree(key);
      if(n%2){
        const t=Math.tan(Math.PI*hz/fs),b=stage==='lp'?t/(1+t):1/(1+t);
        stages[stage].push({z:[0,0],a:[(t-1)/(t+1),0],b:[b,stage==='lp'?b:-b,0],a0:1,k:1});
      }
      for(let k=0;k<Math.floor(n/2);k++) {
        const angle=n%2?(k+1)*Math.PI/n:(2*k+1)*Math.PI/(2*n);
        stages[stage].push(c[method]({Fs:fs,Fc:hz,Q:1/(2*Math.cos(angle))}));
      }
    }
    if (settings.notchOn) {
      if(!['notch','multitaper'].includes(settings.lineMethod || 'notch'))throw new Error('전원 잡음 제거 방식을 확인하세요.');
      const targets=frequencies(fs,settings);
      if(settings.lineMethod==='multitaper')LineNoise.plan(fs);
      else {
        if (!(Number.isFinite(settings.q) && settings.q >= 1 && settings.q <= 100)) throw new Error('Notch Q는 1~100 범위여야 합니다.');
        const n=degree('notchOrder');
        for (const hz of targets) for(let k=0;k<n/2;k++) stages.line.push(c.bandstop({Fs:fs,Fc:hz,Q:settings.q}));
      }
    }
    return order(settings).flatMap(stage=>stages[stage]);
  }
  function timing(axis) {
    const fs=axis.filterRate || 1/axis.median;
    if(!(Number.isFinite(fs) && fs>0))throw new Error('필터 샘플링 주파수를 확인하세요.');
    const period = 1 / fs;
    let jitter = 0, checked = 0, gaps = 0;
    for (let i=1;i<axis.times.length;i++) {
      const dt = axis.times[i]-axis.times[i-1];
      if (!(Number.isFinite(dt) && dt>0)) throw new Error('필터 시간축이 증가하지 않습니다.');
      if (dt > 1.5 * period) { gaps++; continue; }
      checked++;
      if (Math.abs(dt/period-1) > .2) jitter++;
    }
    return {fs,jitter,gaps,checked,irregular:jitter > Math.max(2,checked*.01) || gaps > Math.max(2,(axis.times.length-1)*.1)};
  }
  function apply(values, axis, settings) {
    settings=normalize(settings);
    const fs = axis.filterRate || 1 / axis.median, coeffs = design(fs,settings);
    const basis=settings.timing || 'strict';
    if(!['strict','samples'].includes(basis))throw new Error('필터 시간 기준을 확인하세요.');
    if (!coeffs.length && !(settings.notchOn && settings.lineMethod==='multitaper')) return {values:Float64Array.from(values),fs,resets:0,jitter:0};
    if (axis.times.length !== values.length) throw new Error('시간축과 신호 길이가 다릅니다.');
    const report=timing(axis),period=1/fs;
    if (basis==='strict' && report.irregular) throw new Error('시간 간격과 필터 Hz가 맞지 않습니다. 엄격 검사 모드에서 중단했습니다. 샘플 순서 모드는 설정 Hz를 가정하며 보간하지 않습니다.');
    const ranges=[];let start=-1;
    for(let i=0;i<=values.length;i++){
      const valid=i<values.length && Number.isFinite(values[i]);
      // Sample-order processing uses the existing rows only; never synthesize samples or rewrite timestamps.
      if(start>=0 && (!valid || (basis==='strict' && i>0 && axis.times[i]-axis.times[i-1]>1.5*period))){ranges.push([start,i]);start=-1;}
      if(valid && start<0)start=i;
    }
    let output=Float64Array.from(values),lineStats=null;
    for(const stage of order(settings)){
      if(stage==='line' && settings.notchOn && settings.lineMethod==='multitaper'){
        const result=LineNoise.clean(output,fs,ranges,frequencies(fs,settings));output=result.values;lineStats=result.stats;continue;
      }
      const s={...settings,hpOn:stage==='hp' && settings.hpOn,lpOn:stage==='lp' && settings.lpOn,notchOn:stage==='line' && settings.notchOn};
      const coefficients=design(fs,s);if(!coefficients.length)continue;
      const filter=new Fili.IirFilter(coefficients),next=Float64Array.from(output);
      for(const [from,to] of ranges){
        filter.reinit();const offset=output[from];
        for(let i=from;i<to;i++){
          const value=filter.singleStep(output[i]-offset)+(s.hpOn?0:offset);
          if(!Number.isFinite(value))throw new Error('필터 계산이 불안정합니다. 차단 주파수를 확인하세요.');
          next[i]=value;
        }
      }
      output=next;
    }
    return {values:output,...report,resets:ranges.length,lineStats,basis};
  }
  return {design,apply,order,frequencies,timing,normalize};
});
