import { expect, test } from "bun:test";

import { DAILY_AI_REQUESTS, secondsUntilReset, spendAiRequest, spendFacilityAiRequest } from "#/lib/ai-usage.server";

import { createTestD1 } from "./helpers/d1";

const NOW = Date.UTC(2026, 11, 24, 23, 59, 0);
const TOMORROW = NOW + 60_000;

function fixture() {
  const { d1, sqlite } = createTestD1();
  for (const id of ["ann", "bob"]) {
    sqlite
      .query("INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, 0, 0)")
      .run(id, id, `${id}@example.test`);
  }
  for (const id of ["one", "two", "empty"]) {
    sqlite
      .query("INSERT INTO facilities (id, name, data, created_at, updated_at) VALUES (?, ?, '{}', 0, 0)")
      .run(id, id);
  }
  const join = (facilityId: string, userId: string, createdAt: number) =>
    sqlite
      .query("INSERT INTO facility_members (facility_id, user_id, created_at) VALUES (?, ?, ?)")
      .run(facilityId, userId, createdAt);
  const used = (userId: string) =>
    (sqlite.query("SELECT requests FROM ai_usage WHERE user_id = ?").get(userId) as { requests: number } | null)
      ?.requests;
  const spend = (userId: string, requests: number) =>
    sqlite.query("INSERT INTO ai_usage (user_id, day, requests) VALUES (?, '2026-12-24', ?)").run(userId, requests);
  return { d1, sqlite, join, used, spend };
}

test("allows exactly the daily number of requests, even when they arrive together", async () => {
  const { d1, used } = fixture();
  const results = await Promise.all(
    Array.from({ length: DAILY_AI_REQUESTS + 5 }, () => spendAiRequest(d1, "ann", NOW)),
  );
  expect(results.filter(Boolean)).toHaveLength(DAILY_AI_REQUESTS);
  expect(used("ann")).toBe(DAILY_AI_REQUESTS);
  expect(await spendAiRequest(d1, "bob", NOW)).toBe(true);
});

test("starts over at midnight UTC in the same row", async () => {
  const { d1, spend, used, sqlite } = fixture();
  spend("ann", DAILY_AI_REQUESTS);
  expect(await spendAiRequest(d1, "ann", NOW)).toBe(false);
  expect(secondsUntilReset(NOW)).toBe(60);
  expect(await spendAiRequest(d1, "ann", TOMORROW)).toBe(true);
  expect(used("ann")).toBe(1);
  expect(sqlite.query("SELECT * FROM ai_usage").all()).toHaveLength(1);
});

test("counts every facility's scene analyses toward the account that created it", async () => {
  const { d1, join, spend, used } = fixture();
  join("one", "bob", 2);
  join("one", "ann", 1);
  join("two", "ann", 3);
  spend("ann", DAILY_AI_REQUESTS - 1);
  expect(await spendFacilityAiRequest(d1, "one", NOW)).toBe(true);
  expect(await spendFacilityAiRequest(d1, "two", NOW)).toBe(false);
  expect(used("bob")).toBeUndefined();
  expect(await spendFacilityAiRequest(d1, "empty", NOW)).toBe(false);
});

test("forgets the count with the account", async () => {
  const { d1, sqlite } = fixture();
  await spendAiRequest(d1, "ann", NOW);
  sqlite.query("DELETE FROM users WHERE id = 'ann'").run();
  expect(sqlite.query("SELECT * FROM ai_usage").all()).toHaveLength(0);
});
