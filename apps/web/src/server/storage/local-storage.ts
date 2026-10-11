import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { SIGNATURE_BYTES } from "../../domain/media-signature.ts";
import type { UploadErrorCode } from "../../domain/errors.ts";
import { sign, verifySignature } from "../signing.ts";
import type { ByteRange, ObjectStorage, StoredObject, UploadTarget } from "./types.ts";

/**
 * DEMO driver: keeps originals on this machine's disk under <dataDir>/objects.
 * The browser still PUTs bytes to a short-lived signed URL (served by
 * /api/demo-storage) so the client protocol matches a presigned S3 upload.
 * Not production storage: no replication, backups or lifecycle rules.
 */

export const LOCAL_UPLOAD_PATH = "/api/demo-storage";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Guest originals: written once by a signed upload, never overwritten or modified. */
const ORIGINAL_KEY = new RegExp(`^events/[a-z0-9-]{1,64}/originals/${UUID}$`);
/** Server-generated display copies: may be regenerated (idempotent jobs). */
const DERIVATIVE_KEY = new RegExp(`^events/[a-z0-9-]{1,64}/derivatives/${UUID}/(thumb|preview)\\.webp$`);
/** ZIP exports of originals: temporary, outside `events/`, so they never mix with photos. */
export const EXPORT_KEY = new RegExp(`^exports/[a-z0-9-]{1,64}/${UUID}\\.zip$`);

export function isValidObjectKey(key: string): boolean {
  return ORIGINAL_KEY.test(key) || DERIVATIVE_KEY.test(key) || EXPORT_KEY.test(key);
}

export type ReceiveUploadInput = {
  key: string;
  params: URLSearchParams;
  contentType: string | null;
  contentLength: string | null;
  body: ReadableStream<Uint8Array> | null;
  now: Date;
};

export type ReceiveUploadResult =
  | { ok: true }
  | { ok: false; status: 400 | 403 | 409 | 413; error: UploadErrorCode };

export type LocalObjectStorage = ObjectStorage & {
  receiveUpload(input: ReceiveUploadInput): Promise<ReceiveUploadResult>;
  /** Leftover `.part`/`.tmp` files from interrupted writes (relative paths). */
  listTemporary(): Promise<Array<{ path: string; modifiedAt: Date }>>;
  removeTemporary(relativePath: string): Promise<void>;
};

const TEMPORARY_FILE = /\.(part|tmp)$/;

function canonicalPut(key: string, expires: number, size: number, contentType: string): string {
  return ["PUT", key, expires, size, contentType].join("\n");
}

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === code;
}

