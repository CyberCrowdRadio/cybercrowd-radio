/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: studio-library.js
Movements: Connect device uploads and private channel media retrieval.
Purpose: Let creators manage paired audio and video without R2 knowledge.
Does NOT: Publish or grant access to other creators' recordings.
*/
(()=>{
"use strict";
const el=id=>document.getElementById(id), panel=el("creatorLibrary");if(!panel)return;
const select=el("libraryChannel"),audio=el("libraryAudio"),video=el("libraryVideo"),status=el("libraryStatus"),list=el("libraryList"),upload=el("libraryUpload"),preview=el("libraryPreview");
const token=localStorage.getItem("ccr-session");let epoch=0,objectUrl=null,operation=false;
const say=s=>status.textContent=s;
function clearPreview(){preview.pause();preview.removeAttribute("src");preview.load();preview.hidden=true;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;}
async function api(fields={},method="GET",body){
 if(!token||token!==localStorage.getItem("ccr-session"))throw Error("Sign in again.");
 const query=new URLSearchParams({project:select.value,...fields});
 const response=await fetch("/api/creator-media?"+query,{method,body,headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":body.type}:{})},cache:"no-store"});
 if(!response.ok){const result=await response.json().catch(()=>({}));throw Error(result.error||"Library unavailable.");}
 return response;
}
function button(label,fn){const b=document.createElement("button");b.type="button";b.className="btn btn-secondary";b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){say(e.message);}finally{b.disabled=false;}};return b;}
async function refresh(){
 const n=++epoch;clearPreview();list.replaceChildren();const groups=new Map();let cursor=null;
 do{const page=await(await api(cursor?{cursor}:{})).json();if(n!==epoch)return;for(const f of page.files){if(!groups.has(f.id))groups.set(f.id,{});groups.get(f.id)[f.kind]=f;}cursor=page.cursor;}while(cursor);
 for(const [id,files] of groups){
 const row=document.createElement("div"),label=document.createElement("p");label.textContent=files.audio?.name||files.video?.name||"Recording";row.append(label);
 for(const kind of ["audio","video"]){if(!files[kind])continue;row.append(button("Preview "+kind,async()=>{const p=epoch,b=await(await api({id,kind})).blob();if(p!==epoch)return;clearPreview();objectUrl=URL.createObjectURL(b);preview.src=objectUrl;preview.hidden=false;await preview.play();}));}
 if(files.audio)row.append(button("Use as theme",async()=>{const p=epoch,b=await(await api({id,kind:"audio"})).blob();if(p!==epoch)return;if(!window.CCStudioTheme?.loadRecording)throw Error("Theme engine unavailable.");await window.CCStudioTheme.loadRecording(b,files.audio.name);say("Theme selected for this studio session.");}));
 list.append(row);
 }
 say(groups.size?groups.size+" recordings in this channel.":"No recordings yet. Choose audio or video from your device.");
}
upload.onclick=async()=>{
 if(operation)return;
 const files=[["audio",audio.files[0]],["video",video.files[0]]].filter(x=>x[1]);
 if(!files.length){say("Choose at least one file.");return;}
 if(files.some(([k,f])=>f.size>(k==="audio"?25:50)*1024*1024)){say("Audio limit 25 MB; video limit 50 MB.");return;}
 operation=true;upload.disabled=true;select.disabled=true;const id=crypto.randomUUID();let saved=0;
 try{for(const [kind,f] of files){say("Uploading "+kind+"…");await api({id,kind,name:f.name},"PUT",f);saved++;}audio.value="";video.value="";await refresh();say("Recording saved to your channel library.");}
 catch(e){await refresh().catch(()=>{});say(e.message+(saved?" One file was saved; the other did not finish.":""));}
 finally{operation=false;upload.disabled=false;select.disabled=false;}
};
select.onchange=()=>refresh().catch(e=>say(e.message));
window.addEventListener("pagehide",()=>{epoch++;clearPreview();});
window.addEventListener("storage",e=>{if(e.key==="ccr-session"&&e.newValue!==token){epoch++;clearPreview();list.replaceChildren();panel.hidden=true;}});
(async()=>{try{if(!token){say("Sign in to use your private library.");return;}const r=await window.CCAuthority.ask("/api/channel-projects",{session:token,action:"list"});if(!Array.isArray(r.projects))throw Error(r.error||"Channel authority unavailable.");for(const p of r.projects.filter(p=>!p.archived))select.add(new Option(p.name,p.id));upload.disabled=false;await refresh();}catch(e){say(e.message);}})();
})();
