const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/cc-surround-receiver.js','utf8');
function fixture({native=false,supported=true}={}){
  const source={karaokeBranch:true},listeners={},instances=[];
  const audio={_ccEqSource:source,src:'',plays:0,load(){},canPlayType(){return native?'probably':'';},
    addEventListener(n,fn){(listeners[n]??=new Set()).add(fn);},
    removeEventListener(n,fn){listeners[n]?.delete(fn);},
    emit(n){for(const fn of [...(listeners[n]||[])])fn();},
    play(){this.plays++;this.emit('play');return Promise.resolve();}};
  class Hls {static Events={ERROR:'error'};static isSupported(){return supported;}
    constructor(){this.callbacks={};instances.push(this);}on(n,fn){this.callbacks[n]=fn;}
    loadSource(url){this.url=url;}attachMedia(a){this.audio=a;}destroy(){this.destroyed=true;}}
  const window={Hls,CCPlayerAudio:audio};vm.runInNewContext(code,{window});
  const config={surroundForStreamUrl:'https://station/stream',surroundUrl:'https://station/surround/surround.m3u8'};
  return {audio,window,instances,source,config,attach:()=>window.CCSurroundReceiver.attach(audio,config.surroundForStreamUrl,config)};
}
let f=fixture();assert.equal(f.attach(),'media-source-hls');
assert.equal(f.instances[0].audio,f.audio);assert.equal(f.audio._ccEqSource,f.source);
assert.equal(f.window.CCPlayerAudio,f.audio,'retain karaoke audio identity');
f.audio.play();f.instances[0].callbacks.error(null,{fatal:true});
assert.equal(f.audio.src,f.config.surroundForStreamUrl);assert.equal(f.audio.plays,2);
f=fixture();f.attach();f.audio.play();f.audio.emit('pause');
f.instances[0].callbacks.error(null,{fatal:true});assert.equal(f.audio.plays,1,'pause survives fallback');
f=fixture({native:true});assert.equal(f.attach(),'native-hls');f.audio.emit('error');assert.equal(f.audio.src,f.config.surroundForStreamUrl);
f=fixture({supported:false});assert.equal(f.attach(),'stream');assert.equal(f.audio.plays,0);
f=fixture();f.config.surroundUrl='';assert.equal(f.attach(),'stream');assert.equal(f.instances.length,0);
f=fixture();f.window.CCSurroundReceiver.attach(f.audio,'https://studio/custom',f.config);
assert.equal(f.audio.src,'https://studio/custom');assert.equal(f.instances.length,0,'retain studio override');
console.log('PASS surround receiver: same player/analysis source, HLS, fallback, pause, disabled setting and studio override');
