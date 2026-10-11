import type { NextRequest } from "next/server";
import { currentHost, getApp } from "./app.ts";
import type { EventRecord } from "./events.ts";
import { HOST_SESSION_COOKIE, isSameOrigin } from "./host-auth.ts";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Route-handler guard for host APIs: session (401), same-origin for mutations (403),
 * and the event must belong to the signed-in host (404, never revealing it exists).
 */
export async function authorizeHostEvent(
  request: NextRequest,
  eventId: string,
  options: { mutation: boolean },
): Promise<{ event: EventRecord; error?: never } | { error: Response; event?: never }> {
  if (options.mutation && !isSameOrigin(request)) {
    return { error: Response.json({ error: "forbidden" }, { status: 403, headers: NO_STORE }) };
  }
  const host = await currentHost(request.cookies.get(HOST_SESSION_COOKIE)?.value);
  if (!host) return { error: Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE }) };
  const event = await getApp().events.findForHost(host.hostId, eventId);
  if (!event) return { error: Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE }) };
  return { event };
}

export function privateJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}
