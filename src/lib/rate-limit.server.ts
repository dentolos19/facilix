import { logError } from "#/lib/http.server";

// The endpoints that take a password, which a bot can try again and again.
const CREDENTIAL_PATHS = new Set(["/api/auth/sign-in/email", "/api/auth/sign-up/email"]);

/** Counts a request against its key. A limiter that fails allows the request, so an outage never locks users out. */
export async function withinLimit(limiter: Pick<RateLimit, "limit">, key: string) {
  try {
    return (await limiter.limit({ key })).success;
  } catch (error) {
    logError("rate_limit_failed", error);
    return true;
  }
}

/** Returns a 429 response when a client IP sent too many sign-in or sign-up requests. `alchemy dev` sends no IP. */
export async function limitAuthRequest(request: Request, limiter: Pick<RateLimit, "limit">) {
  const ip = request.headers.get("cf-connecting-ip");
  if (request.method !== "POST" || !ip || !CREDENTIAL_PATHS.has(new URL(request.url).pathname)) return;
  if (await withinLimit(limiter, ip)) return;
  return Response.json(
    { code: "RATE_LIMITED", message: "Too many attempts. Wait a minute and try again." },
    { headers: { "Retry-After": "60" }, status: 429 },
  );
}
