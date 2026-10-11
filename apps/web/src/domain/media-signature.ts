import type { MediaType } from "./upload-policy.ts";

/** Bytes to read from the start of a stored object for signature detection. */
export const SIGNATURE_BYTES = 64;

const HEIC_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "hevm", "hevs"]);
const HEIF_BRANDS = new Set(["mif1", "msf1", "heif"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

function ascii(bytes: Uint8Array, start: number, length: number): string {
  if (bytes.length < start + length) return "";
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return bytes.length >= signature.length && signature.every((value, index) => bytes[index] === value);
}

/** ISO-BMFF `ftyp` box: HEIC/HEIF via major brand. AVIF (also mif1-based) is not accepted yet. */
function detectHeif(head: Uint8Array): MediaType | null {
  if (ascii(head, 4, 4) !== "ftyp") return null;
  const major = ascii(head, 8, 4);
  if (HEIC_BRANDS.has(major)) return "image/heic";
  if (!HEIF_BRANDS.has(major)) return null;

  const boxSize = Math.min(head.length, ((head[0] ?? 0) << 24) | ((head[1] ?? 0) << 16) | ((head[2] ?? 0) << 8) | (head[3] ?? 0));
  for (let offset = 16; offset + 4 <= boxSize; offset += 4) {
    const brand = ascii(head, offset, 4);
    if (AVIF_BRANDS.has(brand)) return null;
    if (HEIC_BRANDS.has(brand)) return "image/heic";
  }
  return "image/heif";
}

/** Detects the image type from file signature ("magic bytes"). Returns null when not an accepted photo. */
export function detectImageType(head: Uint8Array): MediaType | null {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WEBP") return "image/webp";
  return detectHeif(head);
}
