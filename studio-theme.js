/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: studio-theme.js
Movements: Add reusable theme playback into the existing studio mix.
Purpose: Select, remember and play an opening or intermission track.
Does NOT: Grant broadcast authority, publish uploads, or change station rotation.
*/
(function(){
"use strict";
const jacks=window.CCRadioJacks;
const el=id=>document.getElementById(id);
const panel=el("studioTheme");
if(!jacks||!panel)return;
const file=el("themeFile"), name=el("themeName"), status=el("themeStatus"), opening=el("themeOpening"), loop=el("themeLoop"), play=el("themePlay"), stop=el("themeStop");
let buffer=null, source=null, gain=null, generation=0, owner=null, db=null;
const key=()=>localStorage.getItem("ccr-session")||null;
// Local device storage, scoped to the existing signed-in account handle.
// Never persist the session token in the theme database.
const scope=()=> (localStorage.getItem("ccr-handle")||"").trim();
function say(t){status.textContent=t;}
function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open("cc-studio-theme",1);r.onupgradeneeded=()=>r.result.createObjectStore("themes");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function access(mode,fn){return new Promise((resolve,reject)=>{const tx=db.transaction("themes",mode),r=fn(tx.objectStore("themes"));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function halt(){generation++;if(source){source.onended=null;try{source.stop();}catch(_){}source.disconnect();source=null;}if(gain){gain.disconnect();gain=null;}play.disabled=!buffer;stop.disabled=true;}
async function load(blob,label){halt();buffer=null;play.disabled=true;const id=generation;await jacks.init();const decoded=await jacks.ctx.decodeAudioData(await blob.arrayBuffer());if(id!==generation||owner!==key())return false;buffer=decoded;name.textContent=label;play.disabled=false;say("Theme ready.");return true;}
async function start(repeat){if(!buffer||owner!==key())throw Error("Select your theme first.");halt();await jacks.init();if(owner!==key())throw Error("Account changed.");gain=jacks.ctx.createGain();gain.connect(jacks.master);source=jacks.ctx.createBufferSource();source.buffer=buffer;source.loop=repeat;source.connect(gain);const current=source;source.onended=()=>{if(source===current){halt();say("Theme complete — live inputs continue.");}};source.start();play.disabled=false;stop.disabled=false;say(repeat?"Theme repeating — stop to return to live inputs.":"Theme playing in studio mix.");}
owner=key();
// Persist only when an account-specific scope is available; otherwise keep this session in memory.
const accountScope=scope();
(async()=>{try{db=await database();if(owner&&accountScope){const saved=await access("readonly",s=>s.get(accountScope));if(saved&&owner===key()&&!buffer){await load(saved.blob,saved.name);opening.checked=!!saved.opening;}}}catch(_){say("Select a theme file for this studio session.");}})();
file.addEventListener("change",async()=>{const f=file.files[0];if(!f)return;if(!owner||owner!==key()){say("Sign in first.");return;}if(f.size>50*1024*1024){say("Choose an audio file smaller than 50 MB.");return;}try{if(await load(f,f.name)&&db&&accountScope)await access("readwrite",s=>s.put({blob:f,name:f.name,opening:opening.checked},accountScope));}catch(e){say("Theme could not be loaded or saved.");}});
opening.addEventListener("change",async()=>{try{if(db&&accountScope&&owner===key()){const saved=await access("readonly",s=>s.get(accountScope));if(saved)await access("readwrite",s=>s.put({...saved,opening:opening.checked},accountScope));}}catch(_){}});
play.addEventListener("click",()=>{if(!window.CCStudioTheme.isBroadcasting){say("Use GO LIVE first, or enable opening theme.");return;}start(loop.checked).catch(e=>say(e.message));});
stop.addEventListener("click",()=>{halt();say("Theme stopped — live inputs continue.");});
window.CCStudioTheme={loadRecording:async(blob,label)=>{if(!owner||owner!==key())throw Error('Sign in first.');if(!await load(blob,label))throw Error('Theme selection cancelled.');},isBroadcasting:false,hasOpening:()=>!!buffer&&opening.checked&&owner===key(),active:()=>!!source,begin:async()=>{window.CCStudioTheme.isBroadcasting=true;if(opening.checked&&buffer)await start(false);},end:()=>{window.CCStudioTheme.isBroadcasting=false;halt();}};
window.addEventListener("pagehide",()=>window.CCStudioTheme.end());
window.addEventListener("storage",e=>{if(e.key==="ccr-session"&&owner!==key()){window.CCStudioTheme.end();buffer=null;play.disabled=true;say("Account changed. Reload studio.");}});
})();
