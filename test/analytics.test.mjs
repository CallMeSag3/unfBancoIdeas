import assert from "node:assert/strict";
import test from "node:test";
import { createdAtBounds, dailyCountsForRange } from "../src/analytics.mjs";

test("uses inclusive calendar days in Colombia time for Supabase filters", () => {
  assert.deepEqual(createdAtBounds("2026-12-01", "2026-12-01"), {
    start: "2026-12-01T05:00:00.000Z",
    end: "2026-12-02T05:00:00.000Z",
  });
});

test("groups created_at by Colombia day and includes days with no proposals", () => {
  const result = dailyCountsForRange("2026-12-01", "2026-12-03", [
    { created_at: "2026-12-01T05:30:00.000Z" },
    { created_at: "2026-12-02T04:30:00.000Z" },
    { created_at: "2026-12-03T06:00:00.000Z" },
  ]);
  assert.deepEqual(result, [
    { date: "2026-12-01", count: 2 },
    { date: "2026-12-02", count: 0 },
    { date: "2026-12-03", count: 1 },
  ]);
});
