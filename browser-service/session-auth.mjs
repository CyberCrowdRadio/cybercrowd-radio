/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/session-auth.mjs
Movements: Issue and verify opaque browser session credentials.
Purpose: Authenticate browser gateway requests without exposing UIDL.
Does NOT: Store social passwords or issue UIDL admission tickets.
*/
import {randomBytes, createHash} from "node:crypto";
const digest = token => createHash("sha256").update(token).digest("hex");
export function createSessionAuth({ttlSeconds = 28800, clock = Date.now} = {}) {
  const records = new Map();
  const bySession = new Map();
  function revoke(sessionId) {
    const key = bySession.get(sessionId);
    if (key) records.delete(key);
    bySession.delete(sessionId);
  }
  function issue(uidl, sessionId) {
    if (typeof uidl !== "string" || !uidl.trim() || !/^[a-f0-9]{64}$/.test(sessionId))
      throw new Error("Invalid session identity");
    revoke(sessionId);
    const token = randomBytes(32).toString("hex");
    const key = digest(token);
    records.set(key, {uidl, sessionId, expiresAt:clock()+ttlSeconds*1000});
    bySession.set(sessionId,key);
    return "__Host-cc-browser="+token+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="+ttlSeconds;
  }
  function authenticate(req) {
    const matches = String(req.headers.cookie || "").split(";").map(v=>v.trim())
      .filter(v=>v.startsWith("__Host-cc-browser="));
    if (matches.length !== 1) throw new Error("Missing or ambiguous session credential");
    const token = matches[0].slice("__Host-cc-browser=".length);
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Invalid session credential");
    const record = records.get(digest(token));
    if (!record) throw new Error("Unknown session credential");
    if (record.expiresAt <= clock()) {
      revoke(record.sessionId);
      throw new Error("Expired session credential");
    }
    return Object.freeze({uidl:record.uidl,sessionId:record.sessionId});
  }
  function prune() {
    for (const record of records.values()) if (record.expiresAt <= clock()) revoke(record.sessionId);
  }
  return Object.freeze({issue,authenticate,revoke,prune});
}
