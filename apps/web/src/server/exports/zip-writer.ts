import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { Transform, type Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { ZipFile } from "yazl";

/**
 * Streams originals into a ZIP file without buffering whole photos:
 * - STORE mode (photos are already compressed; bytes go in unchanged),
 * - ZIP64 chosen automatically by yazl for >4 GiB offsets/sizes or >65535 entries,
 * - every entry is checked against its expected byte count AND recorded SHA-256 while streaming;
 *   any mismatch aborts the whole archive (no silently incomplete or corrupt export).
 */

export type ZipSource = {
  entryName: string;
  expectedBytes: number;
  /** Recorded at upload verification; null for legacy records (computed hash is still reported). */
  expectedSha256: string | null;
  mtime: Date;
  open(): Promise<Readable>;
};

export type ZipResult = { bytes: number; entries: number; sha256: string[] };

export class ArchiveIntegrityError extends Error {
  readonly index: number;
  readonly kind: "size" | "sha256";
  constructor(index: number, kind: "size" | "sha256", message: string) {
    super(message);
    this.name = "ArchiveIntegrityError";
    this.index = index;
    this.kind = kind;
  }
}

/** Upper bound of the archive size for a set of entries (used for the free-space check). */
export function estimateZipBytes(entries: ReadonlyArray<{ entryName: string; expectedBytes: number }>, root: string): number {
  const nameBytes = (name: string) => Buffer.byteLength(`${root}/${name}`);
  // local header 30 + central header 46 + 2 names + zip64 extras (20 + 28) + data descriptor 24
  const perEntry = entries.reduce((sum, e) => sum + e.expectedBytes + 148 + 2 * nameBytes(e.entryName), 0);
  const manifest = entries.reduce((sum, e) => sum + 70 + nameBytes(e.entryName), 0) * 2 + 400;
  return perEntry + manifest + 200; // + EOCD, ZIP64 EOCD and locator
}

export async function writeZip(options: {
  outPath: string;
  root: string;
  sources: readonly ZipSource[];
  manifestName?: string;
  forceZip64?: boolean;
  onEntry?: (completed: number) => Promise<void> | void;
}): Promise<ZipResult> {
  const { outPath, root, sources } = options;
  const zip = new ZipFile();
  const out = createWriteStream(outPath, { flags: "wx" });
  const written = finished(out);
  zip.outputStream.pipe(out);

  let failure: Error | null = null;
  const fail = (error: unknown) => {
    if (failure) return;
    failure = error instanceof Error ? error : new Error(String(error));
    zip.outputStream.unpipe(out);
    out.destroy(failure);
  };
  zip.on("error", fail);

  const sha256: string[] = new Array(sources.length);
  let completed = 0;
  let allStreamed!: () => void;
  const streamed = new Promise<void>((resolve) => (allStreamed = resolve));
  if (sources.length === 0) allStreamed();

  sources.forEach((source, index) => {
    zip.addReadStreamLazy(
      `${root}/${source.entryName}`,
      { compress: false, size: source.expectedBytes, mtime: source.mtime, forceZip64Format: Boolean(options.forceZip64) },
      (callback) => {
        if (failure) return callback(failure, undefined as never);
        source.open().then(
          (input) => {
            const hash = createHash("sha256");
            let bytes = 0;
            const tap = new Transform({
              transform(chunk: Buffer, _encoding, next) {
                hash.update(chunk);
                bytes += chunk.length;
                next(null, chunk);
              },
              flush(next) {
                const digest = hash.digest("hex");
                sha256[index] = digest;
                if (bytes !== source.expectedBytes) {
                  fail(new ArchiveIntegrityError(index, "size", `${source.entryName}: ${bytes} bytes, expected ${source.expectedBytes}`));
                } else if (source.expectedSha256 && digest !== source.expectedSha256) {
                  fail(new ArchiveIntegrityError(index, "sha256", `${source.entryName}: checksum differs from the verified original`));
                } else {
                  completed += 1;
                  void Promise.resolve(options.onEntry?.(completed)).catch(fail);
                  if (completed === sources.length) allStreamed();
                }
                next();
              },
            });
            input.on("error", fail);
            callback(null, input.pipe(tap));
          },
          (error: unknown) => {
            fail(error);
            callback(error, undefined as never);
          },
        );
      },
    );
  });

  try {
    // Wait for every original to pass its checks before writing the checksum manifest and the directory.
    await Promise.race([
      streamed,
      written.then(() => {
        throw new Error("Archive output closed early");
      }),
    ]);
    if (failure) throw failure;
    if (options.manifestName) {
      const lines = sources.map((source, index) => `${sha256[index]}  ${source.entryName}\n`).join("");
      zip.addBuffer(Buffer.from(lines, "utf8"), `${root}/${options.manifestName}`, { compress: false, mtime: new Date() });
    }
    let calculated = -1;
    // yazl passes the final size (or -1); @types/yazl declares the callback without its argument.
    const onTotal = ((total: number) => void (calculated = total)) as () => void;
    zip.end({ forceZip64Format: Boolean(options.forceZip64), comment: "" }, onTotal);
    await written;
    if (failure) throw failure;
    const { size } = await stat(outPath);
    if (calculated >= 0 && size !== calculated) throw new Error(`Archive is ${size} bytes, expected ${calculated}`);
    return { bytes: size, entries: sources.length + (options.manifestName ? 1 : 0), sha256 };
  } catch (error) {
    fail(error);
    await rm(outPath, { force: true });
    throw failure ?? error;
  }
}
