const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const patch=fs.readFileSync("station.html","utf8");
assert.equal((patch.match(/data-seat="/g)||[]).length,12);
assert.match(patch,/grid-template-columns:repeat\(3,/);
assert.match(patch,/grid-template-rows:repeat\(4,/);
assert.ok(!patch.includes('<details id="stationPalm"'));
const script=patch.split('<!-- I PALM:')[1].match(/<script>([\s\S]*?)<\/script>/)[1];
function el(obj={}){
 const ev={},attrs={},style={removeProperty(n){delete this[n]}};
 return Object.assign({dataset:{},style,hidden:false,attrs,ev,addEventListener(n,f){ev[n]=f},emit(n,e={preventDefault(){}}){ev[n]?.(e)},focus(){this.focused=true},scrollIntoView(){},removeAttribute(n){delete attrs[n];if(n==='src')this.src=undefined},getClientRects(){return [1]}},obj);
}
const paths=[...patch.matchAll(/data-seat="(\d+)" data-destination="([^"]+)"/g)].map(x=>x[2]);
const tiles=paths.map((destination,i)=>el({dataset:{destination},textContent:'Tile '+i}));
const launcher=el({hidden:true,setAttribute(n,v){this.attrs[n]=v},getClientRects(){return [1]}}),panel=el({hidden:true,showModal(){this.open=true},close(){this.open=false}}),grid=el({querySelectorAll:()=>tiles}),pane=el({hidden:true}),frame=el(),home=el(),dismiss=el(),title=el();
let rect={right:800,top:500,width:620,height:700},root={clientWidth:1480};
const receiver=el({getBoundingClientRect:()=>rect}),topbar=el({getBoundingClientRect:()=>({left:0}),scrollWidth:1480});
const body=el({hasAttribute:n=>!!body.attrs[n],attrs:{'data-station-locked':true}}),nav=[el(),el()];
const document={getElementById:n=>({stationPalmLauncher:launcher,stationPalm:panel,stationPalmGrid:grid,stationPalmPane:pane,stationPalmFrame:frame,stationPalmHome:home,stationPalmDismiss:dismiss,stationPalmTitle:title}[n]),querySelector:s=>s==='.receiver'?receiver:s.includes('.tip-btn')?{getBoundingClientRect:()=>({top:280,height:137,right:140})}:topbar,querySelectorAll:()=>nav,documentElement:root,body};
const location={pathname:'/station',search:'',hash:''};
const window=el({location,history:{pushState(s,t,url){location.hash=url},replaceState(){location.hash=''}},CCAccount:{verified:false},scrollX:0,scrollY:0});
class Observer{constructor(cb){this.cb=cb}observe(){}}
vm.runInNewContext(script,{document,window,MutationObserver:Observer,ResizeObserver:Observer,Event:class{}});
assert.equal(panel.hidden,true);
tiles[0].emit('click');assert.equal(frame.src,undefined);
window.CCAccount.verified=true;delete body.attrs['data-station-locked'];window.emit('cc-account-verified');
assert.equal(panel.hidden,true);assert.equal(launcher.hidden,false);assert.equal(launcher.attrs['aria-expanded'],'false');launcher.emit('click');assert.equal(panel.hidden,false);assert.equal(launcher.hidden,true);assert.equal(launcher.attrs['aria-expanded'],'true');assert.equal(panel.open,true);assert.equal(location.hash,'#ipalm');assert.equal(panel.style.top,undefined);
assert.ok(!script.includes('scrollIntoView'));assert.ok(patch.includes('<dialog id="stationPalm"'));assert.ok(patch.includes('#stationPalm {position:fixed;inset:0'));
for(let i=0;i<12;i++){tiles[i].emit('click');assert.equal(frame.src,paths[i]);assert.equal(grid.hidden,true);assert.equal(pane.hidden,false);home.emit('click');assert.equal(frame.src,undefined);assert.equal(grid.hidden,false);assert.equal(pane.hidden,true);}
dismiss.emit('click');assert.equal(panel.hidden,true);assert.equal(launcher.hidden,false);assert.equal(launcher.focused,true);
rect={right:350,top:500,width:330,height:600};root.clientWidth=360;topbar.scrollWidth=360;window.emit('resize');assert.equal(panel.hidden,true);
for(const width of [320,360,390,412,480]){
 root.clientWidth=width;topbar.scrollWidth=1500;rect.right=width-15;window.emit('resize');
 assert.equal(launcher.hidden,false);assert.ok(parseFloat(launcher.style.left)>140);
 assert.ok(parseFloat(launcher.style.top)+parseFloat(launcher.style.width)<rect.top);
 assert.ok(parseFloat(launcher.style.left)+parseFloat(launcher.style.width)<=width);
 launcher.emit('click');assert.equal(panel.hidden,false);dismiss.emit('click');assert.equal(launcher.hidden,false);
}
nav[1].emit('click');assert.equal(panel.hidden,false);assert.equal(panel.style.left,undefined);
tiles[1].emit('click');assert.equal(frame.src,paths[1]);dismiss.emit('click');assert.equal(panel.hidden,true);assert.equal(frame.src,undefined);
location.hash='#ipalm';window.emit('hashchange');assert.equal(panel.open,true);
location.hash='';window.emit('hashchange');assert.equal(panel.open,false);
location.hash='#ipalm';window.emit('hashchange');panel.emit('cancel');assert.equal(panel.open,false);
launcher.emit('click');window.CCAccount.verified=false;window.emit('cc-account-cleared');assert.equal(panel.hidden,true);
assert.equal(receiver.style.width,undefined);assert.equal(panel.open,false);
location.hash='#ipalm';window.emit('hashchange');assert.equal(panel.open,false);
window.CCAccount.verified=true;window.emit('cc-account-verified');assert.equal(panel.open,true);
console.log('PASS emblem entrance + close: 12 fixed routes; full screen, deep link, Escape, Back; guest gate; narrow viewport non-reflow fallback; all tiles; home and sign-out.');
