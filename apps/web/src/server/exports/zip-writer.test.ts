import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { tempDir } from "../test-helpers.ts";
import { archiveFileName, entryNames, fileNameFor, rootFolder, safeSegment } from "./export-names.ts";
import { readZip } from "./zip-reader.ts";
import { ArchiveIntegrityError, estimateZipBytes, writeZip, type ZipSource } from "./zip-writer.ts";

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function source(name: string, bytes: Buffer, overrides: Partial<ZipSource> = {}): ZipSource {
  return {
    entryName: name,
    expectedBytes: bytes.length,
    expectedSha256: sha(bytes),
    mtime: new Date("2026-11-14T12:00:00Z"),
    // Small chunks: proves streaming, not one buffer per file.
    open: async () => Readable.from((function* () {
      for (let i = 0; i < bytes.length; i += 4096) yield bytes.subarray(i, i + 4096);
    })()),
    ...overrides,
  };
}

test("names: no traversal, reserved or control characters; extension follows the verified format", () => {
  assert.equal(safeSegment("../../etc/passwd", "x"), "_.._etc_passwd");
  assert.equal(safeSegment("..", "x"), "x");
  assert.equal(safeSegment("CON", "x"), "_CON");
  assert.equal(safeSegment("a\u0000b:c*d?.", "x"), "a_b_c_d_");
  assert.equal(fileNameFor("IMG_1234.HEIC", "image/heic"), "IMG_1234.HEIC");
  assert.equal(fileNameFor("foto", "image/jpeg"), "foto.jpg");
  assert.equal(fileNameFor("disguised.jpg", "image/heic"), "disguised.heic");
  assert.equal(fileNameFor("C:\\Users\\guest\\IMG.jpeg", "image/jpeg"), "C__Users_guest_IMG.jpeg");
  assert.equal(fileNameFor(`${"x".repeat(300)}.png`, "image/png").length, 84);
  // ASCII only: every extractor can name every entry.
  assert.equal(fileNameFor("Pernikahan ✨.HEIC", "image/heic"), "Pernikahan _.HEIC");
  assert.equal(fileNameFor("日本.png", "image/png"), "foto.png");
  assert.equal(fileNameFor("Éléonore​.jpg", "image/jpeg"), "Eleonore_.jpg");
  assert.equal(rootFolder(["Laras", "Bima"], "favorites"), "Laras & Bima - Favorit");
  assert.equal(rootFolder(["Éléonore", "蘭"], "all"), "Eleonore & _ - Semua foto");
  assert.equal(archiveFileName(["Éléonore", "Bima/../"], "all", "2026-11-14"), "Rukisa_Eleonore-Bima_semua-foto_2026-11-14.zip");
  assert.equal(archiveFileName(["蘭", "Bima"], "favorites", "2026-11-14"), "Rukisa_acara-Bima_favorit_2026-11-14.zip");
});

test("names: duplicates from different phones stay distinct and ordered", () => {
  const names = entryNames([
    { originalName: "IMG_0001.JPG", type: "image/jpeg" },
    { originalName: "IMG_0001.JPG", type: "image/jpeg" },
    { originalName: "img_0001.jpg", type: "image/jpeg" },
    { originalName: "IMG_0002.HEIC", type: "image/heic" },
  ]);
  assert.deepEqual(names, ["0001_IMG_0001.JPG", "0002_IMG_0001.JPG", "0003_img_0001.jpg", "0004_IMG_0002.HEIC"]);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
});

