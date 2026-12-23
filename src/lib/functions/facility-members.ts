import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, eq, ne } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { HttpError, logError } from "#/lib/http.server";

export interface FacilityMemberRow {
  userId: string;
  userName: string;
  userEmail: string;
  role: string;
}

export const getFacilityMembers = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }): Promise<FacilityMemberRow[]> => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);

    const rows = await db
      .select({
        userId: schema.facilityMember.userId,
        userName: schema.user.name,
        userEmail: schema.user.email,
        role: schema.user.role,
      })
      .from(schema.facilityMember)
      .innerJoin(schema.user, eq(schema.facilityMember.userId, schema.user.id))
      .where(eq(schema.facilityMember.facilityId, data.facilityId));

    return rows;
  });

export const addFacilityMember = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; email: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (!data.email || typeof data.email !== "string") throw new Error("Email is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);

    const [user] = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, data.email.trim().toLowerCase()))
      .limit(1);

    if (!user) throw new HttpError(404, "No account uses that email address.");

    const added = await db
      .insert(schema.facilityMember)
      .values({ facilityId: data.facilityId, userId: user.id })
      .onConflictDoNothing()
      .returning({ userId: schema.facilityMember.userId });
    if (added.length === 0) throw new HttpError(409, "This person is already a member.");

    return { success: true };
  });

export const removeFacilityMember = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; userId: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (!data.userId) throw new Error("User ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);

    const others = await db.$count(
      schema.facilityMember,
      and(eq(schema.facilityMember.facilityId, data.facilityId), ne(schema.facilityMember.userId, data.userId)),
    );
    if (others === 0) {
      throw new HttpError(409, "A facility needs at least one member. Add someone else first, or delete the facility.");
    }

    await db
      .delete(schema.facilityMember)
      .where(and(eq(schema.facilityMember.facilityId, data.facilityId), eq(schema.facilityMember.userId, data.userId)));
    try {
      await env.OBSERVER.getByName(data.facilityId).disconnectUser(data.userId);
    } catch (error) {
      logError("observer_disconnect_failed", error, { facilityId: data.facilityId, userId: data.userId });
    }

    return { success: true };
  });
