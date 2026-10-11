import type { NextRequest } from "next/server";
import { qrSvgDocument } from "@/lib/qr";
import { currentHost, getApp } from "@/server/app";
import { HOST_SESSION_COOKIE } from "@/server/host-auth";

/** Printable SVG QR of the event's current capture link (host only). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const host = await currentHost(request.cookies.get(HOST_SESSION_COOKIE)?.value);
  if (!host) return new Response(null, { status: 401 });

  const app = getApp();
  const event = await app.events.findForHost(host.hostId, (await params).eventId);
  if (!event) return new Response(null, { status: 404 });

  const url = `${app.config.publicBaseUrl}/e/${event.captureCode}`;
  return new Response(qrSvgDocument(url), {
    headers: {
      "Content-Type": "image/svg+xml",
      "Content-Disposition": `attachment; filename="rukisa-qr-${event.captureCode}.svg"`,
      "Cache-Control": "private, no-store",
    },
  });
}
