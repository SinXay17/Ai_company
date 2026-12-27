import { handleScheduledRun } from "./handler.ts";

Deno.serve((request: Request) => {
  if (request.method === "GET") return Response.json({ status: "ready" });
  if (request.method !== "POST") return Response.json({ status: "method-not-allowed" }, { status: 405 });
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key || request.headers.get("authorization") !== "Bearer " + key) {
    return Response.json({ status: "unauthorized" }, { status: 401 });
  }
  return handleScheduledRun();
});
