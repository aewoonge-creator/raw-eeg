'use strict';
const regionState={regions:[],next:1,channels:new Set(),signature:'',results:[],worker:null,epoch:0};
function analysisEnd(){return state.axis?state.axis.times.at(-1)+1/state.axis.filterRate:0;}
function analysisChoices(){return !state.data?[]:$('analysisSource').value==='bipolar'?state.pairs.map((p,i)=>({id:String(i),...p,name:`${label(p.a)} − ${label(p.b)}`})):state.data.channels.map((c,a)=>({id:String(a),a,b:null,name:`${c.key}${label(a)!==c.key?' · '+label(a):''}`}));}
function analysisChannels(){
 const choices=analysisChoices(),signature=JSON.stringify([state.loadId,$('analysisSource').value,choices]);
 if(signature===regionState.signature)return;
 regionState.signature=signature;regionState.channels=new Set(choices.map(c=>c.id));$('analysisChannels').replaceChildren();
 for(const c of choices){const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=true;box.dataset.channel=c.id;box.onchange=()=>{box.checked?regionState.channels.add(c.id):regionState.channels.delete(c.id);invalidateAnalysis('채널 선택 변경됨 · 다시 분석하세요.');};label.append(box,document.createTextNode(c.name));$('analysisChannels').append(label);}
}
function invalidateAnalysis(message){
 regionState.epoch++;regionState.worker?.terminate();regionState.worker=null;regionState.results=[];
 $('analysisResults').replaceChildren();$('exportAnalysis').disabled=true;$('runAnalysis').disabled=false;$('cancelAnalysis').hidden=true;
 if(state.analysisOpen)$('analysisMessage').textContent=message;
}
function resetRegionAnalysis(){invalidateAnalysis('새 파일 · 채널과 구간을 선택하세요.');regionState.regions=[];regionState.next=1;regionState.signature='';$('analysisRegions').replaceChildren();$('analysisWhole').checked=true;}
function renderRegions(){
 $('analysisRegions').replaceChildren();
 for(const r of regionState.regions){const row=document.createElement('tr');
  function cell(el){const td=document.createElement('td');td.append(el);row.append(td);}
  const check=document.createElement('input');check.type='checkbox';check.checked=r.enabled;check.setAttribute('aria-label',r.name+' 분석 선택');check.onchange=()=>{r.enabled=check.checked;invalidateAnalysis('구간 선택 변경됨');};cell(check);
  for(const key of ['name','start','end']){const input=document.createElement('input');input.type=key==='name'?'text':'number';input.value=r[key];input.setAttribute('aria-label',`${r.id} ${key}`);if(key!=='name'){input.min=0;input.step='any';}input.onchange=()=>{r[key]=key==='name'?input.value:Number(input.value);invalidateAnalysis('구간 변경됨 · 다시 분석하세요.');};cell(input);}
  const actions=document.createElement('div'),run=document.createElement('button'),show=document.createElement('button'),remove=document.createElement('button');run.textContent='이 구간 분석';run.onclick=()=>runRegionAnalysis(r.id);show.textContent='파형 보기';show.onclick=()=>{if(!state.axis)return;try{EEGRegionAnalysis.bounds(state.axis.times,state.axis.filterRate,r);move(r.start,r.end-r.start);}catch(e){$('analysisMessage').textContent=e.message;}};remove.textContent='삭제';remove.onclick=()=>{regionState.regions=regionState.regions.filter(x=>x!==r);invalidateAnalysis('구간 삭제됨');renderRegions();};actions.append(run,show,remove);cell(actions);$('analysisRegions').append(row);
 }
}
function addRegion(capture){if(!state.axis){$('analysisMessage').textContent='먼저 파일을 선택하세요.';return;}const id=regionState.next++;regionState.regions.push({id:String(id),name:`제 ${id}구간`,start:capture?Number(state.start.toFixed(6)):0,end:capture?Math.min(analysisEnd(),Number((state.start+state.span).toFixed(6))):analysisEnd(),enabled:true});invalidateAnalysis('구간 이름과 시작·끝 시간을 설정하세요.');renderRegions();}
function analysisChart(canvas,spec,title,unit){
 canvas.width=800;canvas.height=260;const c=canvas.getContext('2d'),l=76,r=18,t=30,b=38,w=canvas.width-l-r,h=canvas.height-t-b;
 c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.font='12px sans-serif';c.fillStyle='#354e43';c.fillText(`${title} · ${unit}`,l,17);
 let max=0;for(const v of spec.values)if(Number.isFinite(v))max=Math.max(max,v);max=max||1;
 for(let j=0;j<=4;j++){const y=t+j*h/4;c.strokeStyle='#e0e9e2';c.beginPath();c.moveTo(l,y);c.lineTo(l+w,y);c.stroke();c.fillStyle='#52675a';c.textAlign='right';c.fillText((max*(1-j/4)).toExponential(2),l-6,y+4);c.textAlign='center';c.fillText(`${fmt((spec.values.length-1)*spec.df*j/4)} Hz`,l+j*w/4,t+h+22);}
 c.strokeStyle='#167d73';c.beginPath();let active=false;
 // Preserve narrow peaks when several frequency bins share one display pixel.
 for(let x=0;x<w;x++){const a=Math.floor(x/w*spec.values.length),b=Math.max(a+1,Math.floor((x+1)/w*spec.values.length));let hi=0,lo=Infinity;for(let k=a;k<Math.min(b,spec.values.length);k++){hi=Math.max(hi,spec.values[k]);lo=Math.min(lo,spec.values[k]);}const y=t+h-hi/max*h;if(!active){c.moveTo(l+x,y);active=true;}else c.lineTo(l+x,y);c.lineTo(l+x,t+h-lo/max*h);}
 c.stroke();
}
function appendAnalysisResult(result,context){
 const r={...result,...context};regionState.results.push(r);const card=document.createElement('article');card.className='analysis-card';
 const h=document.createElement('h3');h.textContent=`${r.rangeName} · ${r.channel}`;card.append(h);
 const p=document.createElement('p');p.textContent=`${r.start??'—'}–${r.end??'—'} s · ${r.fs??context.fs} Hz · ${context.filterLabel} · ${context.basis==='samples'?'샘플 순서':'시간 엄격 검사'}`;card.append(p);
 for(const key of ['fft','psd'])if(r[key]){const spec=r[key],canvas=document.createElement('canvas'),meta=document.createElement('p');canvas.setAttribute('aria-label',`${r.rangeName} ${r.channel} ${key}`);meta.textContent=`${key==='fft'?'FFT':'Welch PSD'} · ${spec.usedSamples}/${spec.samples}샘플 사용 · ${spec.segments}창 · Δf ${fmt(spec.df)} Hz${key==='fft'?` · 원구간 분해능 ${fmt(spec.resolution)} Hz`:''}`;card.append(meta,canvas);analysisChart(canvas,spec,key==='fft'?'FFT 진폭':'Welch PSD',key==='fft'?context.unit:`${context.unit}²/Hz`);}
 for(const error of r.errors||[]){const p=document.createElement('p');p.className='analysis-error';p.textContent=error;card.append(p);}
 $('analysisResults').append(card);$('exportAnalysis').disabled=!regionState.results.some(r=>r.fft||r.psd);
}
async function runRegionAnalysis(onlyId){
 if(!state.data||!state.axis){$('analysisMessage').textContent='먼저 파일과 시간축을 확인하세요.';return;}
 analysisChannels();const selected=analysisChoices().filter(c=>regionState.channels.has(c.id));
 const ranges=onlyId?regionState.regions.filter(r=>r.id===onlyId):[...($('analysisWhole').checked?[{id:'whole',name:'전체 기록',whole:true}]:[]),...regionState.regions.filter(r=>r.enabled)];
 if(!selected.length||!ranges.length){$('analysisMessage').textContent='채널과 분석 구간을 각각 하나 이상 선택하세요.';return;}
 invalidateAnalysis('분석 준비 중…');const epoch=regionState.epoch;
 const settings=filterSettings(),options={method:$('analysisMethod').value,window:Number($('analysisWindow').value),basis:settings.timing};
 const context={unit:unitLabel(),filterLabel:state.filterEnabled?`Filter ON · ${filterDescription()}`:'Filter OFF · 원본',fs:state.axis.filterRate,basis:settings.timing};
 const signals=[];try{for(const c of selected)signals.push({name:c.name,values:RawEEG.signal(state.data,c.a,c.b,{inputUnit:$('inputUnit').value,outputUnit:$('outputUnit').value}).values});for(const r of ranges)EEGRegionAnalysis.bounds(state.axis.times,state.axis.filterRate,r);}catch(e){$('analysisMessage').textContent=e.message;return;}
 const payload={signals,axis:state.axis,ranges,settings,options,enabled:state.filterEnabled};
 $('runAnalysis').disabled=true;$('cancelAnalysis').hidden=false;
 function receive(data){if(epoch!==regionState.epoch)return;if(data.result){appendAnalysisResult(data.result,context);$('analysisMessage').textContent=`분석 중 ${data.finished}/${data.total}`;}if(data.done){regionState.worker?.terminate();regionState.worker=null;$('runAnalysis').disabled=false;$('cancelAnalysis').hidden=true;$('analysisMessage').textContent=`분석 완료 · ${regionState.results.length}개 채널·구간 결과 · ${context.filterLabel}`;}}
 if(location.protocol!=='file:'){
  try{const worker=new Worker('region-worker.js?v=region-analysis-v5');regionState.worker=worker;worker.onmessage=e=>receive(e.data);worker.onerror=()=>{if(epoch!==regionState.epoch)return;invalidateAnalysis('분석 Worker 실행 실패 · 페이지를 새로고침해 주세요.');};worker.postMessage(payload);return;}catch(e){$('analysisMessage').textContent='로컬 계산으로 전환 중…';}
 }
 let finished=0;for(const signal of signals){await new Promise(r=>setTimeout(r,0));if(epoch!==regionState.epoch)return;let values,error;try{values=payload.enabled?EEGFilters.apply(signal.values,state.axis,settings).values:signal.values;}catch(e){error=e.message;}
  for(const range of ranges){await new Promise(r=>setTimeout(r,0));if(epoch!==regionState.epoch)return;let result;try{if(error)throw Error(error);result=EEGRegionAnalysis.analyze(values,state.axis,range,options);}catch(e){result={errors:[e.message]};}receive({result:{...result,channel:signal.name,rangeName:range.name,rangeId:range.id},finished:++finished,total:signals.length*ranges.length});}
 }receive({done:true});
}
$('analysisTab').onclick=()=>{state.analysisOpen=true;$('analysisTab').setAttribute('aria-selected','true');$('rawTab').setAttribute('aria-selected','false');$('bipolarTab').setAttribute('aria-selected','false');$('analysisPanel').hidden=$('analysisResults').hidden=false;analysisChannels();};
$('analysisSource').onchange=()=>{invalidateAnalysis('분석 입력 변경됨');analysisChannels();};
for(const id of ['analysisMethod','analysisWindow','analysisWhole'])$(id).onchange=()=>invalidateAnalysis('분석 설정 변경됨');
$('analysisAllChannels').onclick=()=>{analysisChannels();for(const c of analysisChoices())regionState.channels.add(c.id);for(const b of $('analysisChannels').querySelectorAll('input'))b.checked=true;invalidateAnalysis('전체 채널 선택됨');};
$('analysisNoChannels').onclick=()=>{regionState.channels.clear();for(const b of $('analysisChannels').querySelectorAll('input'))b.checked=false;invalidateAnalysis('채널을 선택하세요.');};
$('addRegion').onclick=()=>addRegion(false);$('captureRegion').onclick=()=>addRegion(true);$('runAnalysis').onclick=()=>runRegionAnalysis();$('cancelAnalysis').onclick=()=>invalidateAnalysis('분석 취소됨');
$('exportAnalysis').onclick=()=>{
 const quote=v=>'"'+(typeof v==='string'?v.replace(/^[=+@-]/,"'$&"):String(v??'')).replaceAll('"','""')+'"',rows=[['file','region','channel','start_s','end_s','fs','filter','timing','method','unit','frequency_hz','value','used_samples','total_samples','segments','fft_size']];
 for(const r of regionState.results)for(const method of ['fft','psd'])if(r[method]){const s=r[method];for(let k=0;k<s.values.length;k++)rows.push([$('filename').textContent,r.rangeName,r.channel,r.start,r.end,r.fs,r.filterLabel,r.basis,method,method==='fft'?r.unit:r.unit+'^2/Hz',k*s.df,s.values[k],s.usedSamples,s.samples,s.segments,s.n]);}
 const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='EEG-region-analysis.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
