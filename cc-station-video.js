/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: cc-station-video.js
Movements: Unlock station videos through verified Watch access before fetching private media.
Purpose: Follow the actual listener audio timeline; never add a second soundtrack.
Does NOT: Change the R2 audio rotation, publish videos, or transmit camera feeds.
*/
(()=>{
"use strict";
const panel=document.getElementById("stationMusicVideo"),video=document.getElementById("stationMusicVideoPlayer"),title=document.getElementById("stationMusicVideoTitle");
if(!panel||!video||!title)return;
let records={},mapping={},worker=null,player=null,source=null,analyser=null,bins=[],spectrum,history=[],epoch=0,busy=false,locked=null,lastSearch=-Infinity,current=null,disabled=true;
const edges=[100,160,250,400,630,1000,1600,2600,4000,6300];
edges[7]=2500;
function hide(){if(current){video.pause();video.removeAttribute("src");video.load();current=null;}panel.hidden=true;}
function reset(){if(source&&analyser)try{source.disconnect(analyser);}catch(_){}source=analyser=null;history=[];locked=null;epoch++;lastSearch=-Infinity;hide();}
function sample(p){
 const input=p._ccEqSource;if(!input||input.context.state!=="running")return null;
 if(source!==input){reset();source=input;analyser=input.context.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=0;bins=edges.map(h=>Math.ceil(h*analyser.fftSize/input.context.sampleRate));spectrum=new Float32Array(analyser.frequencyBinCount);input.connect(analyser);}
 analyser.getFloatFrequencyData(spectrum);
 const levels=bins.slice(1).map((end,i)=>{let peak=-Infinity;for(let j=bins[i];j<Math.min(end,spectrum.length);j++)peak=Math.max(peak,spectrum[j]);return peak;});
 const peak=Math.max(...levels);return peak>-85?levels.map(v=>Math.max(-63,v-peak)):null;
}
function tick(){
 const p=window.CCPlayerAudio;
 if(disabled||!p||p.paused||p.readyState<2){if(source||current)reset();return;}
 if(player!==p){reset();player=p;}
 const time=p.currentTime,levels=sample(p);
 if(!levels){history=[];locked=null;epoch++;hide();return;}
 const prev=history.at(-1);
 if(prev&&(time<=prev.time||time-prev.time>.7)){history=[];locked=null;epoch++;lastSearch=-Infinity;hide();}
 history.push({time,levels});if(history.length>16)history.shift();
 if(history.length>=12&&!busy&&time-lastSearch>=.8){busy=true;lastSearch=time;worker.postMessage({samples:history,epoch});}
 if(!locked||time-locked.time>2){hide();return;}
 const item=mapping[locked.key];
 if(!item){hide();return;}
 const pos=locked.frame*2756/44100+time-locked.time;
 if(current!==locked.key){current=locked.key;video.muted=true;video.src=item.url;title.textContent=item.title;panel.hidden=false;}
 if(video.readyState>=1){if(pos>=video.duration){hide();return;}if(Math.abs(video.currentTime-pos)>.65)try{video.currentTime=pos;}catch(_){}if(video.paused)video.play().catch(()=>{});}
}
const enable=document.getElementById("stationMusicVideoEnable"),notice=document.getElementById("stationWatchStatus");
let renew=null, generation=0, timer=null;
const note=text=>{if(notice)notice.textContent=text;};
const token=()=>{try{return localStorage.getItem("ccr-session");}catch{return null;}};
function stop(message=""){
  generation++;disabled=true;clearTimeout(renew);clearInterval(timer);reset();
  if(worker){worker.terminate();worker=null;}
  busy=false;mapping={};if(enable){enable.hidden=false;enable.disabled=false;}
  note(message);
}
async function grant(session){
  if(!session)throw Error("Sign in at the station to watch.");
  const r=await fetch("/watch/session",{method:"POST",cache:"no-store",headers:{Authorization:"Bearer "+session}});
  const data=await r.json();
  if(!r.ok||!data.active)throw Error(data.error||"Watch is unavailable.");
}
function refresh(session,id){
  renew=setTimeout(async()=>{
    if(id!==generation)return;
    try{
      if(token()!==session)throw Error("The account changed. Open Watch again.");
      await grant(session);if(id===generation)refresh(session,id);
    }catch(e){if(id===generation)stop(e.message);}
  },90000);
}
video.addEventListener("error",()=>{if(!disabled)stop("Video stopped. Tap Watch to try again; radio audio is still playing.");});
document.getElementById("stationMusicVideoClose").addEventListener("click",()=>stop());
window.addEventListener("storage",e=>{if(e.key==="ccr-session"||e.key===null){stop("Account changed. Open Watch again.");fetch("/watch/session",{method:"DELETE"}).catch(()=>{});}});
window.addEventListener("pagehide",()=>stop());
if(enable)enable.addEventListener("click",async()=>{
 if(enable.disabled)return;enable.disabled=true;
 const id=++generation,session=token();
 try{
 await grant(session);
 if(id!==generation||token()!==session)return;
 const response=await fetch("/watch/catalog",{cache:"no-store"});if(!response.ok)throw Error("Watch catalog unavailable.");
 const list=await response.json();if(!Array.isArray(list)||!list.length)throw Error("No station videos are available yet.");
 const r=await fetch("/station-captions.json",{cache:"no-cache"});if(!r.ok)throw Error("Video sync is unavailable.");records=await r.json();
 if(id!==generation||token()!==session)return;
 for(const item of list){if(records[item.key]?.fingerprint&&records[item.key].revision===item.revision){const u=new URL(item.url,location.origin);if(u.origin===location.origin)mapping[item.key]={url:u.href,title:item.title};}}
 if(!Object.keys(mapping).length)throw Error("No synced station videos are available yet.");
 // Include all known recordings so a non-video track is not mistaken for a video track.
 const known=Object.fromEntries(Object.entries(records).filter(([,v])=>v.fingerprint).map(([k,v])=>[k,{fingerprint:v.fingerprint}]));
 worker=new Worker("/cc-caption-match.js");worker.onmessage=({data})=>{busy=false;if(data.epoch===epoch)locked=data.match;};
 worker.onerror=()=>stop("Video sync stopped. Radio audio is still playing.");
 worker.postMessage({records:known});
 disabled=false;enable.hidden=true;note("Watch is on. Video appears when a matching track plays.");
 timer=setInterval(tick,250);refresh(session,id);
 }catch(e){if(id===generation)stop(e.message||"Watch is unavailable.");}
 finally{if(id===generation)enable.disabled=false;}
});
})();
