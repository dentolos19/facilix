import { and, eq, sql } from "drizzle-orm";

import { createAuth } from "#/lib/auth/server";
import { createDatabase, schema } from "#/lib/database";

export interface AccessContext {
  userId: string;
  isAdmin: boolean;
}

/** Reads who sent the request from its session cookie, or `null` when nobody is signed in. */
export async function getAccess(request: Request, binding: D1Database): Promise<AccessContext | null> {
  const session = await createAuth(binding).api.getSession({ headers: request.headers });
  return session ? { userId: session.user.id, isAdmin: session.user.role === "admin" } : null;
}

/** Whether the user belongs to the facility. Admins can open every facility. */
export async function canAccessFacility(access: AccessContext, facilityId: string, binding: D1Database) {
  if (access.isAdmin) return true;
  const [member] = await createDatabase(binding)
    .select({ userId: schema.facilityMember.userId })
    .from(schema.facilityMember)
    .where(and(eq(schema.facilityMember.facilityId, facilityId), eq(schema.facilityMember.userId, access.userId)))
    .limit(1);
  return member !== undefined;
}

/** Whether a recording, detection frame, or event of one of the user's facilities uses the asset. */
export async function canAccessAsset(access: AccessContext, assetId: string, binding: D1Database) {
  if (access.isAdmin) return true;
  const [member] = await createDatabase(binding)
    .select({ facilityId: schema.facilityMember.facilityId })
    .from(schema.facilityMember)
    .where(
      and(
        eq(schema.facilityMember.userId, access.userId),
        sql`${schema.facilityMember.facilityId} in (
          select facility_id from video_segments where asset_id = ${assetId}
          union select facility_id from video_frames where asset_id = ${assetId}
          union select facility_events.facility_id from event_attachments
            join facility_events on facility_events.id = event_attachments.event_id
            where event_attachments.asset_id = ${assetId}
        )`,
      ),
    )
    .limit(1);
  return member !== undefined;
}
