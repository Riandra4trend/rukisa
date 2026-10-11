import type { NextRequest } from "next/server";
import { getApp, getWorker } from "@/server/app";
import { BULK_ACTIONS, type BulkAction } from "@/server/media-service";
import { authorizeHostEvent, privateJson } from "@/server/route-auth";

type Params = { params: Promise<{ eventId: string }> };

const EVENT_ACTIONS = ["retry-cleanup", "retry-previews"] as const;

/**
 * Host mutations on photos of one event.
 * - { action: favorite|unfavorite|hide|unhide|delete, ids: string[] } → per-photo results
 * - { action: retry-cleanup|retry-previews } → number of re-queued jobs
 * Responses always report what actually happened; partial failures are listed per id.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const auth = await authorizeHostEvent(request, (await params).eventId, { mutation: true });
  if (auth.error) return auth.error;
  const { media } = getApp();

  const body = (await request.json().catch(() => null)) as { action?: unknown; ids?: unknown } | null;
  const action = body?.action;

  if (EVENT_ACTIONS.includes(action as (typeof EVENT_ACTIONS)[number])) {
    const requeued =
      action === "retry-cleanup"
        ? await media.retryFailedCleanup(auth.event.id)
        : await media.retryFailedPreviews(auth.event.id);
    if (requeued > 0) getWorker().nudge();
    return privateJson({ action, requeued });
  }

  if (!BULK_ACTIONS.includes(action as BulkAction)) return privateJson({ error: "invalid_action" }, 400);
  const result = await media.applyBulk(auth.event.id, action as BulkAction, body?.ids);
  if (!result) return privateJson({ error: "invalid_ids" }, 400);
  if (action === "delete" && result.succeeded.length > 0) getWorker().nudge();
  return privateJson(result);
}
