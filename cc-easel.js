/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: cc-easel.js
Movements: Replace broken dependent camera controls with standalone selection and reset.
Purpose: Station Cameras layout; explicit enlargement and return to grid.
Does NOT: Start cameras, fabricate live feeds, alter radio audio or disable browser zoom.
*/
(()=>{
"use strict";
const grid=document.getElementById("easel");
if(!grid)return;
const tiles=[...grid.querySelectorAll(".video-square")],chips=[...document.querySelectorAll("#camStrip .cam-chip")];
const status=document.getElementById("cameraStatus");
let selected=null;
function show(id){
 selected=id;
 for(const tile of tiles){const active=tile.dataset.cam===id;tile.hidden=!!id&&!active;tile.classList.toggle("enlarged",!!id&&active);tile.setAttribute("aria-pressed",String(!!id&&active));}
 for(const chip of chips){const active=chip.dataset.cam===(id||"all");chip.classList.toggle("is-active",active);chip.setAttribute("aria-pressed",String(active));}
 if(status)status.textContent=id?(tiles.find(t=>t.dataset.cam===id)?.querySelector(".vs-label")?.textContent||"Camera")+" selected. No live feed configured.":"All cameras — no live feeds configured.";
}
for(const chip of chips)chip.addEventListener("click",()=>show(chip.dataset.cam==="all"?null:chip.dataset.cam));
for(const tile of tiles){
 const toggle=()=>show(selected===tile.dataset.cam?null:tile.dataset.cam);
 tile.addEventListener("click",toggle);
 tile.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle();}});
}
document.addEventListener("keydown",e=>{if(e.key==="Escape")show(null);});
show(null);
})();
