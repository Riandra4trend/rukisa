import type { NextRequest } from "next/server";
import { getApp } from "@/server/app";
import { isExportId } from "@/server/exports/export-service";
import { authorizeHostEvent, privateJson } from "@/server/route-auth";

const NO_STORE = { "Cache-Control": "private, no-store" };

type Params = { params: Promise<{ eventId: string; exportId: string }> };

/**
 * Protected archive download. Every request (including each resumed byte range) re-checks the
 * host session, event ownership, readiness, expiry and that no photo inside was deleted.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const { eventId, exportId } = await params;
  const auth = await authorizeHostEvent(request, eventId, { mutation: false });
  if (auth.error) return auth.error;
  if (!isExportId(exportId)) return privateJson({ error: "not_found" }, 404);

  const result = await getApp().exports.openDownload(auth.event.id, exportId, {
    range: request.headers.get("range"),
    ifRange: request.headers.get("if-range"),
  });
  if (result.ok) {
    return new Response(result.body, { status: result.status, headers: { ...NO_STORE, ...result.headers } });
  }
  if (result.status === 410 && request.headers.get("accept")?.includes("text/html")) {
    // A stale "Unduh" link in an open tab: back to the gallery, which explains what happened.
    const url = new URL(`/host/events/${auth.event.id}/photos?arsip=tidak-tersedia#unduh-arsip`, request.url);
    return new Response(null, { status: 303, headers: { ...NO_STORE, Location: url.pathname + url.search + url.hash } });
  }
  if (result.status === 416) return new Response(null, { status: 416, headers: { ...NO_STORE, ...result.headers } });
  return privateJson({ error: result.status === 404 ? "not_found" : "export_unavailable", state: result.state }, result.status);
}