export function createLocalStorage(options: { rootDir: string; secret: string }): LocalObjectStorage {
  const objectsDir = path.join(options.rootDir, "objects");

  function objectPath(key: string): string {
    if (!isValidObjectKey(key)) throw new Error("Invalid object key");
    return path.join(objectsDir, ...key.split("/"));
  }

  async function exists(filePath: string): Promise<boolean> {
    try {
      await stat(filePath);
      return true;
    } catch (error) {
      if (isErrno(error, "ENOENT")) return false;
      throw error;
    }
  }

  function createUploadTarget(input: { key: string; contentType: string; size: number; expiresAt: Date }): UploadTarget {
    if (!ORIGINAL_KEY.test(input.key)) throw new Error("Upload targets are only issued for original keys");
    const expires = Math.floor(input.expiresAt.getTime() / 1000);
    const params = new URLSearchParams({
      exp: String(expires),
      size: String(input.size),
      type: input.contentType,
      sig: sign(options.secret, canonicalPut(input.key, expires, input.size, input.contentType)),
    });
    return {
      method: "PUT",
      url: `${LOCAL_UPLOAD_PATH}/${input.key}?${params.toString()}`,
      headers: { "Content-Type": input.contentType },
      expiresAt: input.expiresAt.toISOString(),
    };
  }

  async function receiveUpload(input: ReceiveUploadInput): Promise<ReceiveUploadResult> {
    if (!ORIGINAL_KEY.test(input.key)) return { ok: false, status: 400, error: "invalid_request" };

    const expires = Number(input.params.get("exp"));
    const size = Number(input.params.get("size"));
    const type = input.params.get("type") ?? "";
    const signature = input.params.get("sig") ?? "";
    if (!Number.isInteger(expires) || !Number.isInteger(size) || size <= 0 || !type) {
      return { ok: false, status: 400, error: "invalid_request" };
    }
    if (!verifySignature(options.secret, canonicalPut(input.key, expires, size, type), signature)) {
      return { ok: false, status: 403, error: "invalid_request" };
    }
    if (input.now.getTime() / 1000 > expires) return { ok: false, status: 403, error: "upload_expired" };

    const sentType = input.contentType?.split(";")[0]?.trim().toLowerCase();
    if (sentType !== type) return { ok: false, status: 400, error: "invalid_request" };
    if (input.contentLength !== null && Number(input.contentLength) !== size) {
      return { ok: false, status: 400, error: "size_mismatch" };
    }
    if (!input.body) return { ok: false, status: 400, error: "invalid_request" };

    const finalPath = objectPath(input.key);
    const partPath = `${finalPath}.part`;
    // Never overwrite: a signed URL can be replayed until it expires.
    if (await exists(finalPath)) return { ok: false, status: 409, error: "object_exists" };

    await mkdir(path.dirname(finalPath), { recursive: true });
    let handle;
    try {
      handle = await open(partPath, "wx");
    } catch (error) {
      if (isErrno(error, "EEXIST")) return { ok: false, status: 409, error: "object_exists" };
      throw error;
    }

    let received = 0;
    let completed = false;
    const reader = input.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > size) {
          await reader.cancel();
          return { ok: false, status: 413, error: "size_mismatch" };
        }
        await handle.write(value);
      }
      if (received !== size) return { ok: false, status: 400, error: "size_mismatch" };
      await handle.sync();
      completed = true;
    } finally {
      await handle.close();
      if (!completed) await rm(partPath, { force: true });
    }

    if (await exists(finalPath)) {
      await rm(partPath, { force: true });
      return { ok: false, status: 409, error: "object_exists" };
    }
    await rename(partPath, finalPath);
    return { ok: true };
  }

  async function inspect(key: string): Promise<StoredObject | null> {
    const filePath = objectPath(key);
    let size: number;
    try {
      size = (await stat(filePath)).size;
    } catch (error) {
      if (isErrno(error, "ENOENT")) return null;
      throw error;
    }

    const handle = await open(filePath, "r");
    const head = new Uint8Array(Math.min(SIGNATURE_BYTES, size));
    try {
      await handle.read(head, 0, head.length, 0);
    } finally {
      await handle.close();
    }

    const hash = createHash("sha256");
    for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
    return { size, head, sha256: hash.digest("hex") };
  }

  /**
   * Derivatives only. Written to a temp file then renamed, so readers never see a partial image.
   * (The content type is implied by the key's extension here; S3 would store it with the object.)
   */
  async function put(key: string, body: Uint8Array): Promise<void> {
    if (!DERIVATIVE_KEY.test(key)) throw new Error("Only derivative keys can be written server-side");
    const filePath = objectPath(key);
    await mkdir(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      const handle = await open(tempPath, "wx");
      try {
        await handle.writeFile(body);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(tempPath, filePath);
    } finally {
      await rm(tempPath, { force: true });
    }
  }

  /** Export archives only. Same filesystem: an atomic rename; otherwise copy to a temp file, then rename. */
  async function putFile(key: string, sourcePath: string): Promise<void> {
    if (!EXPORT_KEY.test(key)) throw new Error("Only export keys can be written from a file");
    const filePath = objectPath(key);
    await mkdir(path.dirname(filePath), { recursive: true });
    try {
      await rename(sourcePath, filePath);
      return;
    } catch (error) {
      if (!isErrno(error, "EXDEV")) throw error;
    }
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      await copyFile(sourcePath, tempPath);
      await rename(tempPath, filePath);
      await rm(sourcePath, { force: true });
    } finally {
      await rm(tempPath, { force: true });
    }
  }

  async function readAll(key: string): Promise<Buffer | null> {
    try {
      return await readFile(objectPath(key));
    } catch (error) {
      if (isErrno(error, "ENOENT")) return null;
      throw error;
    }
  }

  async function walk(): Promise<Array<{ path: string; modifiedAt: Date }>> {
    const files: Array<{ path: string; modifiedAt: Date }> = [];
    async function visit(dir: string, relative: string) {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        if (isErrno(error, "ENOENT")) return;
        throw error;
      }
      for (const entry of entries) {
        const child = relative ? `${relative}/${entry.name}` : entry.name;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await visit(full, child);
        else if (entry.isFile()) files.push({ path: child, modifiedAt: (await stat(full)).mtime });
      }
    }
    await visit(objectsDir, "");
    return files;
  }

  async function list(prefix: string): Promise<string[]> {
    return (await walk())
      .map((file) => file.path)
      .filter((key) => key.startsWith(prefix) && isValidObjectKey(key))
      .sort();
  }

  async function listTemporary() {
    return (await walk()).filter((file) => TEMPORARY_FILE.test(file.path));
  }

  async function removeTemporary(relativePath: string): Promise<void> {
    const full = path.resolve(objectsDir, ...relativePath.split("/"));
    if (!TEMPORARY_FILE.test(full) || !full.startsWith(path.resolve(objectsDir) + path.sep)) {
      throw new Error("Not a temporary file inside storage");
    }
    await rm(full, { force: true });
  }

  async function statObject(key: string): Promise<{ size: number } | null> {
    try {
      return { size: (await stat(objectPath(key))).size };
    } catch (error) {
      if (isErrno(error, "ENOENT")) return null;
      throw error;
    }
  }

  async function remove(key: string): Promise<void> {
    const filePath = objectPath(key);
    await rm(filePath, { force: true });
    await rm(`${filePath}.part`, { force: true });
  }

  async function openRead(key: string, range?: ByteRange): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null> {
    const filePath = objectPath(key);
    try {
      const { size } = await stat(filePath);
      if (range && (range.start < 0 || range.end < range.start || range.end >= size)) throw new RangeError("Invalid byte range");
      // Node's web stream type differs nominally from the DOM lib type used by Response.
      const body = Readable.toWeb(createReadStream(filePath, range)) as unknown as ReadableStream<Uint8Array>;
      return { body, size };
    } catch (error) {
      if (isErrno(error, "ENOENT")) return null;
      throw error;
    }
  }

  return {
    isDemo: true,
    createUploadTarget,
    receiveUpload,
    inspect,
    stat: statObject,
    put,
    putFile,
    readAll,
    list,
    listTemporary,
    removeTemporary,
    delete: remove,
    openRead,
  };
}
