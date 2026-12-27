export type DeliveryCounts = { sent: number; skipped: number; failed: number };

// Response formatting for a scheduler run. The hosting layer decides when to call it.
export async function schedulerRunResponse(
  run: () => Promise<DeliveryCounts>,
): Promise<Response> {
  try {
    const counts = await run();
    return Response.json({ status: "success", ...counts });
  } catch {
    return Response.json({ status: "failed" }, { status: 500 });
  }
}
