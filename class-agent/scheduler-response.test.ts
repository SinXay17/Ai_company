import { strict as assert } from "node:assert";
import { test } from "node:test";
import { schedulerRunResponse } from "../supabase/functions/_shared/class-scheduler/run-response";

test("scheduled run returns delivery counts", async () => {
  const response = await schedulerRunResponse(async () => ({ sent: 1, skipped: 2, failed: 0 }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "success", sent: 1, skipped: 2, failed: 0 });
});

test("scheduled run returns failure without exposing error details", async () => {
  const response = await schedulerRunResponse(async () => { throw new Error("simulated failure"); });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { status: "failed" });
});
