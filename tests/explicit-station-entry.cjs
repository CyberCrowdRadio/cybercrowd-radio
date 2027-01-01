const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");
const root = path.resolve(__dirname, "..");
const tick = () => new Promise(resolve => setImmediate(resolve));
const account = { success: true, email: "listener@example.test", stageName: "listener", uidl: "uidl-test" };
async function workerTests() {
  const { stationAccess, gateStationPage } = await import(pathToFileURL(path.join(root, "station-entry-gate.js")).href);
  const url = new URL("https://station.test/api/station-access");
  const calls = [];
  const authority = { async fetch(address, options) {
    const target = new URL(address).pathname;
    const body = JSON.parse(options.body);
    calls.push([target, body]);
    if (target === "/api/sign-in") {
      if (body.password !== "correct-pass") return Response.json({success: false, error: "wrong password"}, {status: 401});
      return Response.json({success: true, session: "fresh-session", stageName: account.stageName});
    }
    if (target === "/api/session" && body.session === "fresh-session") return Response.json(account);
    return Response.json({success: false});
  }};
  const request = body => new Request(url, {method: "POST", headers: {Origin: url.origin, "Content-Type": "application/json"}, body: JSON.stringify(body)});
  let response = await stationAccess(request({session: "old-browser-token"}), url, authority);
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0, "stored token must not even ask Authority for entry");
  assert.equal(response.headers.get("Set-Cookie"), null);
  response = await stationAccess(request({email: account.email, password: "wrong"}), url, authority);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("Set-Cookie"), null);
  response = await stationAccess(request({email: account.email, password: "correct-pass"}), url, authority);
  assert.equal(response.status, 200);
  assert.deepEqual(calls.slice(-2).map(c => c[0]), ["/api/sign-in", "/api/session"]);
  assert.match(response.headers.get("Set-Cookie"), /__Host-ccr-station=fresh-session; Path=\/; Secure; HttpOnly; SameSite=Lax/);
  assert.equal((await response.json()).session, "fresh-session");
  const protectedURL = new URL("https://station.test/palm");
  assert.equal(await gateStationPage(new Request(protectedURL,{headers:{Cookie:"__Host-ccr-station=fresh-session"}}), protectedURL, authority), null);
  assert.equal((await gateStationPage(new Request(protectedURL), protectedURL, authority)).status, 302);
  response = await stationAccess(request({signOut: true}), url, authority);
  assert.match(response.headers.get("Set-Cookie"), /Max-Age=0/);
  const crossOrigin = new Request(url,{method:"POST",headers:{Origin:"https://other.test"},body:JSON.stringify({email:account.email,password:"correct-pass"})});
  assert.equal((await stationAccess(crossOrigin,url,authority)).status,403);
  console.log("PASS worker: stale token rejected; wrong password denied; fresh login verified, protected pages checked, sign-out and origin guard retained.");
}
function makeStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem:key=>map.get(key)??null, setItem:(key,val)=>map.set(key,String(val)), removeItem:key=>map.delete(key) };
}
class Target {
  constructor(id) { this.id=id; this.events={}; this.attrs=new Map(); this.style={display:"",overflow:""}; this.value=""; this.textContent=""; this.dataset={}; this.classList={toggle(){}}; this.tagName="DIV"; this.inert=false; }
  addEventListener(name,fn) { (this.events[name] ||= []).push(fn); }
  async fire(type, data={}) { await Promise.all((this.events[type]||[]).map(fn=>fn({type,preventDefault(){},...data}))); }
  setAttribute(key,value){ this.attrs.set(key,value); }
  removeAttribute(key){ this.attrs.delete(key); }
  hasAttribute(key){ return this.attrs.has(key); }
  focus(){} contains(){return false;} getClientRects(){return [1];} querySelectorAll(){return [];} after(){} appendChild(){}
}
function uiHarness(search="", rootEntry=true, existingAccount=true) {
  const elements=new Map();
  const byId=id=>{ if(!elements.has(id)) elements.set(id,new Target(id)); return elements.get(id); };
  const body=new Target("body"); body.setAttribute("data-station-locked","");
  if(rootEntry) body.setAttribute("data-station-entry","");
  body.children=[byId("signupOverlay"),byId("station")];
  const doc=new Target("document"); Object.assign(doc,{body,head:new Target("head"),readyState:"complete",getElementById:byId,createElement:id=>new Target(id),querySelectorAll:()=>[],activeElement:byId("enterBtn")});
  const window=new Target("window"); const calls=[]; let verified=0;
  window.location={search,origin:"https://station.test",pathname:"/station",replace(){}};
  window.history={replaceState(){}};
  window.CCAuthority={ask:async (route,data)=>{calls.push([route,data]); if(route==="/api/verify-email")return {...account,accountExists:existingAccount}; if(route==="/api/create-account")return {success:true}; throw Error(route);}};
  window.dispatchEvent=event=>{if(event.type==="cc-account-verified")verified++; return true;};
  const localStorage=makeStore({"ccr-session":"old-browser-token","ccr-handle":"old-name","unrelated":"keep"});
  const sessionStorage=makeStore({"ccr-signup-step":"check","ccr-verify-token":"old-verification","cybercrowd_entry_email":"old@example.test"});
  const fetch=async(route,options)=>{const data=JSON.parse(options.body); calls.push([route,data]); return {json:async()=> data.signOut ? {success:true} : data.password==="correct-pass" ? {...account,session:"fresh-session"} : {success:false,error:"wrong password"}};};
  const context=vm.createContext({window,document:doc,localStorage,sessionStorage,fetch,URL,URLSearchParams,Event:class {constructor(type){this.type=type;}},console});
  vm.runInContext(fs.readFileSync(path.join(root,"cc-signup-overlay.js"),"utf8"),context);
  return {window,doc,body,byId,calls,localStorage,sessionStorage,verified:()=>verified};
}
async function uiTests() {
  const h = uiHarness();
  assert.equal(h.calls.length,0,"no sign-in transaction before ENTER");
  h.body.removeAttribute("data-station-entry");
  await h.doc.fire("cc-station-entered"); await tick();
  assert.equal(h.byId("signupOverlay").style.display,"grid");
  assert.equal(h.byId("signupOverlay").dataset.signupStep,"email");
  assert.equal(h.window.CCAccount.verified,false);
  assert.equal(h.localStorage.getItem("ccr-session"),null);
  assert.equal(h.localStorage.getItem("unrelated"),"keep");
  assert.deepEqual(h.calls,[["/api/station-access",{signOut:true}]]);
  h.localStorage.setItem("ccr-session","another-tab-token");
  await h.window.fire("storage",{key:"ccr-session"});
  assert.equal(h.window.CCAccount.verified,false);
  assert.equal(h.window.CCSignup.close(),false);
  await h.byId("plaqueToSignin").fire("click");
  h.byId("plaqueSigninEmail").value=account.email;
  h.byId("plaqueSigninPassword").value="wrong";
  await h.byId("plaqueSigninBtn").fire("click");
  assert.equal(h.byId("signupOverlay").style.display,"grid");
  assert.equal(h.verified(),0);
  h.byId("plaqueSigninPassword").value="correct-pass";
  await h.byId("plaqueSigninBtn").fire("click");
  assert.equal(h.window.CCAccount.verified,true);
  assert.equal(h.verified(),1);
  assert.equal(h.byId("signupOverlay").style.display,"none");
  assert.equal(h.body.hasAttribute("data-station-locked"),false);
  assert.equal(h.localStorage.getItem("ccr-session"),"fresh-session");
  await h.window.fire("storage",{key:"ccr-session"});
  assert.equal(h.window.CCAccount.verified,false);
  assert.equal(h.byId("signupOverlay").style.display,"grid");
  const v=uiHarness("?token=new-email-link",false,true); await tick();
  assert.equal(v.byId("signupOverlay").dataset.signupStep,"signin");
  assert.equal(v.window.CCAccount.verified,false);
  const n=uiHarness("?token=new-email-link",false,false); await tick();
  assert.equal(n.byId("signupOverlay").dataset.signupStep,"create");
  n.byId("overlayHandle").value="listener"; n.byId("overlayZip").value="12345";
  n.byId("overlayPassword").value="correct-pass"; n.byId("overlayConfirm").value="correct-pass";
  await n.byId("accountSetupForm").fire("submit");
  assert.equal(n.window.CCAccount.verified,true);
  assert.equal(n.byId("signupOverlay").style.display,"none");
  assert.equal(n.byId("plaqueSigninPassword").value,"");
  assert.equal(n.calls.filter(c=>c[0]==="/api/station-access"&&!c[1].signOut).length,1);
  const index=fs.readFileSync(path.join(root,"index.html"),"utf8");
  assert.ok(index.indexOf("window.CCStartRadio();")<index.indexOf('document.dispatchEvent(new Event("cc-station-entered"))'),"ENTER starts receiver before entry event");
  console.log("PASS entry: ENTER order, stale token and cross-tab bypass blocked, password required, verified signup completes entry in one submission, valid sign-in releases curtain, sign-out relocks.");
}
(async()=>{await workerTests(); await uiTests();})().catch(e=>{console.error(e);process.exitCode=1;});
