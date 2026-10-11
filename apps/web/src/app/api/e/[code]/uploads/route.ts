import { getApp } from "@/server/app";
import { json } from "@/server/http";

/** Reserve one upload: validates the file claim + event quota, returns a short-lived signed PUT target. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const app = getApp();
  const event = await app.events.findByCaptureCode(code);
  if (!event) return json({ error: "event_not_found" }, 404);

  const input: unknown = await request.json().catch(() => null);
  const result = await app.media.initUpload(event, input);
  return result.ok ? json(result.body, result.status) : json({ error: result.error }, result.status);
}
