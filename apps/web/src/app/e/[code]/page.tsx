import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { uploadWindowState } from "@/domain/upload-policy";
import { CaptureFlow } from "@/features/capture/CaptureFlow";
import { getApp } from "@/server/app";
import { formatEventDate } from "@/server/events";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

const findEvent = cache((code: string) => getApp().events.findByCaptureCode(code));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await findEvent((await params).code);
  return { title: event ? `${event.partnerNames[0]} & ${event.partnerNames[1]}` : "Tautan tidak dikenali" };
}

/** Communal QR landing (PRD G04–G07): contribute-only, no login, no name required. */
export default async function CapturePage({ params }: Props) {
  const event = await findEvent((await params).code);
  if (!event) notFound();

  return (
    <CaptureFlow
      isDemo={getApp().storage.isDemo}
      event={{
        captureCode: event.captureCode,
        partnerNames: event.partnerNames,
        dateLabel: formatEventDate(event),
        windowState: uploadWindowState(event, new Date()),
      }}
    />
  );
}
