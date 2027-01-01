const assert = require('node:assert/strict');
const vm = require('node:vm');
const read = name => require('node:fs').readFileSync(__dirname+'/../'+name,'utf8');
const emit = (target,type) => target.dispatchEvent(new Event(type));
const flush = () => new Promise(resolve => setImmediate(resolve));

async function presence(){
  let connect, heartbeat, snapshot, countSubscriptions=0;
  const calls=[], registrations=[];
  const page = Object.assign(new EventTarget(),{CC_FIREBASE_CONFIG:{apiKey:'mock'}});
  const label={};
  const doc=Object.assign(new EventTarget(),{readyState:'complete',getElementById:()=>label,querySelectorAll:()=>[]});
  const audio=Object.assign(new EventTarget(),{paused:true,ended:false,readyState:0,muted:false});
  page.CCPlayerAudio=audio;
  const ref={
    onDisconnect:()=>({remove:()=>new Promise(resolve=>registrations.push(resolve))}),
    set:async data=>calls.push(data.stageName),
    remove:async()=>calls.push('removed')
  };
  const db={ref:path=>path==='presence'?
    {child:()=>ref,on:(_,fn)=>{snapshot=fn;countSubscriptions++}}:
    {on:(_,fn)=>connect=v=>fn({val:()=>v})}};
  const env={window:page,document:doc,firebase:{apps:[{}],database:()=>db},setTimeout:fn=>fn(),setInterval:fn=>heartbeat=fn};
  vm.runInNewContext(read('cc-presence.js'),env);
  vm.runInNewContext(read('cc-presence.js'),env);
  assert.equal(countSubscriptions,1,'duplicate script cannot add a count subscription');
  connect(true);heartbeat();
  assert.deepEqual(calls,[],'landing page is not a listener');
  assert.equal(registrations.length,0);
  emit(audio,'playing');await flush();
  assert.equal(registrations.length,0,'no listener without a human start');
  emit(doc,'cc-station-entered');
  assert.equal(registrations.length,0,'ENTER without playback is not a listener');
  audio.paused=false;audio.readyState=3;emit(audio,'playing');
  connect(false);connect(true);
  registrations.shift()(); await flush();
  assert.deepEqual(calls,[]);
  registrations.shift()(); await flush();
  assert.deepEqual(calls,['guest']);
  page.CCAccount={verified:true,stageName:'CYBERCROWD'};
  page.CCPresence.init();
  assert.deepEqual(calls,['guest','CYBERCROWD'],'sign-in changes existing presence only');
  assert.equal(registrations.length,0);
  audio.muted=true;heartbeat();
  assert.equal(calls.at(-1),'CYBERCROWD','mute must retain the listener');
  emit(page,'pagehide');heartbeat();
  assert.equal(calls.at(-1),'removed');
  emit(page,'pageshow');registrations.shift()();await flush();
  assert.equal(calls.at(-1),'CYBERCROWD');
  const now=Date.now();
  const data={};
  for(let i=0;i<7;i++)data['conn'+i]={t:now,v:2,stageName:i===2?'cybercrowd':'CYBERCROWD',hasAccount:1};
  data.second={t:now,v:2,stageName:'Another',hasAccount:1};
  data.guest1={t:now,v:2,stageName:'guest',hasAccount:0};
  data.guest2={t:now,v:2,stageName:'guest',hasAccount:0};
  data.stale={t:now-100000,v:2,stageName:'Old',hasAccount:1};
  data.future={t:now+100000,v:2,stageName:'Invalid',hasAccount:1};
  snapshot({val:()=>data});
  assert.equal(label.textContent,'4','seven owner connections count as one; other account plus two guests');
  assert.deepEqual(Array.from(page.CCPresence.activeListeners(data,now),x=>x.name),['CYBERCROWD','Another','Guest','Guest']);
  // One remaining tab preserves the account; removing the last eliminates it.
  for(let i=0;i<6;i++)delete data['conn'+i];
  snapshot({val:()=>data});
  assert.equal(label.textContent,'4');
  delete data.conn6;
  snapshot({val:()=>data});
  assert.equal(label.textContent,'3');
  // The roster uses exactly the same grouping and does not append duplicates.
  const roster={children:[],appendChild(el){this.children.push(el)},removeChild(el){this.children.splice(this.children.indexOf(el),1)}};
  const welcomeDoc={readyState:'loading',head:{appendChild(){}},getElementById:id=>id==='ccWelcomeRoster'?roster:id==='ccWelcomeArea'||id==='ccWelcomeStyle'?{}:null,addEventListener(){},createElement(){const a=new Map();return {textContent:'',className:'',setAttribute:(k,v)=>a.set(k,v),getAttribute:k=>a.get(k)}}};
  vm.runInNewContext(read('cc-welcome-window.js'),{window:page,document:welcomeDoc,setTimeout(){},setInterval(){}});
  const duplicates={}; for(let i=0;i<7;i++)duplicates[i]={t:now,v:2,stageName:'CYBERCROWD',hasAccount:1};
  page.CCWelcomeWindow.render(duplicates);
  page.CCWelcomeWindow.render(duplicates);
  assert.deepEqual(roster.children.map(r=>r.textContent),['CYBERCROWD']);
  page.CCWelcomeWindow.render({});
  assert.equal(roster.children.length,0);
  console.log('PASS: no pre-ENTER presence, one per receiver, seven account connections count once, guests separate, mute preserves listener and roster deduplicates.');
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
