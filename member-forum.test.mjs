/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: member-forum.test.mjs
Movements: Add isolated tests for suggestions, replies and role checks.
Purpose: Exercise the Worker against mocked membership/identity and conditional R2 writes.
Does NOT: Call Stripe, create a charge, or contact the real station.
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {serveMemberForum} from './forum-worker.js';
const base='https://cybercrowdradio.com',root='/api/member-forum';
const replies={member:{uidl:'ID_PRIVATE_MEMBER',stageName:'Member',active:true},second:{uidl:'ID_PRIVATE_2',stageName:'Second',active:true},
  trial:{uidl:'TRIAL',stageName:'Trial',trialing:true},owner:{uidl:'OWNER',stageName:'Owner',role:'owner'},nonmember:{uidl:'NONE'},unlinked:{active:true},billingError:{uidl:'ERR'}};
function fakeAuthority(url,options){
  const path=new URL(url).pathname,data=JSON.parse(options.body),a=replies[data.session];
  if(path==='/api/session')return Promise.resolve(Response.json(a?{success:true,uidl:a.uidl,stageName:a.stageName,email:'secret@invalid',zip:'00000'}:{success:false}));
  assert.equal(data.action,'status');
  if(path==='/api/admin'){assert.equal(data.scope,'radio');return Promise.resolve(Response.json({success:true,result:{kind:'radio',role:a?.role||'none'}}));}
  assert.equal(path,'/api/membership');
  if(data.session==='billingError')return Promise.resolve(new Response(null,{status:500}));
  return Promise.resolve(Response.json({success:true,active:a?.active===true,trialing:a?.trialing===true}));
}
function setup(){
  const data=new Map();let v=0,conflict=false;
  const MEMBERS={
    async get(k){const x=data.get(k);return x&&{etag:x.etag,json:async()=>JSON.parse(x.value)};},
    async put(k,value,{onlyIf}={}){
      const prior=data.get(k);
      if(conflict){conflict=false;return null;}
      if(onlyIf instanceof Headers&&onlyIf.get('If-None-Match')==='*'&&prior)return null;
      if(onlyIf?.etagMatches&&onlyIf.etagMatches!==prior?.etag)return null;
      const obj={etag:'e'+(++v),value};data.set(k,obj);return obj;
    },
    async list({prefix,limit}) {return {objects:[...data.keys()].filter(k=>k.startsWith(prefix)).sort().slice(0,limit).map(key=>({key})),truncated:false};}
  };
  const env={MEMBERS,FORUM_ENABLED:'true'};
  const call=(path='',token,method='GET',body,origin=base)=>serveMemberForum(new Request(base+root+path,{method,
      headers:{...(token?{Authorization:'Bearer '+token}:{}),Origin:origin,...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})}),env,undefined,fakeAuthority);
  return {call,env,conflict:()=>{conflict=true;}};
}
test('closed flag and membership gates apply to reading as well as writing',async()=>{
  const {call,env}=setup();
  env.FORUM_ENABLED='false';assert.equal((await call('','member')).status,503);env.FORUM_ENABLED='true';
  for(const [token,code] of [[undefined,401],['bad',401],['trial',403],['nonmember',403],['unlinked',409],['billingError',503],['member',200],['owner',200]])assert.equal((await call('',token)).status,code,token);
  for(const token of ['trial','nonmember'])assert.equal((await call('',token,'POST',{title:'T',body:'B'})).status,403);
});
test('member creates; another member replies; only owner records a decision',async()=>{
  const {call}=setup();
  const response=await call('','member','POST',{title:'Keep the radio playing',body:'Please don’t pause the show.',owner:true,status:'Done'});
  assert.equal(response.status,201);const {topic}=await response.json();assert.equal(topic.author,'Member');assert.equal(topic.status,'Open');
  const p='/'+topic.id;
  const reply=await call(p+'/reply','second','POST',{body:'Add a visible status.'});assert.equal(reply.status,200);
  assert.equal((await call(p+'/decision','member','PATCH',{status:'Done',why:'Pretending.'})).status,403);
  assert.equal((await call(p+'/decision','owner','PATCH',{status:'Planned'})).status,400);
  const decided=await call(p+'/decision','owner','PATCH',{status:'Planned',why:'Keep listening free.'});assert.equal(decided.status,200);
  const view=await (await call(p,'member')).text();assert.doesNotMatch(view,/secret@|ID_PRIVATE_|"uidl"/);
  const publicData=JSON.parse(view);assert.equal(publicData.topic.status,'Planned');assert.equal(publicData.topic.decision.why,'Keep listening free.');assert.equal(publicData.topic.replies[0].author,'Second');
  const list=await (await call('','member')).json();assert.equal(list.topics[0].replies,1);
});
test('reject cross-origin writes, empty fields, unsafe paths, and lost-update conflicts',async()=>{
  const {call,conflict}=setup();
  assert.equal((await call('','member','POST',{title:'Top',body:'Body'},'https://example.org')).status,403);
  assert.equal((await call('','member','POST',{title:'  ',body:'Body'})).status,400);
  assert.equal((await call('','member','POST',{title:'x'.repeat(101),body:'Body'})).status,400);
  assert.equal((await call('/missing','member')).status,404);
  const {topic}=await (await call('','member','POST',{title:'Top',body:'Body'})).json();
  const p='/'+topic.id;conflict();assert.equal((await call(p+'/reply','member','POST',{body:'Try'})).status,409);
  assert.equal((await (await call(p,'member')).json()).topic.replies.length,0);
});
test('deployed route delegates only forum namespace and Cloudflare serves API ahead of static assets',()=>{
  const cf=JSON.parse(readFileSync(new URL('./wrangler.jsonc',import.meta.url),'utf8'));
  assert.ok(cf.assets.run_worker_first.includes(root)&&cf.assets.run_worker_first.includes(root+'/*'));
  const s=readFileSync(new URL('./worker.js',import.meta.url),'utf8');
  assert.ok(s.includes('return serveMemberForum(request, env, url)'));
  const i=readFileSync(new URL('./.assetsignore',import.meta.url),'utf8');assert.ok(i.includes('forum-worker.js')&&i.includes('member-forum.test.mjs'));
  const html=readFileSync(new URL('./forum.html',import.meta.url),'utf8');assert.ok(html.includes('/station')&&html.includes('/cc-forum.js')&&!html.includes('<audio'));
});
