import { asc, eq, lt, ne, or, sql } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";

/**
 * How many paid AI requests one account can make per UTC day. A chat message, a media inspection, a layout import, and
 * a new scene analysis each count as one.
 */
export const DAILY_AI_REQUESTS = 200;

export const DAILY_AI_MESSAGE = "You reached today's limit for AI requests. It resets at 00:00 UTC.";

const DAY_MS = 86_400_000;

/** Returns the seconds until the daily limit resets, for a `Retry-After` header. */
export function secondsUntilReset(now = Date.now()) {
  return Math.ceil((DAY_MS - (now % DAY_MS)) / 1000);
}

/**
 * Counts one AI request against an account, and returns false when none are left today. One statement both checks and
 * counts, so requests sent together cannot pass the limit. Each account keeps one row, which starts over on a new day.
 */
export async function spendAiRequest(binding: D1Database, userId: string, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  const { aiUsage } = schema;
  const counted = await createDatabase(binding)
    .insert(aiUsage)
    .values({ userId, day, requests: 1 })
    .onConflictDoUpdate({
      target: aiUsage.userId,
      set: { day, requests: sql`case when ${aiUsage.day} = ${day} then ${aiUsage.requests} + 1 else 1 end` },
      setWhere: or(ne(aiUsage.day, day), lt(aiUsage.requests, DAILY_AI_REQUESTS)),
    })
    .returning({ requests: aiUsage.requests });
  return counted.length > 0;
}

/**
 * Counts one AI request that no one asked for, such as a scene analysis, against the facility's longest-standing
 * member. That is the person who created it, so making more facilities does not raise the limit.
 */
export async function spendFacilityAiRequest(binding: D1Database, facilityId: string, now = Date.now()) {
  const [owner] = await createDatabase(binding)
    .select({ userId: schema.facilityMember.userId })
    .from(schema.facilityMember)
    .where(eq(schema.facilityMember.facilityId, facilityId))
    .orderBy(asc(schema.facilityMember.createdAt), asc(schema.facilityMember.userId))
    .limit(1);
  return owner ? spendAiRequest(binding, owner.userId, now) : false;
}
