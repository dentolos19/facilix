import type { createTestD1 } from "./d1";

export const ORIGIN = "http://facilix.test";
process.env.BETTER_AUTH_SECRET ??= "a-secret-that-only-the-tests-use-0123456789";
process.env.BETTER_AUTH_URL ??= ORIGIN;

const { createAuth } = await import("#/lib/auth/server");

/** Signs a new user up through Better Auth and returns their ID and session cookie. */
export async function signUp(d1: D1Database, name: string) {
  const response = await createAuth(d1).handler(
    new Request(`${ORIGIN}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ name, email: `${name}@example.test`, password: "correct-horse-battery" }),
    }),
  );
  if (!response.ok) throw new Error(`Sign-up returned ${response.status}: ${await response.text()}`);
  const { user } = (await response.json()) as { user: { id: string } };
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";", 1)[0])
    .join("; ");
  return { id: user.id, cookie };
}

/** Adds a facility with one camera, whose ID is `<id>-camera`. */
export function addFacility({ sqlite }: ReturnType<typeof createTestD1>, id: string, userId: string) {
  sqlite.query("INSERT INTO facilities (id, name, data, created_at, updated_at) VALUES (?, ?, '{}', 0, 0)").run(id, id);
  sqlite.query("INSERT INTO facility_members (facility_id, user_id, created_at) VALUES (?, ?, 0)").run(id, userId);
  sqlite
    .query(
      `INSERT INTO facility_devices (id, facility_id, name, type, status, data, created_at, updated_at)
       VALUES (?, ?, 'Camera', 'CCTV', 'online', '{}', 0, 0)`,
    )
    .run(`${id}-camera`, id);
}

/** Records a segment of the facility's camera, stored as `assetId`. */
export function addRecording(
  { sqlite }: ReturnType<typeof createTestD1>,
  facilityId: string,
  assetId: string,
  deviceId = `${facilityId}-camera`,
) {
  sqlite
    .query(
      `INSERT INTO assets (id, name, type, size, hash, created_at, updated_at) VALUES (?, ?, 'video/mp4', 1, '', 0, 0)`,
    )
    .run(assetId, assetId);
  sqlite
    .query(
      `INSERT INTO video_segments (id, asset_id, facility_id, device_id, data, started_at, created_at)
       VALUES (?, ?, ?, ?, '{}', 0, 0)`,
    )
    .run(`segment-${assetId}`, assetId, facilityId, deviceId);
}
