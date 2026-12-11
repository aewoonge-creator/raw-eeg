'use strict';
importScripts('vendor/fili.min.js','vendor/dpss.js','line-noise.js','filters.js?v=region-analysis-v5','region-analysis.js?v=region-analysis-v5');
self.onmessage=({data})=>{
 const {signals,axis,ranges,options,settings,enabled}=data;let finished=0;
 for(const signal of signals){
  let values,error;
  try{values=enabled?EEGFilters.apply(signal.values,axis,settings).values:signal.values;}catch(e){error=e.message;}
  for(const range of ranges){
   let result;try{if(error)throw Error(error);result=EEGRegionAnalysis.analyze(values,axis,range,options);}catch(e){result={errors:[e.message]};}
   self.postMessage({result:{...result,channel:signal.name,rangeName:range.name,rangeId:range.id},finished:++finished,total:signals.length*ranges.length});
  }
 }
 self.postMessage({done:true});
};
