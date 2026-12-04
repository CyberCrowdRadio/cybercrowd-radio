/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/server.mjs
Movements: Connect browser service modules and authenticated admission routes.
Purpose: Run the private browser gateway behind a TLS reverse proxy.
Does NOT: Issue UIDL tickets or configure public TLS.
*/
import http from "node:http";
import {readFileSync} from "node:fs";
import {loadConfig} from "./config.mjs";
import {createIdentityVerifier} from "./identity.mjs";
import {createAdmission} from "./admission.mjs";
import {createProfileRegistry} from "./profiles.mjs";
import {assertProfileMount, profileRoot} from "./profile-storage.mjs";
import {createRuntime} from "./runtime.mjs";
import {createSessions} from "./sessions.mjs";
import {createSessionAuth} from "./session-auth.mjs";
import {createGateway} from "./gateway.mjs";

const config = loadConfig();
assertProfileMount(profileRoot);
const browserOrigin = new URL(process.env.BROWSER_ORIGIN);
if (browserOrigin.protocol !== "https:" || browserOrigin.href !== browserOrigin.origin+"/" ||
    browserOrigin.origin === config.radioOrigin) throw Error("Separate HTTPS browser origin required");
const admission = createAdmission(createIdentityVerifier(config, readFileSync(process.env.UIDL_PUBLIC_KEY_FILE)));
const profiles = createProfileRegistry(readFileSync(process.env.PROFILE_KEY_FILE));
const sessions = createSessions({config, profiles, runtime:createRuntime(config)});
const auth = createSessionAuth();
const gateway = createGateway({sessions,authenticate:auth.authenticate,browserOrigin:browserOrigin.origin});
const expiredCookie = "__Host-cc-browser=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0";
function reply(res,status,data,headers={}) {
  res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store",...headers});
  res.end(JSON.stringify(data));
}
async function body(req) {
  let size=0;
  const chunks=[];
  for await (const chunk of req) {
    size+=chunk.length;
    if(size>16384) throw Error("Request too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
function initialUrl(value) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 4096 || /[\s\x00-\x1f\x7f]/u.test(value))
    throw Error("Invalid browser destination");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw Error("Invalid browser destination");
  return url.href;
}
const server=http.createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,browserOrigin).pathname;
    if (path === "/_cc/admit" || path === "/_cc/close") {
      if (req.headers.origin === config.radioOrigin) {
        res.setHeader("Access-Control-Allow-Origin",config.radioOrigin);
        res.setHeader("Access-Control-Allow-Credentials","true");
        res.setHeader("Vary","Origin");
        if (req.method === "OPTIONS") {
          res.writeHead(204,{"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Cache-Control":"no-store"});
          return res.end();
        }
      }
    }
    if(path==="/_cc/admit" && req.method==="POST") {
      if(req.headers.origin!==browserOrigin.origin && req.headers.origin!==config.radioOrigin)
        return reply(res,403,{error:"Invalid origin"});
      const data=await body(req);
      const url=initialUrl(data.url);
      const identity=admission.admit(data.ticket);
      const slot=data.slot ?? profiles.createSlot();
      const session=await sessions.open(identity,slot,url);
      return reply(res,201,{slot:session.slot,url},{"Set-Cookie":auth.issue(identity.uidl,session.id)});
    }
    if(path==="/_cc/close" && req.method==="POST") {
      if(req.headers.origin!==browserOrigin.origin && req.headers.origin!==config.radioOrigin) return reply(res,403,{error:"Invalid origin"});
      let identity;
      try { identity=auth.authenticate(req); } catch {
        return reply(res,200,{closed:true},{"Set-Cookie":expiredCookie});
      }
      await sessions.close(identity.uidl,identity.sessionId);
      auth.revoke(identity.sessionId);
      return reply(res,200,{closed:true},{"Set-Cookie":expiredCookie});
    }
    if(path.startsWith("/_cc/")) return reply(res,404,{error:"Unknown route"});
    gateway.web(req,res);
  } catch {
    if(!res.headersSent) reply(res,400,{error:"Browser request unsuccessful"});
    else res.end();
  }
});
server.on("upgrade",(req,socket,head)=>gateway.upgrade(req,socket,head));
setInterval(()=>{admission.prune();auth.prune();sessions.sweep().catch(()=>{});},30000).unref();
server.listen(config.port,config.host);
