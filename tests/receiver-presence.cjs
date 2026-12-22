const assert = require('node:assert/strict');
const vm = require('node:vm');
const read = name => require('node:fs').readFileSync(__dirname+'/../'+name,'utf8');
const emit = (target,type) => target.dispatchEvent(new Event(type));
const flush = () => new Promise(resolve => setImmediate(resolve));

async function presence(){
  let connect, heartbeat, snapshot;
  const calls=[], registrations=[];
  const page = Object.assign(new EventTarget(),{CC_FIREBASE_CONFIG:{apiKey:'mock'}});
  const label={};
  const ref={
    onDisconnect:()=>({remove:()=>new Promise(resolve=>registrations.push(resolve))}),
    set:async data=>calls.push(data.stageName),
    remove:async()=>calls.push('removed')
  };
  const db={ref:path=>path==='presence'?
    {child:()=>ref,on:(_,fn)=>snapshot=fn}:
    {on:(_,fn)=>connect=v=>fn({val:()=>v})}};
  vm.runInNewContext(read('cc-presence.js'),{
    window:page,document:{getElementById:()=>label,querySelectorAll:()=>[]},
    firebase:{apps:[{}],database:()=>db},setTimeout:fn=>fn(),setInterval:fn=>heartbeat=fn
  });
  connect(true); connect(false); connect(true);
  registrations.shift()(); await flush();
  assert.deepEqual(calls,[]);
  registrations.shift()(); await flush();
  assert.deepEqual(calls,['guest']);
  emit(page,'pagehide');heartbeat();
  assert.deepEqual(calls,['guest','removed']);
  emit(page,'pageshow');registrations.shift()();await flush();
  assert.deepEqual(calls,['guest','removed','guest']);
  snapshot([{val:()=>({t:Date.now()})},{val:()=>({t:Date.now()-100000})}]);
  assert.equal(label.textContent,'1');
}

async function receiver(){
  const page=new EventTarget(),document=new EventTarget(), timers=new Map();
  let now=0, loads=0, plays=0, changes=0, retries=0;
  document.addEventListener('cc-station-source-change',()=>changes++);
  Object.assign(page,{document,Event,performance:{now:()=>now},
    setInterval:(fn,ms)=>{timers.set(fn,ms);return fn},clearInterval:fn=>timers.delete(fn)});
  const player=Object.assign(new EventTarget(),{
    paused:true,currentTime:0,canPlayType:()=>true,
    load(){loads++;this.error=null;this.paused=true;},
    async play(){plays++;this.paused=false;emit(this,'play');emit(this,'playing')},
    pause(){this.paused=true;emit(this,'pause')}
  });
  const cfg={surroundForStreamUrl:'/live',surroundUrl:'/live.m3u8'};
  const ctx=vm.createContext({window:page,document,player,Event,AbortController,
    navigator:{onLine:true},cfg,setLive(){},performance:page.performance,
    setTimeout(){retries++},clearTimeout(){},setInterval:page.setInterval,clearInterval:page.clearInterval});
  vm.runInContext(read('cc-surround-receiver.js'),ctx);
  page.CCSurroundReceiver.attach(player,'/live',cfg);
  const src=read('app.js');
  const control=vm.runInContext(src.slice(src.indexOf('  function liveReceiver'),src.indexOf('  async function toggleRadio'))+';liveReceiver(player,"/live")',ctx);
  await control.start();
  for(now=1000;now<=20000;now+=1000){
    for(const [fn,ms] of timers) if(now%ms===0)fn();
  }
  assert.equal(player.src,'/live');
  assert.deepEqual([plays,loads,changes,retries],[2,1,1,0]);
  control.pause();emit(page,'online');control.dispose();
  assert.equal(plays,2);assert.equal(timers.size,0);
}
presence().then(receiver).then(()=>console.log('PASS Firebase lifecycle, stale heartbeat exclusion and combined HLS/stereo timers'));
