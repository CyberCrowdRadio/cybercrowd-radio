/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/identity.mjs
Movements: Verify signed browser admission tickets.
Purpose: Bind browser admission to an authenticated UIDL.
Does NOT: Issue tickets, collect passwords, or create browser sessions.
*/
import {createPublicKey, verify} from "node:crypto";

export function createIdentityVerifier(config, publicKeyPem) {
  const key = createPublicKey(publicKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Ed25519 key required");
  return function verifyTicket(ticket, now = Math.floor(Date.now() / 1000)) {
    if (typeof ticket !== "string" || ticket.length > 8192) throw new Error("Invalid ticket");
    const parts = ticket.split(".");
    if (parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p)))
      throw new Error("Invalid ticket encoding");
    const [header, payload, signature] = parts;
    const h = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    if (h.alg !== "EdDSA" || h.crit !== undefined) throw new Error("Unsupported ticket");
    if (!verify(null, Buffer.from(header + "." + payload), key, Buffer.from(signature, "base64url")))
      throw new Error("Invalid signature");
    const c = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (c.iss !== config.uidlIssuer || c.aud !== config.uidlAudience ||
        typeof c.sub !== "string" || !c.sub.trim() || c.sub.length > 256 ||
        typeof c.jti !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(c.jti) ||
        !Number.isSafeInteger(c.iat) || !Number.isSafeInteger(c.exp) ||
        c.iat > now + 5 || c.exp <= now || c.exp <= c.iat || c.exp - c.iat > 60 ||
        (c.nbf !== undefined && (!Number.isSafeInteger(c.nbf) || c.nbf > now)))
      throw new Error("Invalid or expired browser admission ticket");
    return Object.freeze({uidl:c.sub, ticketId:c.jti, expiresAt:c.exp});
  };
}
