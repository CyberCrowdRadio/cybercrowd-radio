// Use Radio Authority's existing verified account session for station pages.
const AUTHORITY = "https://radio-authority.cybercrowdradio.workers.dev";
const SESSION = AUTHORITY + "/api/session";
const COOKIE = "__Host-ccr-station";
const COOKIE_ATTRIBUTES = "Path=/; Secure; HttpOnly; SameSite=Lax";
export const PUBLIC_PAGE = /^\/(?:index|station|song|enter|signin|signup|verify|create-account|recovery)(?:\.html)?\/?$/;

async function checkStationSession(authority, session) {
  if (typeof session !== "string" || !/^[A-Za-z0-9_-]{1,2048}$/.test(session)) return null;
  const response = await authority.fetch(SESSION, {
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
  // An old browser token is not proof of a new sign-in.
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" || !password || password.length > 1024) {
    return Response.json({ success: false, error: "Enter your email and password." }, { status: 400, headers });
  }
  let account, signedIn;
  try {
    const response = await authority.fetch(AUTHORITY + "/api/sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(15000),
    });
    signedIn = await response.json();
    if (!response.ok || signedIn?.success !== true || !signedIn.session) {
      return Response.json({ success: false, error: signedIn?.error || "Sign-in failed." },
        { status: 401, headers });
    }
    account = await checkStationSession(authority, signedIn.session);
  } catch {
    return Response.json({ success: false, error: "authority-unreachable" }, { status: 503, headers });
  }
  if (!account || account.email !== email) {
    headers.set("Set-Cookie", `${COOKIE}=; ${COOKIE_ATTRIBUTES}; Max-Age=0`);
    return Response.json({ success: false, error: "Sign-in could not be confirmed." }, { status: 401, headers });
  }
  // The worker alone establishes access. Session cookie is not JS-readable.
  headers.set("Set-Cookie", `${COOKIE}=${signedIn.session}; ${COOKIE_ATTRIBUTES}`);
  // Existing station account modules still need the freshly issued session.
  return Response.json({ ...account, session: signedIn.session, projectName: signedIn.projectName || account.projectName || "" }, { headers });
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
