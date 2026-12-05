/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: cc-station-video.js
Movements: Add automatic music-video display using existing audio recognition.
Purpose: Follow the actual listener audio timeline; never add a second soundtrack.
Does NOT: Change the R2 audio rotation, publish videos, or transmit camera feeds.
*/
(()=>{
"use strict";
const panel=document.getElementById("stationMusicVideo"),video=document.getElementById("stationMusicVideoPlayer"),title=document.getElementById("stationMusicVideoTitle");
if(!panel||!video||!title)return;
let records={},mapping={},worker=null,player=null,source=null,analyser=null,bins=[],spectrum,history=[],epoch=0,busy=false,locked=null,lastSearch=-Infinity,current=null,disabled=false;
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
video.addEventListener("error",()=>{hide();disabled=true;});
document.getElementById("stationMusicVideoClose").addEventListener("click",()=>{disabled=true;reset();document.getElementById("stationMusicVideoEnable").hidden=false;});
document.getElementById("stationMusicVideoEnable").addEventListener("click",()=>{disabled=false;document.getElementById("stationMusicVideoEnable").hidden=true;});
(async()=>{
 try{
 const response=await fetch("/station-video-catalog",{cache:"no-cache"});if(!response.ok)return;
 const list=await response.json();if(!Array.isArray(list)||!list.length)return;
 const r=await fetch("/station-captions.json",{cache:"no-cache"});if(!r.ok)return;records=await r.json();
 for(const item of list){if(records[item.key]?.fingerprint&&records[item.key].revision===item.revision){const u=new URL(item.url,location.origin);if(u.origin===location.origin)mapping[item.key]={url:u.href,title:item.title};}}
 if(!Object.keys(mapping).length)return;
 // Include all known recordings so a non-video track is not mistaken for a video track.
 const known=Object.fromEntries(Object.entries(records).filter(([,v])=>v.fingerprint).map(([k,v])=>[k,{fingerprint:v.fingerprint}]));
 worker=new Worker("/cc-caption-match.js");worker.onmessage=({data})=>{busy=false;if(data.epoch===epoch)locked=data.match;};worker.onerror=()=>{disabled=true;reset();};worker.postMessage({records:known});const timer=setInterval(tick,250);window.addEventListener("pagehide",()=>{clearInterval(timer);worker.terminate();reset();},{once:true});
 }catch(_){hide();}
})();
})();
