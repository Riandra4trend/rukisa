import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { currentHost, getApp } from "./app.ts";
import type { EventRecord } from "./events.ts";
import { HOST_SESSION_COOKIE, type HostSession } from "./host-auth.ts";

/** Next.js request helpers for the dashboard. Every page and action calls these; layouts alone are not a guard. */

export const getHost = cache(async (): Promise<HostSession | null> =>
  currentHost((await cookies()).get(HOST_SESSION_COOKIE)?.value),
);

export async function requireHost(): Promise<HostSession> {
  const host = await getHost();
  if (!host) redirect("/host/login");
  return host;
}

/** The event, only if it belongs to the signed-in host; otherwise a 404 (never a hint that it exists). */
export const requireHostEvent = cache(async (eventId: string): Promise<{ host: HostSession; event: EventRecord }> => {
  const host = await requireHost();
  const event = await getApp().events.findForHost(host.hostId, eventId);
  if (!event) notFound();
  return { host, event };
});