test("STORE-mode archive: exact bytes, CRC, UTF-8 names, root folder and checksum manifest", async (t) => {
  const dir = await tempDir(t);
  const files = [randomBytes(200_000), randomBytes(5), randomBytes(70_000)];
  const sources = [source("0001_IMG_0001.JPG", files[0]!), source("0002_Pernikahan ✨.HEIC", files[1]!), source("0003_x.png", files[2]!)];
  const outPath = path.join(dir, "a.zip");
  const progress: number[] = [];
  const result = await writeZip({ outPath, root: "Laras & Bima - Semua foto", sources, manifestName: "SHA256SUMS.txt", onEntry: (n) => void progress.push(n) });

  assert.deepEqual(progress, [1, 2, 3]);
  assert.equal(result.bytes, (await stat(outPath)).size);
  assert.ok(result.bytes <= estimateZipBytes(sources, "Laras & Bima - Semua foto"), "estimate is an upper bound");
  const { entries } = readZip(await readFile(outPath));
  assert.deepEqual(entries.map((e) => e.name), [
    "Laras & Bima - Semua foto/0001_IMG_0001.JPG",
    "Laras & Bima - Semua foto/0002_Pernikahan ✨.HEIC",
    "Laras & Bima - Semua foto/0003_x.png",
    "Laras & Bima - Semua foto/SHA256SUMS.txt",
  ]);
  for (const [i, file] of files.entries()) {
    const entry = entries[i]!;
    assert.equal(entry.method, 0, "STORE, never deflate");
    assert.ok(entry.crcOk);
    assert.equal(sha(entry.data), sha(file), "byte-identical original");
  }
  assert.ok(entries[1]!.utf8);
  assert.equal(entries[3]!.data.toString("utf8"), files.map((f, i) => `${sha(f)}  ${sources[i]!.entryName}\n`).join(""));
});

test("ZIP64 structures (forced) are written and readable", async (t) => {
  const dir = await tempDir(t);
  const bytes = randomBytes(300_000);
  const outPath = path.join(dir, "z64.zip");
  const sources = [source("a.jpg", bytes), source("b.jpg", bytes)];
  const result = await writeZip({ outPath, root: "r", sources, manifestName: "SHA256SUMS.txt", forceZip64: true });
  assert.ok(result.bytes <= estimateZipBytes(sources, "r"), "the space estimate covers ZIP64 overhead");
  const { entries, zip64Directory } = readZip(await readFile(outPath));
  assert.equal(zip64Directory, true);
  assert.ok(entries.slice(0, 2).every((e) => e.zip64 && e.crcOk && sha(e.data) === sha(bytes)));
});

test("a large original streams through in small chunks with its checksum verified", async (t) => {
  const dir = await tempDir(t);
  const size = 48 * 1024 * 1024; // about twice the 25 MB upload limit
  const chunk = randomBytes(64 * 1024);
  const hash = createHash("sha256");
  for (let i = 0; i < size / chunk.length; i++) hash.update(chunk);
  const expected = hash.digest("hex");
  const outPath = path.join(dir, "big.zip");
  const result = await writeZip({
    outPath,
    root: "r",
    sources: [
      {
        entryName: "big.heic",
        expectedBytes: size,
        expectedSha256: expected,
        mtime: new Date(),
        open: async () => Readable.from((function* () {
          for (let i = 0; i < size / chunk.length; i++) yield chunk;
        })()),
      },
    ],
  });
  assert.deepEqual(result.sha256, [expected]);
  const { entries } = readZip(await readFile(outPath));
  assert.equal(entries[0]!.size, size);
  assert.ok(entries[0]!.crcOk);
});

test("a corrupted original (same size, different bytes) aborts the archive and removes it", async (t) => {
  const dir = await tempDir(t);
  const good = randomBytes(10_000);
  const tampered = Buffer.from(good);
  tampered[5000] = tampered[5000]! ^ 0xff;
  const outPath = path.join(dir, "bad.zip");
  await assert.rejects(
    writeZip({ outPath, root: "r", sources: [source("ok.jpg", good), source("bad.jpg", good, { open: async () => Readable.from([tampered]) })] }),
    (error: unknown) => error instanceof ArchiveIntegrityError && error.kind === "sha256" && error.index === 1,
  );
  await assert.rejects(stat(outPath), "no partial archive left behind");
});

test("a truncated original and a stream error both abort the archive", async (t) => {
  const dir = await tempDir(t);
  const bytes = randomBytes(10_000);
  await assert.rejects(writeZip({ outPath: path.join(dir, "t.zip"), root: "r", sources: [source("t.jpg", bytes, { open: async () => Readable.from([bytes.subarray(0, 9_000)]) })] }));
  await assert.rejects(stat(path.join(dir, "t.zip")));
  const broken = new Readable({ read() { this.destroy(new Error("EIO: disk read failed")); } });
  await assert.rejects(writeZip({ outPath: path.join(dir, "e.zip"), root: "r", sources: [source("e.jpg", bytes, { open: async () => broken })] }), /EIO/);
  await assert.rejects(stat(path.join(dir, "e.zip")));
});
