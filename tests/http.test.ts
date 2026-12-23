import { describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";

import { errorResponse, HttpError, readBody, secureResponse, SECURITY_HEADERS } from "#/lib/http.server";
import { limitAuthRequest } from "#/lib/rate-limit.server";

describe("security headers", () => {
  test("are added without replacing a route's own", () => {
    const response = secureResponse(new Response("ok", { headers: { "Referrer-Policy": "no-referrer" }, status: 201 }));
    expect(response.status).toBe(201);
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  test("leave a WebSocket upgrade untouched", () => {
    // Only Workers can construct a 101 response, which also carries the socket.
    const upgrade = { status: 101 } as Response;
    expect(secureResponse(upgrade)).toBe(upgrade);
  });

  test("match the ones static assets get", () => {
    const file = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(file).toContain(`${name}: ${value}`);
  });
});

test("only errors meant for users keep their message", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {});
  const shown = errorResponse("test_failed", new HttpError(409, "Already a member."));
  expect(shown.status).toBe(409);
  expect(await shown.json()).toEqual({ error: "Already a member." });
  expect(log).not.toHaveBeenCalled();

  const hidden = errorResponse("test_failed", new Error("Failed query: insert ... params: secret@example.test"));
  expect(hidden.status).toBe(500);
  expect(await hidden.text()).not.toContain("secret");
  expect(log.mock.calls.flat().join()).toContain("test_failed");
  expect(log.mock.calls.flat().join()).not.toContain("secret");
  log.mockRestore();
});

test("a body over the limit is refused, whatever size it declares", async () => {
  const request = (headers: Record<string, string> = {}) =>
    new Request("http://facilix.test", { method: "POST", body: "x".repeat(100), headers });
  expect(await (await readBody(request(), 100)).text()).toHaveLength(100);
  await expect(readBody(request(), 99)).rejects.toThrow("too large");
  await expect(readBody(request({ "content-length": "1000" }), 500)).rejects.toThrow("too large");
});

describe("sign-in rate limit", () => {
  const request = (path: string, ip = "203.0.113.7", method = "POST") =>
    new Request(`http://facilix.test/api/auth${path}`, { method, headers: ip ? { "cf-connecting-ip": ip } : {} });

  test("answers 429 once an IP is over the limit", async () => {
    const keys: string[] = [];
    const limiter = { limit: async ({ key }: { key: string }) => ({ success: keys.push(key) <= 1 }) };
    expect(await limitAuthRequest(request("/sign-in/email"), limiter)).toBeUndefined();
    const response = await limitAuthRequest(request("/sign-up/email"), limiter);
    expect(response?.status).toBe(429);
    expect(response?.headers.get("Retry-After")).toBe("60");
    expect(keys).toEqual(["203.0.113.7", "203.0.113.7"]);

    await limitAuthRequest(request("/get-session"), limiter);
    await limitAuthRequest(request("/sign-in/email", "203.0.113.7", "GET"), limiter);
    await limitAuthRequest(request("/sign-in/email", ""), limiter);
    expect(keys).toHaveLength(2);
  });

  test("allows the request when the limiter fails", async () => {
    const log = spyOn(console, "error").mockImplementation(() => {});
    const broken = { limit: () => Promise.reject(new Error("Unavailable.")) };
    expect(await limitAuthRequest(request("/sign-in/email"), broken)).toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});
