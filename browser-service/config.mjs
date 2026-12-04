/*
File repo: CyberCrowdRadio/cybercrowd-radio
File name: browser-service/config.mjs
Movements: Validate gateway configuration and resource boundaries.
Purpose: Supply explicit configuration for isolated browser sessions.
Does NOT: Authenticate users or launch containers.
*/
function required(env, key) {
  const value = env[key]?.trim();
  if (!value) throw new Error("Missing configuration: " + key);
  return value;
}
function integer(env, key, fallback, min, max) {
  const value = Number(env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new Error("Invalid configuration: " + key);
  return value;
}
export function loadConfig(env = process.env) {
  const origin = new URL(required(env, "RADIO_ORIGIN"));
  if (origin.protocol !== "https:" || origin.href !== origin.origin + "/")
    throw new Error("RADIO_ORIGIN must be an HTTPS origin");
  const issuer = new URL(required(env, "UIDL_ISSUER"));
  if (issuer.protocol !== "https:" || issuer.username || issuer.password)
    throw new Error("UIDL_ISSUER must use HTTPS without credentials");
  const image = required(env, "BROWSER_IMAGE");
  if (!/@sha256:[a-f0-9]{64}$/.test(image))
    throw new Error("BROWSER_IMAGE must be pinned by digest");
  return Object.freeze({
    host: "127.0.0.1",
    port: integer(env, "GATEWAY_PORT", 8088, 1024, 65535),
    radioOrigin: origin.origin,
    uidlIssuer: issuer.href,
    uidlAudience: required(env, "UIDL_AUDIENCE"),
    browserImage: image,
    maxSessions: integer(env, "MAX_SESSIONS", 2, 1, 10000),
    idleSeconds: integer(env, "IDLE_SECONDS", 900, 60, 86400),
    memoryBytes: integer(env, "BROWSER_MEMORY_MB", 3072, 1024, 16384) * 1048576,
    nanoCpus: integer(env, "BROWSER_CPUS", 2, 1, 16) * 1000000000
  });
}
