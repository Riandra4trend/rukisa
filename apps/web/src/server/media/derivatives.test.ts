import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import sharp from "sharp";
import { detectImageType } from "../../domain/media-signature.ts";
import {
  HEIC_FIXTURE,
  canDecodeHevc,
  corruptJpeg,
  exifHasGps,
  largePngWithAlpha,
  orientedJpegWithGps,
  pixel,
  webpImage,
} from "../test-images.ts";
import { ImageProcessingError, renderDerivatives } from "./derivatives.ts";

const byKind = async (input: Buffer) => {
  const rendered = await renderDerivatives(input);
  return Object.fromEntries(rendered.map((d) => [d.kind, d])) as Record<"thumb" | "preview", (typeof rendered)[number]>;
};

test("JPEG: EXIF orientation is applied, all EXIF incl. GPS is stripped, no upscaling", async () => {
  const input = await orientedJpegWithGps();
  const source = await sharp(input).metadata();
  assert.equal(source.orientation, 6, "fixture carries orientation 6");
  assert.equal(exifHasGps(source.exif), true, "fixture carries GPS");

  const { thumb, preview } = await byKind(input);
  // Stored 600×300 → displayed 300×600; preview may not exceed the original, thumb max 400.
  assert.deepEqual([preview.width, preview.height], [300, 600]);
  assert.deepEqual([thumb.width, thumb.height], [200, 400]);

  for (const derivative of [thumb, preview]) {
    const meta = await sharp(derivative.data).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(derivative.contentType, "image/webp");
    assert.equal(meta.exif, undefined, `${derivative.kind} has no EXIF`);
    assert.equal(meta.xmp, undefined);
    assert.equal(meta.orientation, undefined);
    assert.equal(derivative.data.includes(Buffer.from("RukisaTestCam")), false);
  }

  // Rotated 90° clockwise: the stored left half (red) is now on top, blue at the bottom.
  const [r1, , b1] = await pixel(thumb.data, 100, 40);
  const [r2, , b2] = await pixel(thumb.data, 100, 360);
  assert.ok(r1 > 200 && b1 < 60, `top is red, got ${r1},${b1}`);
  assert.ok(b2 > 200 && r2 < 60, `bottom is blue, got ${r2},${b2}`);
});

test("large PNG with transparency: bounded sizes, aspect ratio and alpha preserved", async () => {
  const { thumb, preview } = await byKind(await largePngWithAlpha(3000, 2000));
  assert.deepEqual([preview.width, preview.height], [1600, 1067]);
  assert.deepEqual([thumb.width, thumb.height], [400, 267]);
  assert.equal((await sharp(preview.data).metadata()).hasAlpha, true);
});

test("WebP input smaller than the preview size is not enlarged", async () => {
  const { thumb, preview } = await byKind(await webpImage(800, 800));
  assert.deepEqual([preview.width, preview.height], [800, 800]);
  assert.deepEqual([thumb.width, thumb.height], [400, 400]);
});

test("corrupt or truncated input fails as 'corrupt' without throwing anything else", async () => {
  await assert.rejects(renderDerivatives(corruptJpeg()), (error: unknown) => {
    assert.ok(error instanceof ImageProcessingError);
    assert.equal(error.reason, "corrupt");
    return true;
  });
  const good = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#58695b" } }).jpeg().toBuffer();
  await assert.rejects(renderDerivatives(good.subarray(0, good.length / 2)), ImageProcessingError);
});

test("real HEVC HEIC: accepted by upload validation; preview only if the decoder supports HEVC", async () => {
  const heic = await readFile(HEIC_FIXTURE);
  assert.equal(detectImageType(heic.subarray(0, 64)), "image/heic");
  const meta = await sharp(heic).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.compression], ["heif", 1200, 800, "hevc"]);

  if (await canDecodeHevc(HEIC_FIXTURE)) {
    const { preview } = await byKind(heic);
    assert.deepEqual([preview.width, preview.height], [1200, 800]);
  } else {
    // Prebuilt sharp ships libheif without libde265: reported as unsupported, never as corrupt.
    await assert.rejects(renderDerivatives(heic), (error: unknown) => {
      assert.ok(error instanceof ImageProcessingError);
      assert.equal(error.reason, "unsupported");
      assert.match(error.message, /HEVC/);
      return true;
    });
  }
});
