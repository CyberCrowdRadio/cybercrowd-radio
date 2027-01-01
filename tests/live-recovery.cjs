// Run with node tests/live-recovery.cjs. No network or real-time waits.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync(__dirname + '/../app.js', 'utf8');
const body = app.slice(app.indexOf('  function liveReceiver'), app.indexOf('  async function toggleRadio'));
const window = new EventTarget(), document = new EventTarget(), actions = {};
const entryResume = {hidden:false};
document.getElementById = id => id === "entryResume" ? entryResume : null;
const navigator = { onLine: true, mediaSession: { setActionHandler(k,v){ actions[k]=v; } } };
let now = 0, watch, timer, loads = 0, plays = 0, resumes = 0, live, nextError;
const context = Object.assign(new EventTarget(), {
  state: 'running', async resume(){ resumes++; this.state = 'running'; }
});
const p = Object.assign(new EventTarget(), {
  paused:true, currentTime:0, readyState:4, muted:false, _ccEqSource:{context},
  load(){ loads++; this.error = null; this.ended = false; },
  async play(){ plays++; if(nextError){ const name=nextError; nextError=null; throw Object.assign(new Error(name),{name}); } this.paused = false; emit(this,'playing'); },
  pause(){ if(!this.paused){ this.paused = true; emit(this,'pause'); } }
});
function emit(target,name){ target.dispatchEvent(new Event(name)); }
const controller = vm.runInNewContext(body+';liveReceiver(p,"/stream")',{
  p, window, document, navigator, AbortController, Event, queueMicrotask, performance:{now:()=>now},
  setLive:v=>live=v, say:()=>{}, setInterval:f=>watch=f, clearInterval:()=>watch=null,
  setTimeout:f=>timer=f, clearTimeout:()=>timer=null
});
function advance(seconds){
  for(let i=0;i<seconds;i+=5){ now+=5000; p.currentTime+=5; watch(); }
}
async function settle(){ await Promise.resolve(); await Promise.resolve(); }
async function main(){
  controller.start();
  controller.start();
  await settle();
  document.hidden=true;
  emit(document,'visibilitychange');
  advance(8*3600);
  assert.equal(plays,1);
  assert.equal(loads,0);
  assert.equal(live,true);
  controller.toggleMute();
  assert.equal(p.muted,true);
  advance(60);
  assert.equal(plays,1);
  assert.equal(loads,0);
  assert.equal(p.paused,false);
  controller.toggleMute();
  assert.equal(p.muted,false);
  context.state='suspended';
  emit(context,'statechange');
  await settle();
  assert.equal(resumes,1);
  now+=21000;
  watch();
  assert.ok(timer);
  timer();
  await settle();
  assert.equal(loads,1);
  p.ended=true;
  p.pause();
  emit(p,'ended');
  timer();
  await settle();
  assert.equal(loads,2);
  navigator.onLine=false;
  p.error={code:2};
  emit(p,'error');
  timer();
  assert.equal(loads,2);
  navigator.onLine=true;
  emit(window,'online');
  await settle();
  assert.equal(loads,3);
  // An unsolicited pause must not lose the listener's permission.
  p.pause();
  assert.equal(controller.active(),true);
  assert.ok(timer);
  timer();
  await settle();
  assert.equal(loads,4);
  assert.equal(p.paused,false);
  // A temporarily interrupted play request must reconnect, not stop.
  p.pause();
  nextError='AbortError';
  timer();
  await settle();
  assert.equal(controller.active(),true);
  assert.ok(timer);
  timer();
  await settle();
  assert.equal(loads,6);
  assert.equal(p.paused,false);
  // Lack of decoded audio / stalled clock triggers the watchdog.
  p.readyState=1;
  now+=21000;
  watch();
  assert.ok(timer);
  p.readyState=4;
  timer();
  await settle();
  assert.equal(loads,7);
  // Media session pause is a local mute; it never disconnects.
  actions.pause();
  assert.equal(p.muted,true);
  assert.equal(p.paused,false);
  assert.equal(controller.active(),true);
  actions.play();
  assert.equal(p.muted,false);
  assert.equal(entryResume.hidden,true);
  p.pause();
  nextError='NotAllowedError';
  timer();
  await settle();
  assert.equal(controller.active(),false);
  assert.equal(entryResume.hidden,false,'refused playback leaves a listener action on the email curtain');
  controller.start();
  await settle();
  assert.equal(p.paused,false);
  assert.equal(entryResume.hidden,true,'successful playback hides recovery control');
  controller.dispose();
  assert.equal(actions.play,null);
  assert.equal(watch,null);
  assert.equal(timer,null);
  assert.equal(p.paused,true);
  console.log('PASS: eight-hour simulated stream, user mute, stall, EOF, offline, unexpected pause, AbortError, rejoin, disposal');
}
main().catch(e=>{ console.error(e); process.exitCode=1; });

