// Use Radio Authority's existing verified account session for station pages.
const AUTHORITY = "https://radio-authority.cybercrowdradio.workers.dev/api/session";
const COOKIE = "__Host-ccr-station";
const COOKIE_ATTRIBUTES = "Path=/; Secure; HttpOnly; SameSite=Lax";
export const PUBLIC_PAGE = /^\/(?:index|station|song|enter|signin|signup|verify|create-account|recovery)(?:\.html)?\/?$/;

async function checkStationSession(authority, session) {
  if (typeof session !== "string" || !/^[A-Za-z0-9_-]{1,2048}$/.test(session)) return null;
  const response = await authority.fetch(AUTHORITY, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Radio Authority session check unavailable");
  const account = await response.json();
  return account?.success === true && account.email && account.stageName ? account : null;
}

export async function stationAccess(request, url, authority) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (request.method !== "POST") {
    headers.set("Allow", "POST");
    return new Response(null, { status: 405, headers });
  }
  if (request.headers.get("Origin") !== url.origin) {
    return Response.json({ success: false }, { status: 403, headers });
  }
  const body = await request.json().catch(() => null);
  if (body?.signOut === true) {
    headers.set("Set-Cookie", `${COOKIE}=; ${COOKIE_ATTRIBUTES}; Max-Age=0`);
    return Response.json({ success: true }, { headers });
  }
  let account;
  try {
    account = await checkStationSession(authority, body?.session);
  } catch {
    return Response.json({ success: false }, { status: 503, headers });
  }
  if (!account) {
    headers.set("Set-Cookie", `${COOKIE}=; ${COOKIE_ATTRIBUTES}; Max-Age=0`);
    return Response.json({ success: false }, { status: 401, headers });
  }
  headers.set("Set-Cookie", `${COOKIE}=${body.session}; ${COOKIE_ATTRIBUTES}; Max-Age=86400`);
  return Response.json(account, { headers });
}

export async function gateStationPage(request, url, authority) {
  if (url.pathname === "/" || PUBLIC_PAGE.test(url.pathname)) return null;
  const session = (request.headers.get("Cookie") || "")
    .match(/(?:^|;\s*)__Host-ccr-station=([^;]*)/)?.[1];
  if (session) {
    try {
      if (await checkStationSession(authority, session)) return null;
    } catch {
      return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  }
  const entry = new URL("/station", url);
  entry.searchParams.set("return", url.pathname + url.search);
  return new Response(null, {
    status: 302,
    headers: { "Location": entry.href, "Cache-Control": "no-store" },
  });
}
