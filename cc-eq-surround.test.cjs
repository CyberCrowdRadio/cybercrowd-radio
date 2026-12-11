const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const script=fs.readFileSync(__dirname+'/cc-eq-engine.js','utf8');
for(const maximum of [2,6,8]){
  let ctx,source,created=0;
  function node(){return {gain:{value:0},frequency:{value:0},Q:{value:0},connect(){},disconnect(){}};}
  class AudioContext {
    constructor(){ctx=this;this.destination={maxChannelCount:maximum,channelCount:2};this.currentTime=0;}
    createMediaElementSource(){created++;source=node();return source;}
    createBiquadFilter(){return node();}createGain(){return node();}resume(){return Promise.resolve();}
  }
  const window={AudioContext};vm.runInNewContext(script,{window});
  const audio={};assert(window.CCEQEngine.attach(audio));
  const karaokeSource=audio._ccEqSource;
  assert.equal(ctx.destination.channelCount,maximum>=6?6:2);
  assert(window.CCEQEngine.attach(audio));assert.equal(created,1);
  assert.equal(audio._ccEqSource,karaokeSource,'reuse the karaoke analysis source');
  assert.equal(window.CCEQEngine.audioContext(),ctx);
  window.CCEQEngine.setBand(0,4);window.CCEQEngine.setVolume(.5);window.CCEQEngine.reset();
  assert.equal(audio._ccEqSource,karaokeSource);
}
console.log('PASS EQ: six-channel destination where supported; same player source/context and existing controls');
