const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const RawEEG=require('../core.js'),EEGFilters=require('../filters.js');
function app(){
 const els={};const el=id=>els[id]||=( {value:'',textContent:'',hidden:false,disabled:false,classList:{toggle(){}},replaceChildren(){},append(){},setAttribute(){},click(){}} );
 for(const [id,v] of Object.entries({rate:'250',timeColumn:'-1',timeUnit:'auto',filterTiming:'samples'}))el(id).value=v;
 el('rateUsesSamples').checked=true;
 const context=vm.createContext({RawEEG,EEGFilters,document:{getElementById:el,createElement:()=>({})},window:{},Intl,Float64Array,Number,Math,Set,Map,setTimeout});
 const source=fs.readFileSync(require.resolve('../app.js'),'utf8');vm.runInContext(source.slice(0,source.indexOf('function canvasSize(')),context);
 vm.runInContext(`stop=()=>{};draw=drawOverview=drawSpectrum=renderElectrodes=renderPairs=alphaChannels=()=>{};rebuild=()=>{updateRateStatus();};`,context);
 return {el,run:s=>vm.runInContext(s,context),context};
}
function amplitude(x,hz,rate){let re=0,im=0,n=0;for(let i=rate*10;i<x.length;i++){re+=x[i]*Math.cos(2*Math.PI*hz*i/rate);im+=x[i]*Math.sin(2*Math.PI*hz*i/rate);n++;}return 2*Math.hypot(re,im)/n;}
test('manual rate corrects untimed file duration and 60 Hz notch while preserving original samples',async()=>{
 for(const rate of [250,500,1000]){
  const a=app();const rows=['Volts Data','CH1'];for(let i=0;i<rate*20;i++)rows.push(String(.015+1e-6*(20*Math.sin(2*Math.PI*10*i/rate)+100*Math.sin(2*Math.PI*60*i/rate))));
  a.context.file={name:'volts.xls',size:1000,text:async()=>rows.join('\n')};await a.run('openFile(file)');const original=a.run('Array.from(state.data.channels[0].values)');
  a.el('rate').value=String(rate);a.run('applyManualRate()');assert.equal(a.run('state.axis.filterRate'),rate);assert.equal(a.run('state.axis.duration'),(rate*20-1)/rate);
  const out=a.run(`EEGFilters.apply(Float64Array.from(state.data.channels[0].values,v=>v*1e6),state.axis,{hpOn:false,lpOn:false,notchOn:true,notch:60,q:30,timing:'samples'}).values`);
  assert.ok(amplitude(out,60,rate)<.1);assert.ok(amplitude(out,10,rate)>19);assert.deepEqual(a.run('Array.from(state.data.channels[0].values)'),original);
  a.el('rate').value='0';a.run('applyManualRate()');assert.equal(a.run('state.axis.filterRate'),rate);a.el('rate').value='';a.run('applyManualRate()');assert.equal(a.run('state.axis.filterRate'),rate);
 }
});
test('manual rate applies before loading untagged files; declared file rate wins',async()=>{
 const a=app();a.el('rate').value='500';a.run('applyManualRate()');
 for(const [meta,expected] of [['',500],['# sample_rate_hz=1000\n',1000]]){
  a.context.file={name:'x.csv',size:100,text:async()=>meta+'ch1\n1\n2\n3'};await a.run('openFile(file)');assert.equal(a.run('state.axis.filterRate'),expected);
 }
});
test('manual rate preserves selected timestamps when unchecked and replaces them when checked; clears cached filters',async()=>{
 const a=app();a.context.file={name:'x.csv',size:100,text:async()=>'# sample_rate_hz=500\nt_s,ch1\n0,1\n0.002,2\n0.004,3'};await a.run('openFile(file)');
 a.el('rateUsesSamples').checked=false;a.el('rate').value='1000';a.run('state.filterCache.set("old",{});applyManualRate()');assert.equal(a.run('state.axis.duration'),.004);assert.equal(a.run('state.axis.filterRate'),1000);assert.equal(a.run('state.filterCache.size'),0);
 a.el('rateUsesSamples').checked=true;a.run('applyManualRate()');assert.equal(a.run('state.axis.duration'),.002);
 a.el('rate').value='500';a.run('updateRateStatus()');assert.match(a.el('rateStatus').textContent,/미적용/);assert.equal(a.run('state.axis.filterRate'),1000);
});
