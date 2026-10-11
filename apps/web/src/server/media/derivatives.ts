import sharp from "sharp";

/**
 * Display derivatives for the couple's gallery. Rules:
 * - Auto-orient from EXIF, preserve aspect ratio, never upscale.
 * - WebP output (alpha preserved, broadly supported, small on weak connections).
 * - No metadata is copied: sharp drops EXIF (incl. GPS), XMP and IPTC unless asked to keep them.
 * - The original buffer is only read.
 */

export type DerivativeKind = "thumb" | "preview";

export const DERIVATIVE_SPECS: Readonly<Record<DerivativeKind, { maxDimension: number; quality: number }>> = {
  thumb: { maxDimension: 400, quality: 76 },
  preview: { maxDimension: 1600, quality: 82 },
};

export const DERIVATIVE_CONTENT_TYPE = "image/webp";

export type RenderedDerivative = {
  kind: DerivativeKind;
  data: Buffer;
  width: number;
  height: number;
  contentType: typeof DERIVATIVE_CONTENT_TYPE;
};

/** Decompression-bomb guard (~200 MP covers today's largest phone sensors). */
const MAX_INPUT_PIXELS = 200_000_000;
const TIMEOUT_SECONDS = 60;

export class ImageProcessingError extends Error {
  /** `unsupported`: the installed decoder cannot read this format (e.g. HEVC-coded HEIC). `corrupt`: unreadable bytes. */
  readonly reason: "unsupported" | "corrupt";
  constructor(reason: "unsupported" | "corrupt", message: string) {
    super(message);
    this.name = "ImageProcessingError";
    this.reason = reason;
  }
}

const UNSUPPORTED = /has not been built in|no decoding plugin|unsupported image format|unsupported codec|unsupported feature/i;

function toProcessingError(error: unknown): ImageProcessingError {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
  return new ImageProcessingError(UNSUPPORTED.test(message) ? "unsupported" : "corrupt", message);
}

async function render(input: Uint8Array, kind: DerivativeKind, orient: boolean): Promise<RenderedDerivative> {
  const spec = DERIVATIVE_SPECS[kind];
  let pipeline = sharp(input, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS }).timeout({ seconds: TIMEOUT_SECONDS });
  if (orient) pipeline = pipeline.rotate(); // no angle = apply EXIF orientation, then drop the tag
  const { data, info } = await pipeline
    .resize(spec.maxDimension, spec.maxDimension, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: spec.quality })
    .toBuffer({ resolveWithObject: true });
  return { kind, data, width: info.width, height: info.height, contentType: DERIVATIVE_CONTENT_TYPE };
}

/**
 * Preview from the original (decoded once), thumbnail from the preview: cheaper for 48 MP
 * originals and visually identical at 400 px. Throws ImageProcessingError when undecodable.
 */
export async function renderDerivatives(original: Uint8Array): Promise<RenderedDerivative[]> {
  try {
    const preview = await render(original, "preview", true);
    const thumb = await render(preview.data, "thumb", false);
    return [thumb, preview];
  } catch (error) {
    throw toProcessingError(error);
  }
}
