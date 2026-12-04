/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/profiles.mjs
Movements: Derive stable isolated profile identifiers for individual UIDL account slots.
Purpose: Keep persistent browser profiles separated without exposing raw UIDL identifiers.
Does NOT: Encrypt storage, authenticate users, or collect social passwords.
*/
import {createHmac, randomBytes} from "node:crypto";

export function createProfileRegistry(secret) {
  if (!Buffer.isBuffer(secret) || secret.length < 32)
    throw new Error("Profile derivation key must contain at least 32 bytes");
  const key = Buffer.from(secret);
  function resolve(uidl, slot) {
    if (typeof uidl !== "string" || !uidl.trim() || uidl.length > 256)
      throw new Error("Invalid UIDL");
    if (typeof slot !== "string" || !/^[a-f0-9]{32}$/.test(slot))
      throw new Error("Invalid browser profile slot");
    const id = createHmac("sha256", key)
      .update(JSON.stringify(["cc-browser-profile-v1", uidl, slot]))
      .digest("hex");
    return Object.freeze({
      id,
      volume: "cc-browser-profile-" + id,
      slot
    });
  }
  function createSlot() {
    return randomBytes(16).toString("hex");
  }
  return Object.freeze({resolve, createSlot});
}
