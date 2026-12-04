/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/ticket-issuer.mjs
Movements: Sign short-lived browser admission tickets for verified UIDL identities.
Purpose: Provide a server-side signing primitive for the existing identity authority.
Does NOT: Verify existing radio sessions or expose a public signing endpoint.
*/
import {createPrivateKey, randomBytes, sign} from "node:crypto";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
export function createTicketIssuer(config, privateKeyPem, clock = () => Math.floor(Date.now()/1000)) {
  const key = createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Ed25519 key required");
  return function issueForVerifiedIdentity(identity) {
    const uidl = identity?.uidl;
    if (typeof uidl !== "string" || !uidl.trim() || uidl.length > 256)
      throw new Error("Verified UIDL required");
    const now = clock();
    const header = encode({alg:"EdDSA",typ:"JWT"});
    const payload = encode({
      iss:config.uidlIssuer, aud:config.uidlAudience, sub:uidl,
      jti:randomBytes(24).toString("base64url"), iat:now, exp:now+60
    });
    const input = header+"."+payload;
    return input+"."+sign(null,Buffer.from(input),key).toString("base64url");
  };
}
