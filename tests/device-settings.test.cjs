const test=require('node:test'),assert=require('node:assert/strict'),Core=require('../core');
test('ADS1299 register exports decode all supported sample rates and reject incompatible settings',()=>{
 const text=n=>`ADC Register Settings\nID\t0x00\t0x3E\nCONFIG1\t0x01\t0x${(0x90+n).toString(16)}\t1\t0`;
 for(const [n,rate] of [16000,8000,4000,2000,1000,500,250].entries())assert.equal(Core.deviceSettings(text(n)).rate,rate);
 assert.throws(()=>Core.deviceSettings(text(7)),/지원하지/);
 assert.throws(()=>Core.deviceSettings(text(5).replace('0x3E','0x12')),/ADS1299/);
 assert.throws(()=>Core.deviceSettings('Volts Data\nCH1\n1'),/CONFIG1/);
});