/* The normal AI DJ button must restore the DigitalOcean receiver, not
   start the old independent browser DJ alongside the live broadcast. */
const switchBody = app.slice(app.indexOf('  function switchMode(mode)'), app.indexOf('  if (modeAIDJ) modeAIDJ.addEventListener'));
function checkMode({previous='straight', stream='/stream', active=false, playing=true, localDJ=true, next='aidj'}) {
  const calls = [];
  const ctx = {
    bcastMode: previous, stationStreamUrl: stream, receiverControl:{active:()=>active},
    playing, stopAllModes:()=>calls.push('stop'),
    setLive:v=>calls.push('live:'+v), setModeButtons:v=>calls.push('mode:'+v),
    startRadio:()=>calls.push('server'),
    window:localDJ?{CCRadioDJ:{start:()=>calls.push('browser')}}:{},
    nowPlaying:{}, playStraight:()=>calls.push('straight')
  };
  vm.runInNewContext(switchBody+';switchMode('+JSON.stringify(next)+')',ctx);
  return calls;
}
assert.deepEqual(checkMode({}), ['stop','live:false','mode:aidj','server']);
assert.deepEqual(checkMode({previous:'live',localDJ:false}), ['stop','live:false','mode:aidj','server']);
assert.deepEqual(checkMode({previous:'aidj',active:true}), []);
assert.deepEqual(checkMode({stream:''}), ['stop','live:false','mode:aidj','browser','live:true']);
assert.deepEqual(checkMode({playing:false}), ['stop','live:false','mode:aidj']);
assert.deepEqual(checkMode({next:'straight'}), ['stop','live:false','mode:straight','live:true','straight']);
console.log('PASS: normal AI DJ restores the DigitalOcean receiver, preserves mode controls, and never starts the browser DJ when the broadcast is configured');

/* Regression: Android can allow native media while Web Audio stays suspended.
   Do not attach the source until Web Audio actually runs. */
async function silentStart(){
  const device = Object.assign(new EventTarget(), {
    state:'suspended', resumeCalls:0, resume(){this.resumeCalls++; return new Promise(()=>{});}
  });
  const player = Object.assign(new EventTarget(), {
    paused:true, muted:false, volume:1, currentTime:0, readyState:4, plays:0,
    async play(){this.plays++; this.paused=false; emit(this,'playing');},
    pause(){this.paused=true;}
  });
  const vol = Object.assign(new EventTarget(),{value:80});
  let attaches=0, eqVolume;
  const w = Object.assign(new EventTarget(),{
    CCEQRail:{attachTo(el){attaches++; el._ccEqSource={context:device}; return true;}},
    CCEQEngine:{setVolume(v){eqVolume=v;}}
  });
  const c = vm.runInNewContext(body+';liveReceiver(player,"/stream",device)',{
    player, device, vol, window:w, document:new EventTarget(), navigator:{onLine:true},
    AbortController, Event, queueMicrotask, performance:{now:()=>0},
    setLive(){}, say(){}, setInterval:()=>1, clearInterval(){}, setTimeout:()=>1, clearTimeout(){}
  });
  c.start();
  await settle();
  assert.equal(player.plays,1);
  assert.equal(attaches,0,'Do not route to a suspended AudioContext');
  assert.equal(player.volume,0.8,'native audio should retain listener volume');
  assert.equal(player.paused,false);
  vol.value=50;
  emit(vol,'input');
  assert.equal(player.volume,0.5);
  device.state='running';
  emit(device,'statechange');
  assert.equal(attaches,1,'attach to the same player after context runs');
  assert.equal(player.volume,1);
  assert.equal(eqVolume,0.5);
  assert.equal(player.plays,1,'no second transport start');
  c.toggleMute();
  assert.equal(player.muted,true);
  assert.equal(player.paused,false);
  c.toggleMute();
  assert.equal(player.muted,false);
  device.state='suspended';
  emit(device,'statechange');
  const calls=device.resumeCalls;
  c.toggleMute();
  assert.equal(device.resumeCalls,calls+1,'listener tap retries pending EQ resume');
  assert.equal(player.muted,false,'a silent context must not turn into muted audio');
  c.dispose();
  console.log('PASS: native output while suspended, one-player EQ handoff, preserved listener mute and resume');
}
silentStart().catch(e=>{console.error(e);process.exitCode=1;});


