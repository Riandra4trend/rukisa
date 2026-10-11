import type { NextRequest } from "next/server";
import { getApp } from "@/server/app";
import { isExportId } from "@/server/exports/export-service";
import { authorizeHostEvent, privateJson } from "@/server/route-auth";

/** Status of one export: queued, processing (with real progress), ready, failed, expired, invalidated. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ eventId: string; exportId: string }> }) {
  const { eventId, exportId } = await params;
  const auth = await authorizeHostEvent(request, eventId, { mutation: false });
  if (auth.error) return auth.error;
  const summary = isExportId(exportId) ? await getApp().exports.get(auth.event.id, exportId) : null;
  return summary ? privateJson({ export: summary }) : privateJson({ error: "not_found" }, 404);
}
