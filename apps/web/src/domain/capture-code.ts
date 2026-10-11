/** Unambiguous lowercase alphabet (no l, o, 0, 1): 32 symbols, 5 bits each. */
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const SUFFIX_LENGTH = 8; // 40 random bits: not enumerable, still short enough to read aloud.

export const CAPTURE_CODE_PATTERN = /^[a-z0-9-]{6,64}$/;

function slugPart(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20)
    .replace(/-+$/, "");
}

/**
 * Communal QR path segment, e.g. "laras-bima-k7m2q9xa". Names make it recognizable on print;
 * the random suffix makes it a capability that cannot be guessed from the names alone.
 */
export function generateCaptureCode(partnerOne: string, partnerTwo: string, random: Uint8Array): string {
  if (random.length < SUFFIX_LENGTH) throw new Error("Not enough random bytes");
  const slug = [slugPart(partnerOne), slugPart(partnerTwo)].filter(Boolean).join("-") || "acara";
  // 256 is a multiple of 32, so `byte % 32` stays uniform.
  const suffix = Array.from(random.subarray(0, SUFFIX_LENGTH), (byte) => ALPHABET[byte % ALPHABET.length]).join("");
  return `${slug}-${suffix}`;
}
