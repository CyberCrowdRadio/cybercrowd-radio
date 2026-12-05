/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: watch-gate.test.mjs
Movements: Test signed watch sessions and protected video delivery.
Purpose: Prevent guest, copied-link and stale access without calling live Stripe.
Does NOT: Test production or read a member account.
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {watchSession,watchAllowed,serveWatched,retiredPublicVideo} from './watch-gate.js';
const origin='https://cybercrowdradio.com';
const env={MEMBERS:{},WATCH_SIGNING_SECRET:'test_only_secret_0123456789_watch_9876543210'};
const now=1796502000000;
const session=(value,method='POST',from=origin)=>new Request(origin+'/watch/session',{method,headers:{Origin:from,...(value?{Authorization:'Bearer '+value}:{})}});
const media=(cookie,range)=>new Request(origin+'/watch/video?key=private.mp4',{headers:{...(cookie?{Cookie:cookie}:{}),...(range?{Range:range}:{})}});
const status=async(u,o)=>{
  assert.equal(new URL(u).pathname,'/api/membership');
  const p=JSON.parse(o.body);assert.equal(p.action,'status');
  return p.session==='unavailable'?new Response(null,{status:503}):Response.json({success:true,active:p.session==='member',trialing:p.session==='trial'});
};
const cookie=r=>r.headers.get('Set-Cookie').split(';')[0];
test('only verified Watch members and trials get protected cookies',async()=>{
  assert.equal((await watchSession(session(),env,status,now)).status,401);
  assert.equal((await watchSession(session('guest'),env,status,now)).status,403);
  assert.equal((await watchSession(session('member','POST','https://other.invalid'),env,status,now)).status,403);
  assert.equal((await watchSession(session('unavailable'),env,status,now)).status,503);
  assert.equal((await watchSession(session('member'),{},status,now)).status,503);
  for(const t of ['member','trial']){
    const r=await watchSession(session(t),env,status,now);assert.equal(r.status,200);
    assert.match(r.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Strict/);
    assert.doesNotMatch(r.headers.get('Set-Cookie'),new RegExp(t+'(?:;|$)'));
    assert.equal(await watchAllowed(media(cookie(r)),env,now),true);
  }
  const end=await watchSession(session(null,'DELETE'),env,status,now);
  assert.match(end.headers.get('Set-Cookie'),/Max-Age=0/);
});
test('copied video and Range requests never open storage without a valid cookie',async()=>{
  let reads=0;
  const stream=()=>{reads++;return new Response('abc',{status:206,headers:{'Cache-Control':'public, immutable','Access-Control-Allow-Origin':'*','Content-Range':'bytes 0-2/3','Content-Type':'video/mp4'}});};
  const r=await watchSession(session('member'),env,status,now), c=cookie(r);
  for(const [crumb,when] of [[null,now],[c.slice(0,-1)+(c.at(-1)==='0'?'1':'0'),now],[c,now+121000],[c+'; '+c,now]]){
    assert.equal((await serveWatched(media(crumb,'bytes=0-2'),env,stream,when)).status,403);
  }
  assert.equal(reads,0);
  const result=await serveWatched(media(c,'bytes=0-2'),env,stream,now+1000);
  assert.equal(result.status,206);assert.equal(await result.text(),'abc');
  assert.equal(result.headers.get('Content-Range'),'bytes 0-2/3');
  assert.match(result.headers.get('Cache-Control'),/private, no-store/);
  assert.equal(result.headers.get('Access-Control-Allow-Origin'),null);
  assert.equal(result.headers.get('Cross-Origin-Resource-Policy'),'same-origin');
  assert.equal(reads,1);
  assert.equal(retiredPublicVideo().status,410);
});
test('station mounts the real membership gate and does not put it on radio audio',()=>{
  const read=p=>readFileSync(new URL('./'+p,import.meta.url),'utf8');
  assert.ok(JSON.parse(read('wrangler.jsonc')).assets.run_worker_first.includes('/watch/*'));
  assert.match(read('worker.js'),/\/watch\/video[^\n]+[\s\S]+?serveWatched\(request, env/);
  assert.match(read('worker.js'),/MEDIA:env\.MEMBERS/);
  assert.match(read('worker.js'),/pathname === '\/tracks'\) \{/);
  assert.match(read('station.html'),/Watch membership · \$3\.99\/month/);
  const player=read('cc-station-video.js');assert.match(player,/await grant\(session\);/);
  assert.match(player,/video\.muted=true/);assert.doesNotMatch(player,/player\.pause\(/);
});
