import type { MediaType } from "../../domain/upload-policy.ts";

/**
 * File names inside export archives. Names come from guests' devices, so they are untrusted:
 * no path components, no traversal, no control or Windows-reserved characters, bounded length,
 * unique case-insensitively, and the extension matches the verified format.
 * Names are plain ASCII: some extractors ignore the ZIP UTF-8 flag and skip entries they cannot
 * name (Windows tar does, for characters outside the system code page). Accents are folded
 * ("Éléonore" → "Eleonore"); other characters become "_".
 */

const EXTENSION: Record<MediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};
const ACCEPTED_EXTENSIONS: Record<MediaType, readonly string[]> = {
  "image/jpeg": ["jpg", "jpeg", "jpe", "jfif"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/heic": ["heic"],
  "image/heif": ["heif", "heic"],
};
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;
const MAX_BASE_LENGTH = 80;

/** A single safe path segment (folder or file base name). */
export function safeSegment(raw: string, fallback: string): string {
  let name = raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // fold accents
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7e]+/g, "_") // control and non-ASCII characters
    .replace(/[<>:"/\\|?*]/g, "_")
    .trim()
    .replace(/^\.+/, "") // no hidden files, no "." / ".." segments
    .replace(/[. ]+$/, ""); // Windows strips trailing dots/spaces
  if (name.length > MAX_BASE_LENGTH) name = name.slice(0, MAX_BASE_LENGTH).trim();
  if (!/[A-Za-z0-9]/.test(name)) return fallback; // e.g. a name written entirely in another script
  return WINDOWS_RESERVED.test(name) ? `_${name}` : name;
}

/** "IMG_1234.HEIC" → "IMG_1234.HEIC"; "photo" (jpeg) → "photo.jpg"; "x.jpg" holding HEIC → "x.heic". */
export function fileNameFor(originalName: string, type: MediaType): string {
  const dot = originalName.lastIndexOf(".");
  const hasExtension = dot > 0 && dot < originalName.length - 1;
  const extension = hasExtension ? originalName.slice(dot + 1) : "";
  const base = safeSegment(hasExtension ? originalName.slice(0, dot) : originalName, "foto");
  const keep = extension && ACCEPTED_EXTENSIONS[type].includes(extension.toLowerCase());
  return `${base}.${keep ? extension : EXTENSION[type]}`;
}

/**
 * Entry names for an ordered list of photos: "0001_IMG_1234.HEIC", "0002_IMG_1234.HEIC", …
 * The sequence prefix keeps upload order and makes duplicates from different guests distinct;
 * a case-insensitive check guards against any remaining collision.
 */
export function entryNames(photos: ReadonlyArray<{ originalName: string; type: MediaType }>): string[] {
  const width = Math.max(4, String(photos.length).length);
  const used = new Set<string>();
  return photos.map((photo, index) => {
    const name = fileNameFor(photo.originalName, photo.type);
    let candidate = `${String(index + 1).padStart(width, "0")}_${name}`;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) {
      const dot = name.lastIndexOf(".");
      candidate = `${String(index + 1).padStart(width, "0")}_${name.slice(0, dot)} (${n})${name.slice(dot)}`;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

export type ExportScope = "all" | "favorites";

const SCOPE_LABEL: Record<ExportScope, { folder: string; file: string }> = {
  all: { folder: "Semua foto", file: "semua-foto" },
  favorites: { folder: "Favorit", file: "favorit" },
};

/** Top-level folder inside the ZIP, so extracting never scatters files. */
export function rootFolder(partners: readonly [string, string], scope: ExportScope): string {
  return safeSegment(`${partners[0]} & ${partners[1]} - ${SCOPE_LABEL[scope].folder}`, "Rukisa");
}

/** ASCII-only download name with the wedding date, e.g. "Rukisa_Laras-Bima_semua-foto_2026-11-14.zip". */
export function archiveFileName(partners: readonly [string, string], scope: ExportScope, eventDate: string): string {
  const slug = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30) || "acara";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(eventDate) ? eventDate : "acara";
  return `Rukisa_${slug(partners[0])}-${slug(partners[1])}_${SCOPE_LABEL[scope].file}_${day}.zip`;
}
