import { getApp, getWorker } from "@/server/app";
import { json } from "@/server/http";

/** Verify the stored bytes (exists, size, photo signature). Idempotent. The only source of "saved". */
export async function POST(_request: Request, { params }: { params: Promise<{ code: string; id: string }> }) {
  const { code, id } = await params;
  const app = getApp();
  const event = await app.events.findByCaptureCode(code);
  if (!event) return json({ error: "event_not_found" }, 404);

  const result = await app.media.finalizeUpload(event, id);
  // Derivatives are generated in the background; the guest's success never waits for them.
  if (result.ok) getWorker().nudge();
  return result.ok ? json(result.body, result.status) : json({ error: result.error }, result.status);
}
