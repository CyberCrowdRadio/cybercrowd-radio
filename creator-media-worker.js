/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: creator-media-worker.js
Movements: Add private per-UIDL, per-project media upload and retrieval.
Purpose: Pair a recording's audio and video in the existing member bucket.
Does NOT: Publish media publicly, access station rotation, or grant broadcast rights.
*/
const AUTH="https://radio-authority.cybercrowdradio.workers.dev";
const types={audio:["audio/mpeg","audio/mp4","audio/wav","audio/x-wav","audio/ogg","audio/webm","audio/flac"],video:["video/mp4","video/webm","video/ogg"]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function ask(path,body){
 const r=await fetch(AUTH+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("Authority unavailable");
 return r.json();
}
export async function creatorMedia(request,env,url){
 try{
 const session=request.headers.get("Authorization")?.match(/^Bearer (\S{1,8192})$/)?.[1];
 if(!session)return reply({error:"Sign in first."},401);
 const account=await ask("/api/session",{session});
 if(!account.success||!account.uidl)return reply({error:"Verified UIDL required."},401);
 const project=url.searchParams.get("project")||"";
 if(project&&!uuid.test(project))return reply({error:"Invalid channel."},400);
 if(project){
  const result=await ask("/api/channel-projects",{session,action:"list"});
  if(!Array.isArray(result.projects)||!result.projects.some(p=>p.id===project&&!p.archived))return reply({error:"Choose your active channel."},403);
 }
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(account.uidl));
 const owner=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
 const prefix="creator-library/"+owner+"/"+(project||"primary")+"/";
 const bucket=env.MEMBERS;
 if(!bucket)return reply({error:"Private media storage unavailable."},503);
 const id=url.searchParams.get("id"), kind=url.searchParams.get("kind");
 if(request.method==="GET"&&!id){
  const page=await bucket.list({prefix,limit:100,cursor:url.searchParams.get("cursor")||undefined,include:["customMetadata"]});
  return reply({files:page.objects.map(o=>({id:o.key.slice(prefix.length).split("/")[0],kind:o.key.split("/").at(-1),name:o.customMetadata?.name||"Recording",size:o.size})),cursor:page.truncated?page.cursor:null});
 }
 if(!uuid.test(id||"")||!Object.hasOwn(types,kind||""))return reply({error:"Invalid recording reference."},400);
 const key=prefix+id+"/"+kind;
 if(request.method==="GET"){
  const obj=await bucket.get(key);
  if(!obj)return reply({error:"Recording not found."},404);
  return new Response(obj.body,{headers:{"Content-Type":obj.httpMetadata?.contentType||"application/octet-stream","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Disposition":"attachment"}});
 }
 if(request.method==="PUT"){
  const type=(request.headers.get("Content-Type")||"").split(";")[0].toLowerCase();
  if(!types[kind].includes(type))return reply({error:"Unsupported audio or video format."},415);
  const limit=kind==="audio"?25*1024*1024:50*1024*1024;
  const size=Number(request.headers.get("Content-Length"));
  if(!Number.isSafeInteger(size)||size<=0||size>limit)return reply({error:"File exceeds the upload size limit or has unknown length."},413);
  const name=(url.searchParams.get("name")||"Recording").slice(0,200);
  if(!request.body)return reply({error:"Choose a file."},400);
  // Bound the body independently of the advertised content length.
  const bytes=await request.arrayBuffer();
  if(bytes.byteLength!==size||bytes.byteLength>limit)return reply({error:"Invalid file size."},413);
  const stored=await bucket.put(key,bytes,{httpMetadata:{contentType:type},customMetadata:{name},onlyIf:new Headers({"If-None-Match":"*"})});
  if(!stored)return reply({error:"Recording already exists."},409);
  return reply({success:true,id,kind},201);
 }
 if(request.method==="DELETE"){await bucket.delete(key);return reply({success:true});}
 return reply({error:"Method unavailable."},405);
 }catch(e){console.error("Creator media",e?.name);return reply({error:"Media library unavailable."},503);}
}
