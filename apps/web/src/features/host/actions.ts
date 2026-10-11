"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseEventDetails, parseUploadSettings } from "@/domain/event-input";
import { getApp, getWorker } from "@/server/app";
import { requireHost } from "@/server/request-auth";

/**
 * Dashboard mutations. Every action re-checks the session and scopes writes by host,
 * so a tampered event id simply finds nothing. Next.js also rejects cross-origin action calls.
 */

export type FormState = {
  status: "idle" | "error" | "saved";
  errors?: Record<string, string>;
  values?: Record<string, string>;
  message?: string;
};

const NOT_FOUND: FormState = { status: "error", message: "Acara tidak ditemukan." };

function fields(form: FormData, names: readonly string[]): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, String(form.get(name) ?? "")]));
}

const DETAIL_FIELDS = ["partnerOne", "partnerTwo", "eventDate", "timeZone", "venue"] as const;

export async function createEventAction(_previous: FormState, form: FormData): Promise<FormState> {
  const host = await requireHost();
  const values = fields(form, DETAIL_FIELDS);
  const parsed = parseEventDetails(values);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };

  const event = await getApp().events.create(host.hostId, parsed.value);
  redirect(`/host/events/${event.id}`);
}

export async function updateEventDetailsAction(eventId: string, _previous: FormState, form: FormData): Promise<FormState> {
  const host = await requireHost();
  const values = fields(form, DETAIL_FIELDS);
  const parsed = parseEventDetails(values);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };

  const event = await getApp().events.updateDetails(host.hostId, eventId, parsed.value);
  if (!event) return NOT_FOUND;
  revalidatePath(`/host/events/${eventId}`, "layout");
  return { status: "saved", message: "Detail acara tersimpan." };
}

export async function updateUploadSettingsAction(eventId: string, _previous: FormState, form: FormData): Promise<FormState> {
  const host = await requireHost();
  const { events } = getApp();
  const event = await events.findForHost(host.hostId, eventId);
  if (!event) return NOT_FOUND;

  const values = fields(form, ["uploadsEnabled", "uploadsOpenAt", "uploadsCloseAt"]);
  const parsed = parseUploadSettings(values, event.timeZone);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };

  await events.updateUploadSettings(host.hostId, eventId, parsed.value);
  revalidatePath(`/host/events/${eventId}`, "layout");
  return { status: "saved", message: parsed.value.uploadsEnabled ? "Pengaturan tersimpan." : "Pengiriman foto ditutup." };
}

/** Re-queue a failed preview. The original is never touched by preview processing. */
export async function retryPreviewAction(eventId: string, mediaId: string): Promise<void> {
  const host = await requireHost();
  const { events, media } = getApp();
  const event = await events.findForHost(host.hostId, eventId);
  if (event && (await media.retryDerivatives(event.id, mediaId))) getWorker().nudge();
  revalidatePath(`/host/events/${eventId}/photos/${mediaId}`);
}

export async function rotateCaptureLinkAction(eventId: string, _previous: FormState, form: FormData): Promise<FormState> {
  const host = await requireHost();
  if (form.get("confirm") !== "on") {
    return { status: "error", errors: { confirm: "Centang dulu untuk memastikan kamu paham dampaknya." } };
  }
  const event = await getApp().events.rotateCaptureCode(host.hostId, eventId);
  if (!event) return NOT_FOUND;
  revalidatePath(`/host/events/${eventId}`, "layout");
  return { status: "saved", message: "Tautan baru aktif. Tautan dan kode QR lama sudah tidak berlaku." };
}
