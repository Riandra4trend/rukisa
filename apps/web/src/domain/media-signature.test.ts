import assert from "node:assert/strict";
import { test } from "node:test";
import { detectImageType } from "./media-signature.ts";

function ftyp(major: string, ...compatible: string[]): Uint8Array {
  const size = 16 + compatible.length * 4;
  const text = new TextEncoder();
  const out = new Uint8Array(size + 8);
  new DataView(out.buffer).setUint32(0, size);
  out.set(text.encode("ftyp"), 4);
  out.set(text.encode(major), 8);
  compatible.forEach((brand, index) => out.set(text.encode(brand), 16 + index * 4));
  return out;
}

test("detects JPEG, PNG and WebP by signature", () => {
  assert.equal(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 0])), "image/jpeg");
  assert.equal(detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "image/png");
  assert.equal(detectImageType(new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ")), "image/webp");
});

test("detects HEIC and HEIF brands", () => {
  assert.equal(detectImageType(ftyp("heic", "mif1", "heic")), "image/heic");
  assert.equal(detectImageType(ftyp("mif1", "heic")), "image/heic");
  assert.equal(detectImageType(ftyp("mif1", "miaf")), "image/heif");
});

test("rejects AVIF, video, text, truncated and empty input", () => {
  assert.equal(detectImageType(ftyp("avif", "mif1")), null);
  assert.equal(detectImageType(ftyp("mif1", "avif")), null);
  assert.equal(detectImageType(ftyp("isom", "mp41")), null);
  assert.equal(detectImageType(new TextEncoder().encode("not really a photo")), null);
  assert.equal(detectImageType(new Uint8Array([0xff, 0xd8])), null);
  assert.equal(detectImageType(new Uint8Array()), null);
});
