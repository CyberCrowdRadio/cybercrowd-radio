/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: forum-worker.js
Movements: Add member suggestions, discussion, and owner decisions.
Purpose: Let paying members help shape the station using existing account and billing authority.
Does NOT: Change checkout, grant trial access, expose account data, or interrupt free radio.
*/
const AUTH='https://radio-authority.cybercrowdradio.workers.dev/api/';
const SITE='https://cybercrowdradio.com';
const ROOT='/api/member-forum';
const PREFIX='member-forum/topic/';
const MAX=9999999999999;
const ID=/^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATES=['Open','Under review','Planned','Done','Not now'];
const HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Authorization'};
const json=(body,status=200)=>Response.json(body,{status,headers:HEADERS});
const error=(message,status)=>json({error:message},status);
function key(id){return ID.test(id)?PREFIX+String(MAX-Number(id.slice(0,13))).padStart(13,'0')+'/'+id:null;}
function clean(t,n){return typeof t==='string'&&t.trim().length<=n?t.trim():'';}
function listView({id,title,author,createdAt,status,replies}){return {id,title,author,createdAt,status,replies:replies.length};}
function detailView({id,title,body,author,createdAt,status,decision,replies}){return {id,title,body,author,createdAt,status,decision,replies};}
async function ask(fetcher,route,payload){
  const r=await fetcher(AUTH+route,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
    headers:{'Content-Type':'application/json',Origin:SITE},body:JSON.stringify(payload)});
  if(!r.ok){if(r.status===401||r.status===403)return {success:false};throw Error('authority unavailable');}
  return r.json();
}
async function actor(request,fetcher){
  const session=request.headers.get('Authorization')?.match(/^Bearer (\S{1,2048})$/)?.[1];
  if(!session)return error('Sign in to your verified radio account.',401);
  const account=await ask(fetcher,'session',{session});
  if(account?.success!==true)return error('Your session ended. Sign in again.',401);
  if(account.identityStatus==='unavailable')return error('Identity verification is temporarily unavailable.',503);
  if(typeof account.uidl!=='string'||!account.uidl)return error('Connect your CyberCrowd identity before using the forum.',409);
  const role=await ask(fetcher,'admin',{session,scope:'radio',action:'status'}).catch(()=>null);
  const owner=role?.success===true&&role?.result?.kind==='radio'&&role?.result?.role==='owner';
  if(!owner){
    const membership=await ask(fetcher,'membership',{session,action:'status'});
    if(membership?.success!==true)return error('Membership verification is temporarily unavailable.',503);
    if(membership.active!==true)return error('The forum is for active paying members.',403);
  }
  return {owner, name:clean(account.stageName,64)||'CyberCrowd member'};
}
async function read(request){
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))return null;
  const reader=request.body?.getReader(); if(!reader)return null;
  const d=new TextDecoder();let s='',bytes=0;
  while(true){const {value,done}=await reader.read();if(done)break;
    bytes+=value.byteLength;if(bytes>12_288){await reader.cancel();return null;}s+=d.decode(value,{stream:true});}
  try{return JSON.parse(s+d.decode());}catch{return null;}
}
export async function serveMemberForum(request,env,url=new URL(request.url),fetcher=fetch){
  if(env.FORUM_ENABLED!=='true'||!env.MEMBERS)return error('The member forum is not open yet.',503);
  const method=request.method, path=url.pathname;
  const match=/^\/api\/member-forum\/([0-9a-f-]+)(?:\/(reply|decision))?$/i.exec(path);
  const root=path===ROOT, k=match&&key(match[1]), action=match?.[2];
  if(!root&&!k)return error('Discussion not found.',404);
  if(!(root&&['GET','POST'].includes(method)||k&&(!action&&method==='GET'||action==='reply'&&method==='POST'||action==='decision'&&method==='PATCH')))return error('Method unavailable.',405);
  if(method!=='GET'&&request.headers.get('Origin')!==url.origin)return error('Open the forum from CyberCrowd.',403);
  try{
    const user=await actor(request,fetcher);
    if(user instanceof Response)return user;
    const bucket=env.MEMBERS;
    if(root&&method==='GET'){
      const cursor=url.searchParams.get('cursor')||undefined;
      if(cursor&&cursor.length>1024)return error('Invalid page cursor.',400);
      const page=await bucket.list({prefix:PREFIX,limit:15,cursor});
      const topicRows=await Promise.all(page.objects.map(async x=>(await bucket.get(x.key))?.json()));
      return json({topics:topicRows.filter(Boolean).map(listView),canDecide:user.owner,nextCursor:page.truncated?page.cursor:null});
    }
    if(root){
      const data=await read(request),title=clean(data?.title,100),body=clean(data?.body,2000);
      if(!title||!body)return error('Add a title (up to 100 characters) and a suggestion (up to 2,000).',400);
      const createdAt=Date.now(),id=createdAt+'-'+crypto.randomUUID();
      const topic={id,title,body,createdAt,author:user.name,status:'Open',decision:null,replies:[]};
      const saved=await bucket.put(key(id),JSON.stringify(topic),{onlyIf:new Headers({'If-None-Match':'*'})});
      return saved?json({topic:detailView(topic)},201):error('Please retry the suggestion.',409);
    }
    const obj=await bucket.get(k);
    if(!obj)return error('Discussion not found.',404);
    const topic=await obj.json();
    if(method==='GET')return json({topic:detailView(topic),canDecide:user.owner});
    if(action==='decision'&&!user.owner)return error('Only the radio owner can record a decision.',403);
    const input=await read(request);
    if(action==='reply'){
      const body=clean(input?.body,1000);
      if(!body)return error('Add a reply of up to 1,000 characters.',400);
      if(topic.replies.length>=50)return error('This discussion has reached its reply limit.',409);
      topic.replies.push({id:crypto.randomUUID(),body,author:user.name,createdAt:Date.now()});
    }else{
      const why=clean(input?.why,600);
      if(!STATES.includes(input?.status)||!why)return error('Choose a status and explain why.',400);
      topic.status=input.status;topic.decision={why,createdAt:Date.now()};
    }
    const saved=await bucket.put(k,JSON.stringify(topic),{onlyIf:{etagMatches:obj.etag}});
    return saved?json({topic:detailView(topic),canDecide:user.owner}):error('Someone just updated this discussion. Refresh and try again.',409);
  }catch(e){console.error('Member forum unavailable',e?.name);return error('The member forum is temporarily unavailable.',503);}
}
