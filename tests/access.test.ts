import { beforeAll, describe, expect, test } from "bun:test";

import { canAccessAsset, getAccess } from "#/lib/auth/guard";
import { connectObserver, OBSERVER_USER_HEADER } from "#/lib/observer.server";

import { addFacility, addRecording, ORIGIN, signUp } from "./helpers/auth";
import { createTestD1 } from "./helpers/d1";

const database = createTestD1();
const forwarded: Array<{ facilityId: string; userId: string | null }> = [];
const env = {
  DATABASE: database.d1,
  OBSERVER: {
    getByName: (facilityId: string) => ({
      fetch: async (request: Request) => {
        forwarded.push({ facilityId, userId: request.headers.get(OBSERVER_USER_HEADER) });
        return new Response("Connected.");
      },
    }),
  },
};

let alice: { id: string; cookie: string };
let bob: { id: string; cookie: string };

beforeAll(async () => {
  alice = await signUp(database.d1, "alice");
  bob = await signUp(database.d1, "bob");
  addFacility(database, "alpha", alice.id);
  addFacility(database, "beta", bob.id);
  addRecording(database, "alpha", "alpha-video");
});

function connect(facilityId: string, headers: Record<string, string> = {}) {
  return connectObserver(
    new Request(`${ORIGIN}/api/facility/${facilityId}/observer/ws`, {
      headers: { upgrade: "websocket", origin: ORIGIN, ...headers },
    }),
    env,
  );
}

describe("live event socket", () => {
  test("refuses visitors who are not signed in", async () => {
    expect((await connect("alpha"))?.status).toBe(401);
    expect(forwarded).toHaveLength(0);
  });

  test("refuses users who are not members of the facility", async () => {
    expect((await connect("alpha", { cookie: bob.cookie }))?.status).toBe(403);
    expect((await connect("unknown", { cookie: bob.cookie }))?.status).toBe(403);
    expect(forwarded).toHaveLength(0);
  });

  test("refuses other sites and plain requests", async () => {
    const { cookie } = alice;
    expect((await connect("alpha", { cookie, origin: "https://evil.test" }))?.status).toBe(403);
    expect((await connect("alpha", { cookie, origin: "null" }))?.status).toBe(403);
    expect((await connect("alpha", { cookie, upgrade: "" }))?.status).toBe(426);
    expect(forwarded).toHaveLength(0);
  });

  test("connects a member and says who they are, whatever the client claims", async () => {
    const response = await connect("alpha", { cookie: alice.cookie, [OBSERVER_USER_HEADER]: "someone-else" });
    expect(response?.status).toBe(200);
    expect(forwarded).toEqual([{ facilityId: "alpha", userId: alice.id }]);
  });

  test("leaves every other path to the app", async () => {
    expect(await connectObserver(new Request(`${ORIGIN}/api/facility/alpha/observer/ws/more`), env)).toBeUndefined();
    expect(await connectObserver(new Request(`${ORIGIN}/overview`), env)).toBeUndefined();
  });
});

test("an asset opens only for members of a facility that uses it", async () => {
  const access = (cookie: string) => getAccess(new Request(ORIGIN, { headers: { cookie } }), database.d1);
  const [asAlice, asBob] = await Promise.all([access(alice.cookie), access(bob.cookie)]);
  if (!asAlice || !asBob) throw new Error("Both users should be signed in.");

  expect(await canAccessAsset(asAlice, "alpha-video", database.d1)).toBe(true);
  expect(await canAccessAsset(asBob, "alpha-video", database.d1)).toBe(false);
  expect(await canAccessAsset(asAlice, "unknown", database.d1)).toBe(false);
  expect(await canAccessAsset({ ...asBob, isAdmin: true }, "alpha-video", database.d1)).toBe(true);

  // An event of Bob's facility that shows the same video shares it with him.
  database.sqlite.exec(`
    INSERT INTO facility_events (id, facility_id, severity, type, message, data, created_at, updated_at)
      VALUES ('event', 'beta', 'info', 't', 'm', '{}', 0, 0);
    INSERT INTO event_attachments (id, event_id, asset_id, kind, variant, created_at)
      VALUES ('attachment', 'event', 'alpha-video', 'video', 'source-segment', 0);
  `);
  expect(await canAccessAsset(asBob, "alpha-video", database.d1)).toBe(true);
});
