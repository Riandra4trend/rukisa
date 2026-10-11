import type { NextRequest } from "next/server";
import { getApp } from "@/server/app";
import type { GalleryFilter } from "@/server/db/media-repository";
import { authorizeHostEvent, privateJson } from "@/server/route-auth";

const FILTERS: readonly GalleryFilter[] = ["all", "favorites", "hidden"];

/** Every photo in a filtered gallery view ("select all"), with the flags the bulk bar needs. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const auth = await authorizeHostEvent(request, (await params).eventId, { mutation: false });
  if (auth.error) return auth.error;
  const filter = request.nextUrl.searchParams.get("filter") ?? "all";
  if (!FILTERS.includes(filter as GalleryFilter)) return privateJson({ error: "invalid_filter" }, 400);
  return privateJson({ items: await getApp().media.listSelectable(auth.event.id, filter as GalleryFilter) });
}
