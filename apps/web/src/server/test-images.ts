import { randomBytes } from "node:crypto";
import path from "node:path";
import sharp from "sharp";

/** Real encoded test images, generated at run time (no third-party photos). */

export const FIXTURES_DIR = path.resolve(import.meta.dirname, "../../test/fixtures");
export const HEIC_FIXTURE = path.join(FIXTURES_DIR, "hevc-1200x800.heic");

const GPS = {
  IFD3: { GPSLatitudeRef: "S", GPSLatitude: "6/1 10/1 3000/100", GPSLongitudeRef: "E", GPSLongitude: "106/1 49/1 0/1" },
};

function halves(width: number, height: number): Buffer {
  const half = Math.round(width / 2);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<rect width="${half}" height="${height}" fill="#ff0000"/>` +
      `<rect x="${half}" width="${width - half}" height="${height}" fill="#0000ff"/></svg>`,
  );
}

/**
 * Camera-like JPEG: stored 600×300 (left red, right blue) with EXIF orientation 6
 * ("rotate 90° clockwise to display"), a Make tag and GPS coordinates.
 * Displayed correctly it is 300×600 with red on top.
 */
export function orientedJpegWithGps(): Promise<Buffer> {
  return sharp(halves(600, 300))
    .jpeg({ quality: 92 })
    .withExif({ IFD0: { Make: "RukisaTestCam" }, ...GPS })
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

export function largePngWithAlpha(width = 3000, height = 2000): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 4, background: { r: 35, g: 42, b: 36, alpha: 0.5 } } })
    .png()
    .toBuffer();
}

export function webpImage(width = 800, height = 800): Promise<Buffer> {
  return sharp(halves(width, height)).webp({ quality: 90 }).toBuffer();
}

export function jpegImage(width = 1200, height = 900): Promise<Buffer> {
  return sharp(halves(width, height)).jpeg({ quality: 88 }).toBuffer();
}

/** Starts like a JPEG (passes the upload signature check) but cannot be decoded. */
export function corruptJpeg(): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(4096)]);
}

/** True when the EXIF block's IFD0 has a GPSInfo pointer (tag 0x8825). */
export function exifHasGps(exif: Buffer | undefined): boolean {
  if (!exif || exif.length < 14) return false;
  const tiff = exif.subarray(0, 6).toString("latin1") === "Exif\0\0" ? exif.subarray(6) : exif;
  const little = tiff.toString("latin1", 0, 2) === "II";
  const u16 = (offset: number) => (little ? tiff.readUInt16LE(offset) : tiff.readUInt16BE(offset));
  const u32 = (offset: number) => (little ? tiff.readUInt32LE(offset) : tiff.readUInt32BE(offset));
  const ifd0 = u32(4);
  const entries = u16(ifd0);
  for (let i = 0; i < entries; i++) if (u16(ifd0 + 2 + i * 12) === 0x8825) return true;
  return false;
}

/** RGB of the pixel at (x, y). */
export async function pixel(image: Buffer, x: number, y: number): Promise<[number, number, number]> {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [data[i]!, data[i + 1]!, data[i + 2]!];
}

/** Whether the bundled decoder can read HEVC-coded HEIC (prebuilt sharp cannot). */
export async function canDecodeHevc(file: string): Promise<boolean> {
  return sharp(file).toBuffer().then(
    () => true,
    () => false,
  );
}
