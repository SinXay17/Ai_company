import { schedulerRunResponse } from "../_shared/class-scheduler/run-response.ts";
import { runScheduler } from "./scheduler.ts";

export function handleScheduledRun(): Promise<Response> {
  const mode = Deno.env.get("CLASS_SCHEDULER_MODE") ?? "preview";
  if (mode !== "preview" && mode !== "live") {
    return Promise.resolve(Response.json({ status: "invalid-mode" }, { status: 503 }));
  }
  return schedulerRunResponse(() => runScheduler(mode));
}
