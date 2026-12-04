/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/admission.mjs
Movements: Consume verified UIDL tickets once and expire replay records.
Purpose: Prevent reuse of short-lived browser admission credentials.
Does NOT: Issue tickets, store social credentials, or launch containers.
*/
export function createAdmission(verifyTicket, {maxEntries = 100000, clock = () => Math.floor(Date.now()/1000)} = {}) {
  const consumed = new Map();
  function prune(now = clock()) {
    for (const [id, expiry] of consumed) {
      if (expiry <= now) consumed.delete(id);
    }
  }
  function admit(ticket) {
    const now = clock();
    const identity = verifyTicket(ticket, now);
    prune(now);
    if (consumed.has(identity.ticketId)) throw new Error("Admission ticket already used");
    if (consumed.size >= maxEntries) throw new Error("Admission temporarily unavailable");
    consumed.set(identity.ticketId, identity.expiresAt);
    return identity;
  }
  return Object.freeze({admit, prune});
}
