import type { NextRequest } from "next/server";
import { getApp, getExportWorker } from "@/server/app";
import { authorizeHostEvent, privateJson } from "@/server/route-auth";

type Params = { params: Promise<{ eventId: string }> };

/** Both export options (all photos, favorites) with eligible counts and their latest export. */
export async function GET(request: NextRequest, { params }: Params) {
  const auth = await authorizeHostEvent(request, (await params).eventId, { mutation: false });
  if (auth.error) return auth.error;
  return privateJson({ options: await getApp().exports.options(auth.event.id) });
}

/**
 * { scope: "all" | "favorites" } → 202 with a new queued export, or 200 with the export already
 * being prepared (or still valid). The archive is built by the worker, never in this request.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const auth = await authorizeHostEvent(request, (await params).eventId, { mutation: true });
  if (auth.error) return auth.error;
  const body = (await request.json().catch(() => null)) as { scope?: unknown } | null;
  const result = await getApp().exports.request(auth.event.id, auth.event.hostId, body?.scope);
  if (!result.ok) return privateJson({ error: result.error }, result.status);
  if (result.created) getExportWorker().nudge();
  return privateJson({ export: result.export }, result.created ? 202 : 200);
}
