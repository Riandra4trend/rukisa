import type { NextRequest } from "next/server";
import { currentHost, getApp } from "@/server/app";
import { HOST_SESSION_COOKIE } from "@/server/host-auth";

const NO_STORE = { "Cache-Control": "private, no-store" };
// Derivatives are small and immutable per media; a short private cache keeps gallery paging fast.
const DERIVATIVE_CACHE = { "Cache-Control": "private, max-age=600" };

type Params = { params: Promise<{ eventId: string; mediaId: string }> };

/**
 * Authorized read: host → own event → verified media of that event. Else 401/404.
 * `?v=thumb|preview` serves the WebP derivative; no `v` serves the original (`download=1` as attachment).
 */
export async function GET(request: NextRequest, { params }: Params) {
  const host = await currentHost(request.cookies.get(HOST_SESSION_COOKIE)?.value);
  if (!host) return new Response(null, { status: 401, headers: NO_STORE });

  const variant = request.nextUrl.searchParams.get("v");
  if (variant !== null && variant !== "thumb" && variant !== "preview") {
    return new Response(null, { status: 400, headers: NO_STORE });
  }

  const { eventId, mediaId } = await params;
  const app = getApp();
  const event = await app.events.findForHost(host.hostId, eventId);
  const record = event && (await app.media.findVerifiedMedia(event.id, mediaId));
  if (!record) return new Response(null, { status: 404, headers: NO_STORE });

  if (variant) {
    const derivative = await app.media.findDerivative(record.id, variant);
    const object = derivative && (await app.storage.openRead(derivative.storageKey));
    if (!derivative || !object) return new Response(null, { status: 404, headers: NO_STORE });
    const name = record.originalName.replace(/\.[^.]+$/, "");
    return new Response(object.body, {
      headers: {
        ...DERIVATIVE_CACHE,
        "Content-Type": derivative.contentType,
        "Content-Length": String(object.size),
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`${name}-${variant}.webp`)}`,
        "Content-Security-Policy": "sandbox",
      },
    });
  }

  const object = await app.storage.openRead(record.storageKey);
  if (!object) return new Response(null, { status: 404, headers: NO_STORE });
  const disposition = request.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline";
  return new Response(object.body, {
    headers: {
      ...NO_STORE,
      "Content-Type": record.verifiedType ?? "application/octet-stream",
      "Content-Length": String(object.size),
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(record.originalName)}`,
      "Content-Security-Policy": "sandbox",
    },
  });
}
