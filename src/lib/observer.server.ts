import { canAccessFacility, getAccess } from "#/lib/auth/guard";

/** Tells the Observer who opened a socket, so it can close the sockets of a removed member. */
export const OBSERVER_USER_HEADER = "x-facilix-user-id";

const OBSERVER_PATH = /^\/api\/facility\/([^/]+)\/observer\/ws$/;

/**
 * Opens a facility's live event socket for its members. The Durable Object trusts whoever reaches it, so this is the
 * only place that checks the caller. Returns `undefined` for every other path.
 */
export async function connectObserver(
  request: Request,
  env: { DATABASE: D1Database; OBSERVER: { getByName(name: string): { fetch(request: Request): Promise<Response> } } },
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const facilityId = OBSERVER_PATH.exec(url.pathname)?.[1];
  if (!facilityId) return;

  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket.", { status: 426, headers: { Upgrade: "websocket" } });
  }
  // Browsers do not apply the same-origin policy to WebSockets, so another site could open one with a visitor's cookie.
  const origin = request.headers.get("origin");
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== url.host)) {
    return new Response("Forbidden.", { status: 403 });
  }

  const access = await getAccess(request, env.DATABASE);
  if (!access) return new Response("Unauthorized.", { status: 401 });
  if (!(await canAccessFacility(access, facilityId, env.DATABASE))) return new Response("Forbidden.", { status: 403 });

  const headers = new Headers(request.headers);
  headers.set(OBSERVER_USER_HEADER, access.userId);
  return env.OBSERVER.getByName(facilityId).fetch(new Request(request, { headers }));
}
