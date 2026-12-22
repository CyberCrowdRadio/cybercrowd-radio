// Run with node tests/live-recovery.cjs. No network or real-time waits.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync(__dirname + '/../app.js', 'utf8');
const body = app.slice(app.indexOf('  function liveReceiver'), app.indexOf('  async function toggleRadio'));
const window = new EventTarget(), document = new EventTarget(), actions = {};
const navigator = { onLine: true, mediaSession: { setActionHandler(k,v){ actions[k]=v; } } };
let now = 0, watch, timer, loads = 0, plays = 0, resumes = 0, live;
const context = Object.assign(new EventTarget(), {
  state: 'running', async resume(){ resumes++; this.state = 'running'; }
});
const p = Object.assign(new EventTarget(), {
  paused:true, currentTime:0, _ccEqSource:{context},
  load(){ loads++; this.error = null; this.ended = false; },
  async play(){ plays++; this.paused = false; emit(this,'playing'); },
  pause(){ if(!this.paused){ this.paused = true; emit(this,'pause'); } }
});
function emit(target,name){ target.dispatchEvent(new Event(name)); }
const controller = vm.runInNewContext(body+';liveReceiver(p,"/stream")',{
  p, window, document, navigator, AbortController, Event, queueMicrotask, performance:{now:()=>now},
  setLive:v=>live=v, setInterval:f=>watch=f, clearInterval:()=>watch=null,
  setTimeout:f=>timer=f, clearTimeout:()=>timer=null
});
function advance(seconds){
  for(let i=0;i<seconds;i+=5){ now+=5000; p.currentTime+=5; watch(); }
}
controller.start();
controller.start();
document.hidden=true;
emit(document,'visibilitychange');
advance(8*3600);
assert.equal(plays,1);
assert.equal(loads,0);
assert.equal(live,true);
context.state='suspended';
emit(context,'statechange');
assert.equal(resumes,1);
now+=21000;
watch();
assert.ok(timer);
timer();
assert.equal(loads,1);
p.ended=true;
p.pause();
emit(p,'ended');
timer();
assert.equal(loads,2);
navigator.onLine=false;
p.error={code:2};
emit(p,'error');
timer();
assert.equal(loads,2);
navigator.onLine=true;
emit(window,'online');
assert.equal(loads,3);
emit(p,'error');
actions.pause();
emit(window,'online');
emit(document,'resume');
assert.equal(timer,null);
assert.equal(watch,null);
assert.equal(live,false);
actions.play();
p.pause();
assert.equal(controller.active(),false);
actions.play();
controller.dispose();
assert.equal(actions.play,null);
assert.equal(watch,null);
console.log('PASS: simulated 8 hours, EQ resume, stall, EOF, offline, pause, disposal');
