'use strict';
// Saved rows are snapshots: changing the plot, units, channels or Fs cannot relabel old results.
const alphaRows=[];
let alphaJob=0;
function alphaChannels(){
  for(const [id,electrode,key] of [['alphaO1','O1','CH7'],['alphaO2','O2','CH8']]){
    const select=$(id);select.replaceChildren(option('','채널 선택'));
    if(!state.data)continue;
    state.data.channels.forEach((ch,i)=>select.append(option(i,`${ch.key}${label(i)!==ch.key?' · '+label(i):''}`)));
    let index=state.data.channels.findIndex((ch,i)=>(state.labels[i]||ch.key).toUpperCase()===electrode);
    if(index<0)index=state.data.channels.findIndex(ch=>ch.key.toUpperCase()===key);
    select.value=index<0?'':String(index);
  }
  $('alphaMessage').textContent='O1·O2 전극 연결을 확인하세요. 전극명이 없으면 CH7·CH8을 기본 제안합니다.';
}
function alphaRender(){
  const body=$('alphaResults');body.replaceChildren();
  if(!alphaRows.length){const row=body.insertRow(),cell=row.insertCell();cell.colSpan=8;cell.textContent='파일을 열고 Hz·채널을 확인한 다음 전체 기록 계산을 누르세요.';}
  alphaRows.forEach((r,i)=>{
    const row=body.insertRow();
    const values=[r.filename,`${r.duration.toFixed(2)}초`,`${r.alpha.toFixed(2)} μV²`,r.relative===null?'—':`${r.relative.toFixed(2)}%`,r.peakHz===null?'—':`${r.peakHz.toFixed(2)} Hz${r.edgePeak?' *':''}`,`${r.fs} Hz · ${r.channelNames.join(' / ')}`,`${r.windows}창 · 제외 ${r.excludedSamples}샘플${r.gaps?' · 시간 단절 '+r.gaps+'개':''}`];
    values.forEach(v=>{row.insertCell().textContent=v;});
    const remove=document.createElement('button');remove.textContent='삭제';remove.setAttribute('aria-label',`${r.filename} 결과 삭제`);remove.onclick=()=>{alphaRows.splice(i,1);alphaRender();};row.insertCell().append(remove);
  });
  $('alphaCsv').disabled=$('alphaClear').disabled=!alphaRows.length;
}
async function alphaCalculate(){
  const job=++alphaJob,data=state.data,loadId=state.loadId;
  $('alphaCalculate').disabled=true;
  try{
    if(!data||!state.axis)throw new Error('먼저 파일을 열고 유효한 시간 설정을 적용하세요.');
    if(!data.rateDeclared&&!state.rateConfirmed)throw new Error('파일 / 시간 설정에서 실제 샘플링 주파수(Hz)를 확인하고 적용을 누르세요.');
    if(Number($('rate').value)!==state.axis.filterRate)throw new Error('변경한 샘플링 주파수를 먼저 적용하세요.');
    const selected=[$('alphaO1').value,$('alphaO2').value];
    if(selected.includes('')||selected[0]===selected[1])throw new Error('O1·O2에 서로 다른 두 채널을 선택하세요.');
    const indices=selected.map(Number),fs=state.axis.filterRate,times=state.axis.times,inputUnit=$('inputUnit').value;
    const channels=indices.map(i=>{
      const raw=data.channels[i].values,unit=inputUnit==='auto'?data.unit:inputUnit;
      if(unit==='counts'&&raw.some(v=>v===8388607||v===-8388608))throw new Error('선택 채널에 ADC 한계값이 있습니다. 포화/무효값을 확인하세요.');
      return RawEEG.signal(data,i,null,{inputUnit,outputUnit:'uv'}).values;
    });
    const snapshot={filename:$('filename').textContent,channelNames:indices.map(i=>`${data.channels[i].key} (${label(i)})`),inputUnit:inputUnit==='auto'?data.unit:inputUnit};
    $('alphaMessage').textContent='전체 기록 계산 중…';
    await new Promise(resolve=>setTimeout(resolve,0));
    const result=await EEGAlpha.analyze(channels,fs,{times,
      cancelled:()=>job!==alphaJob||loadId!==state.loadId,
      onProgress:p=>{if(job===alphaJob)$('alphaMessage').textContent=`전체 기록 계산 중… ${Math.round(p*100)}%`;}});
    if(job!==alphaJob||loadId!==state.loadId)return;
    const {power,...metrics}=result;
    alphaRows.push({...metrics,...snapshot});alphaRender();
    $('alphaMessage').textContent=`전체 ${result.duration.toFixed(2)}초 계산 완료 · 원본 전압 기준 · ${result.usedSamples}/${result.samples}샘플 사용 · Δf ${result.df.toFixed(3)} Hz${result.edgePeak?' · 대역 경계 최대값: 뚜렷한 내부 피크인지 확인 필요':''}`;
  }catch(e){if(job===alphaJob)$('alphaMessage').textContent=e.message;}
  finally{if(job===alphaJob)$('alphaCalculate').disabled=false;}
}
$('alphaCalculate').onclick=alphaCalculate;
$('alphaClear').onclick=()=>{alphaRows.length=0;alphaRender();};
$('alphaCsv').onclick=()=>{
  const header=['file','duration_s','alpha_8_13_uV2','relative_alpha_1_40_pct','peak_Hz','alpha_RMS_uV','fs_Hz','channels','input_unit','samples','used_samples','excluded_samples','windows','df_Hz','edge_peak','method'];
  const escape=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const rows=alphaRows.map(r=>[r.filename,r.duration,r.alpha,r.relative,r.peakHz,r.rms,r.fs,r.channelNames.join(' / '),r.inputUnit,r.samples,r.usedSamples,r.excludedSamples,r.windows,r.df,r.edgePeak,'Raw; mean channel PSD; Hann 4s; 50% overlap; constant detrend; trapezoid']);
  const blob=new Blob(['\uFEFF'+[header,...rows].map(r=>r.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='EEG-alpha-full-record.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
alphaRender();
