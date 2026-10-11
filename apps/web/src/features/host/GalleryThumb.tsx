import type { DerivativesStatus, Dimensions } from "@/server/db/media-repository";
import styles from "./dashboard.module.css";
import { PhotoImage } from "./PhotoImage";

const PLACEHOLDER: Record<Exclude<DerivativesStatus, "ready">, string> = {
  pending: "Menyiapkan pratinjau…",
  unsupported: "Pratinjau belum didukung",
  failed: "Pratinjau gagal dibuat",
};

export type ThumbSource = {
  id: string;
  thumb: Dimensions | null;
  derivativesStatus: DerivativesStatus | null;
  verifiedType: string | null;
};

/** Gallery tile image: the 400 px WebP thumbnail, never the full-resolution original. */
export function GalleryThumb({ eventId, photo }: { eventId: string; photo: ThumbSource }) {
  if (photo.thumb) {
    return (
      <PhotoImage
        src={`/api/host/events/${eventId}/media/${photo.id}?v=thumb`}
        alt=""
        width={photo.thumb.width}
        height={photo.thumb.height}
      />
    );
  }
  const status = photo.derivativesStatus === "ready" || !photo.derivativesStatus ? "pending" : photo.derivativesStatus;
  return (
    <span className={styles.noPreview} data-status={status}>
      {photo.verifiedType?.split("/")[1]?.toUpperCase()}
      <small>{PLACEHOLDER[status]}</small>
    </span>
  );
}
