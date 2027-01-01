// Run with node tests/live-recovery.cjs. No network or real-time waits.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync(__dirname + '/../app.js', 'utf8');
const body = app.slice(app.indexOf('  function liveReceiver'), app.indexOf('  async function toggleRadio'));
const window = new EventTarget(), document = new EventTarget(), actions = {};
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
