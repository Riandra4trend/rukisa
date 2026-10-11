import { crc32 } from "node:zlib";

/**
 * Minimal ZIP reader used by tests and QA to verify archives independently of the writer:
 * central directory (incl. ZIP64 EOCD + extra fields), local headers, STORE data and CRC-32.
 * Not used for serving; reads the whole archive into memory.
 */

export type ZipEntry = {
  name: string;
  method: number;
  utf8: boolean;
  zip64: boolean;
  crcOk: boolean;
  size: number;
  data: Buffer;
};

export function readZip(buffer: Buffer): { entries: ZipEntry[]; zip64Directory: boolean } {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65_557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("No end of central directory record");

  let count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  let zip64Directory = false;
  const locator = eocd - 20;
  if (locator >= 0 && buffer.readUInt32LE(locator) === 0x07064b50) {
    const record = Number(buffer.readBigUInt64LE(locator + 8));
    if (buffer.readUInt32LE(record) !== 0x06064b50) throw new Error("Bad ZIP64 end of central directory");
    zip64Directory = true;
    count = Number(buffer.readBigUInt64LE(record + 32));
    offset = Number(buffer.readBigUInt64LE(record + 48));
  }

  const entries: ZipEntry[] = [];
  let p = offset;
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) throw new Error(`Bad central directory header ${i}`);
    const flags = buffer.readUInt16LE(p + 8);
    const method = buffer.readUInt16LE(p + 10);
    const crc = buffer.readUInt32LE(p + 16);
    let compressedSize = buffer.readUInt32LE(p + 20);
    let size = buffer.readUInt32LE(p + 24);
    const nameLength = buffer.readUInt16LE(p + 28);
    const extraLength = buffer.readUInt16LE(p + 30);
    const commentLength = buffer.readUInt16LE(p + 32);
    let localOffset = buffer.readUInt32LE(p + 42);
    const utf8 = (flags & 0x800) !== 0;
    const name = buffer.toString(utf8 ? "utf8" : "latin1", p + 46, p + 46 + nameLength);

    let zip64 = false;
    for (let e = p + 46 + nameLength; e + 4 <= p + 46 + nameLength + extraLength; ) {
      const id = buffer.readUInt16LE(e);
      const length = buffer.readUInt16LE(e + 2);
      if (id === 0x0001) {
        zip64 = true;
        // Only the fields whose 32-bit slot is 0xffffffff are present, in this order.
        let q = e + 4;
        if (size === 0xffffffff) {
          size = Number(buffer.readBigUInt64LE(q));
          q += 8;
        }
        if (compressedSize === 0xffffffff) {
          compressedSize = Number(buffer.readBigUInt64LE(q));
          q += 8;
        }
        if (localOffset === 0xffffffff) localOffset = Number(buffer.readBigUInt64LE(q));
      }
      e += 4 + length;
    }

    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`Bad local header for ${name}`);
    const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    const data = buffer.subarray(start, start + compressedSize);
    entries.push({ name, method, utf8, zip64, size, data, crcOk: method === 0 && crc32(data) === crc });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return { entries, zip64Directory };
}
