const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const src=fs.readFileSync(__dirname+'/../cc-broadcast.js','utf8');
function run(configured) {
 let subscriptions=0, timers=0, players=0, handler;
 const writes=[];
 const ref={on:(event,fn)=>{subscriptions++;handler=fn;},set:value=>writes.push(value),once:()=>Promise.resolve({val:()=>null})};
 const page={STATION_CONFIG:{streamUrl:configured?'https://stream.cybercrowdradio.com/stream':''},CCStartRadio:()=>{},firebase:{database:()=>({ref:()=>ref})}};
 const document={readyState:'complete',getElementById:()=>null};
 function Audio(){players++;this.addEventListener=()=>{};this.pause=()=>{};this.load=()=>{};}
 vm.runInNewContext(src,{window:page,document,Audio,setInterval:()=>{timers++;},clearInterval(){},setTimeout(){},Date,console});
 page.CCBroadcast.setNowPlaying('track-id','Test','Test');
 if(handler)handler({val:()=>({trackUrl:'track-id',title:'Test',startedAt:Date.now()})});
 return {subscriptions,timers,players,writes};
}
const live=run(true);
assert.deepEqual([live.subscriptions,live.timers,live.players,live.writes.length],[0,0,0,1],'Configured DigitalOcean receiver prevents duplicate Firebase Audio and timer; publishing remains available');
const legacy=run(false);
assert.deepEqual([legacy.subscriptions,legacy.timers,legacy.players,legacy.writes.length],[1,1,1,1],'Preserve existing fallback when no live receiver is configured');
console.log('PASS: only DigitalOcean receiver owns configured live playback; no duplicate Firebase audio, timers or title override.');
