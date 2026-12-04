/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/sessions.mjs
Movements: Manage browser session creation, ownership, expiration and teardown.
Purpose: Coordinate isolated browser instances with persistent profile identities.
Does NOT: Implement container execution, storage encryption or HTTP routing.
*/
import {randomBytes} from "node:crypto";

export function createSessions({config, profiles, runtime, clock = Date.now}) {
  const sessions = new Map();
  const occupied = new Map();
  let sweeping = false;
  async function open(identity, slot, url) {
    const profile = profiles.resolve(identity.uidl, slot);
    if (occupied.has(profile.id)) throw new Error("Profile already in use");
    if (sessions.size >= config.maxSessions) throw new Error("Browser capacity reached");
    const id = randomBytes(32).toString("hex");
    const record = {id, uidl:identity.uidl, profile, state:"starting", touched:clock()};
    sessions.set(id, record);
    occupied.set(profile.id, id);
    try {
      record.instance = await runtime.start(profile, id, url);
      record.state = "ready";
      record.touched = clock();
      return {id, slot};
    } catch (error) {
      sessions.delete(id);
      occupied.delete(profile.id);
      throw error;
    }
  }
  function access(uidl, id) {
    const record = sessions.get(id);
    if (!record || record.uidl !== uidl || record.state !== "ready")
      throw new Error("Browser session unavailable");
    if (clock() - record.touched >= config.idleSeconds * 1000)
      throw new Error("Browser session expired");
    record.touched = clock();
    return record.instance;
  }
  async function close(uidl, id) {
    const record = sessions.get(id);
    if (!record) return;
    if (record.uidl !== uidl) throw new Error("Browser session unavailable");
    if (record.state === "starting" || record.state === "stopping")
      throw new Error("Browser session transition in progress");
    record.state = "stopping";
    try {
      await runtime.stop(record.instance);
      sessions.delete(id);
      occupied.delete(record.profile.id);
    } catch (error) {
      record.state = "failed";
      throw error;
    }
  }
  async function sweep() {
    if (sweeping) return;
    sweeping = true;
    try {
      const expired = [...sessions.values()].filter(r =>
        r.state === "failed" || (r.state === "ready" && clock() - r.touched >= config.idleSeconds * 1000));
      return await Promise.allSettled(expired.map(r => close(r.uidl, r.id)));
    } finally { sweeping = false; }
  }
  return Object.freeze({open, access, close, sweep});
}
