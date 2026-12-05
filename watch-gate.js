/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: watch-gate.js
Movements: Grant short-lived same-origin watch access from verified membership status.
Purpose: Reject direct station-video requests without Watch entitlement.
Does NOT: Gate radio audio, create a charge, change Stripe prices, or grant Creator access.
*/
const AUTH='https://radio-authority.cybercrowdradio.workers.dev/api/membership';
const STATION='https://cybercrowdradio.com';
const NAME='__Host-cc-watch';
const TTL=120;
const enc=new TextEncoder();
const headers=()=>new Headers({'Cache-Control':'private, no-store, max-age=0','CDN-Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Cookie'});
function json(body,status,h=headers()){return Response.json(body,{status,headers:h});}
function signingSecret(env){return typeof env.WATCH_SIGNING_SECRET==='string'&&enc.encode(env.WATCH_SIGNING_SECRET).length>=32?env.WATCH_SIGNING_SECRET:null;}
async function key(secret){return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
function hex(bytes){return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');}
const cookie=(token,maxAge)=>NAME+'='+token+'; Path=/; Max-Age='+maxAge+'; Secure; HttpOnly; SameSite=Strict';
async function mint(secret,now){
  const payload='v1.'+String(Math.floor(now/1000)+TTL)+'.'+crypto.randomUUID();
  return payload+'.'+hex(await crypto.subtle.sign('HMAC',await key(secret),enc.encode(payload)));
}
export async function watchAllowed(request,env,now=Date.now()){
  const secret=signingSecret(env);
  if(!secret)return false;
  const tokens=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(NAME+'='));
  if(tokens.length!==1)return false;
  const m=/^(v1\.([0-9]{10})\.[0-9a-f-]{36})\.([0-9a-f]{64})$/.exec(tokens[0].slice(NAME.length+1));
  if(!m||Number(m[2])<=Math.floor(now/1000)||Number(m[2])>Math.floor(now/1000)+TTL)return false;
  return crypto.subtle.verify('HMAC',await key(secret),Uint8Array.from(m[3].match(/../g),x=>parseInt(x,16)),enc.encode(m[1]));
}
export async function watchSession(request, env, fetcher=fetch, now=Date.now()){
  if(request.headers.get('Origin')!==new URL(request.url).origin)return json({error:'Open Watch from the station.'},403);
  const h=headers();
  if(request.method==='DELETE'){h.append('Set-Cookie',cookie('',0));return json({active:false},200,h);}
  if(request.method!=='POST')return json({error:'Method not allowed.'},405);
  const fail=(message,code)=>{h.set('Set-Cookie',cookie('',0));return json({error:message},code,h);};
  const secret=signingSecret(env);
  if(!secret||!env.MEMBERS)return fail('Watch is not open yet.',503);
  const session=request.headers.get('Authorization')?.match(/^Bearer (\S{1,2048})$/)?.[1];
  if(!session)return fail('Sign in at the station to watch.',401);
  try{
    const r=await fetcher(AUTH,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{'Content-Type':'application/json',Origin:STATION},body:JSON.stringify({session,action:'status'})});
    if(r.status===401||r.status===403)return fail('Sign in again to watch.',401);
    if(!r.ok)return fail('Membership could not be checked. Please try again.',503);
    const data=await r.json();
    if(data?.success!==true)return fail('Membership could not be checked. Please try again.',503);
    if(data.active!==true&&data.trialing!==true)return fail('Watch is $3.99 a month. Open Membership to join.',403);
    h.append('Set-Cookie',cookie(await mint(secret,now),TTL));
    return json({active:true,expiresIn:TTL},200,h);
  }catch{return fail('Membership could not be checked. Please try again.',503);}
}
export async function serveWatched(request,env,serve,now=Date.now()){
  if(!signingSecret(env)||!env.MEMBERS)return json({error:'Watch is not open yet.'},503);
  if(!await watchAllowed(request,env,now))return json({error:'Watch membership required.'},403);
  const r=await serve();
  const h=new Headers(r.headers);
  for(const [k,v] of headers())h.set(k,v);
  h.delete('Access-Control-Allow-Origin');
  h.set('Cross-Origin-Resource-Policy','same-origin');
  return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h});
}
export function retiredPublicVideo(){return json({error:'Use Watch on the station.'},410);}