/* Entry uses the same live Audio object. Catch the actual eager attachment,
   not just a timing error in the controller. */
async function entryWithLockedEQ(){
  const device=Object.assign(new EventTarget(),{state:'suspended',resume(){return new Promise(()=>{});}});
  const vol=Object.assign(new EventTarget(),{value:80});
  let attached=0, player;
  class Audio extends EventTarget {
    constructor(){super();player=this;this.paused=true;this.volume=1;this.readyState=4;this.currentTime=0;this.dataset={};}
    setAttribute(){}
    async play(){this.paused=false;emit(this,'playing');}
    pause(){this.paused=true;}
  }
  const w=Object.assign(new EventTarget(),{
    CCEQEngine:{prepareOutput(){return device;},setVolume(){}},
    CCEQRail:{attachTo(el){attached++;el._ccEqSource={context:device};return true;}}
  });
  const entry=app.slice(app.indexOf('  function liveReceiver'),app.indexOf('  function startRadio'));
  const c={Audio, window:w, document:new EventTarget(), navigator:{onLine:true}, vol,
    AbortController, Event, queueMicrotask, performance:{now:()=>0},
    audio:null, receiverControl:null, stationStreamUrl:'/stream', cfg:{}, setLive(){}, say(){},
    setInterval:()=>1,clearInterval(){},setTimeout:()=>1,clearTimeout(){}};
  await vm.runInNewContext(entry+';toggleRadio(true)',c);
  assert.equal(player.paused,false);
  assert.equal(attached,0,'ENTER must not bind the only player to a locked audio context');
  assert.equal(player._ccEqSource,undefined);
  device.state='running';
  emit(device,'statechange');
  assert.equal(attached,1);
  assert.equal(w.CCPlayerAudio,player);
  c.receiverControl.dispose();
  console.log('PASS: ENTER keeps the DigitalOcean player audible before EQ unlock');
}
entryWithLockedEQ().catch(e=>{console.error(e);process.exitCode=1;});

/* A connected but silent EQ is not success. Native recovery is one-way and
   must not happen for actual music, listener mute, or a short quiet break. */
async function checkSilentRecovery(){
  const device=Object.assign(new EventTarget(),{state:'running'});
  const player=Object.assign(new EventTarget(),{
    paused:true, muted:false, currentTime:0, readyState:4,
    _ccEqSource:{context:device}, async play(){this.paused=false;emit(this,'playing');},
    pause(){this.paused=true;}
  });
  const vol=Object.assign(new EventTarget(),{value:80});
  let clock=0, tick, recovered=0, sample=0.15;
  const w=Object.assign(new EventTarget(),{CCEQEngine:{outputMeter:()=>({
    fftSize:32,getFloatTimeDomainData(arr){arr.fill(sample);},disconnect(){}
  })}});
  const c=vm.runInNewContext(body+';liveReceiver(player,"/stream",null,recover)',{
    player,window:w,document:new EventTarget(),navigator:{onLine:true},vol,recover:()=>recovered++,
    AbortController,Event,queueMicrotask,performance:{now:()=>clock},
    setLive(){},say(){},setInterval:f=>{tick=f;return 1;},clearInterval(){},
    setTimeout:()=>1,clearTimeout(){}
  });
  c.start();await settle();
  function step(){clock+=5000;player.currentTime+=5;tick();}
  step();step();step();assert.equal(recovered,0);
  sample=0;c.toggleMute();step();step();step();assert.equal(recovered,0);
  c.toggleMute();step();step();assert.equal(recovered,0);
  sample=0.01;step();assert.equal(recovered,0);
  sample=0;vol.value=0;step();step();step();assert.equal(recovered,0);
  vol.value=80;step();step();assert.equal(recovered,0);
  step();assert.equal(recovered,1,'replace only a sustained silent audio graph');
  step();step();assert.equal(recovered,1,'one recovery only');
  c.dispose();
  console.log('PASS: sustained digital silence triggers one native recovery; music, mute, and quiet gaps do not');
}
checkSilentRecovery().catch(e=>{console.error(e);process.exitCode=1;});
async function nativeHandoff(){
  const device=Object.assign(new EventTarget(),{state:'running'});
  const vol=Object.assign(new EventTarget(),{value:80});
  let clock=0, tick, players=[], meterValue=0;
  class Audio extends EventTarget{
    constructor(){super();players.push(this);this.paused=true;this.muted=false;this.currentTime=0;this.readyState=4;this.dataset={};this.volume=1;this.crossOrigin=null;}
    setAttribute(){}
    removeAttribute(n){if(n==='src')this.src='';}
    load(){}
    async play(){assert.equal(players.filter(p=>!p.paused&&p!==this).length,0,'no overlap');this.paused=false;emit(this,'playing');}
    pause(){this.paused=true;}
  }
  const w=Object.assign(new EventTarget(),{
    CCEQEngine:{prepareOutput:()=>device,setVolume(){},outputMeter:()=>({fftSize:32,getFloatTimeDomainData(a){a.fill(meterValue);},disconnect(){}})},
    CCEQRail:{attachTo(el){el._ccEqSource={context:device};return true;},disconnect(){}}
  });
  const entry=app.slice(app.indexOf('  function liveReceiver'),app.indexOf('  function startRadio'));
  const c={Audio,window:w,document:new EventTarget(),navigator:{onLine:true},vol,AbortController,Event,queueMicrotask,
    performance:{now:()=>clock},audio:null,receiverControl:null,stationStreamUrl:'https://stream.cybercrowdradio.com/stream',
    cfg:{},setLive(){},say(){},setInterval:f=>{tick=f;return 1;},clearInterval(){},setTimeout:()=>1,clearTimeout(){}};
  await vm.runInNewContext(entry+';toggleRadio(true)',c);
  const first=players[0];assert.equal(first.crossOrigin,'anonymous');assert.ok(first._ccEqSource);
  for(let i=0;i<3;i++){clock+=5000;first.currentTime+=5;tick();}
  await settle();
  assert.equal(players.length,2,'silent graph is replaced with a native listener');
  const native=players[1];assert.equal(first.paused,true);assert.equal(first.src,'');
  assert.equal(native.crossOrigin,null,'a native listener does not require Web Audio CORS');
  assert.equal(native.src,'https://stream.cybercrowdradio.com/stream');
  assert.equal(native._ccEqSource,undefined);assert.equal(native.paused,false);
  assert.equal(w.CCPlayerAudio,native);assert.equal(native.volume,0.8);
  c.receiverControl.toggleMute();assert.equal(native.muted,true);assert.equal(native.paused,false);
  c.receiverControl.toggleMute();assert.equal(native.muted,false);assert.equal(native.paused,false);
  c.receiverControl.dispose();
  console.log('PASS: single native DigitalOcean player replaces the silent graph and keeps mute-only control');
}
nativeHandoff().catch(e=>{console.error(e);process.exitCode=1;});
