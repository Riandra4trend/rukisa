/** Where the browser sends the original bytes. Mirrors an S3 presigned PUT. */
export type UploadTarget = {
  method: "PUT";
  url: string;
  headers: Record<string, string>;
  expiresAt: string;
};

export type StoredObject = {
  size: number;
  /** First bytes of the object, for signature detection. */
  head: Uint8Array;
  sha256: string | null;
};

/**
 * Storage boundary. Implemented by the local demo driver today; a private
 * S3-compatible driver (presigned PUT, HEAD + ranged GET, presigned GET) is
 * pending provider and dependency approval.
 */
export type ObjectStorage = {
  readonly isDemo: boolean;
  createUploadTarget(input: { key: string; contentType: string; size: number; expiresAt: Date }): UploadTarget;
  inspect(key: string): Promise<StoredObject | null>;
  /** Cheap existence/size check (S3: HEAD). */
  stat(key: string): Promise<{ size: number } | null>;
  /** Server-side write of a generated derivative (S3: PutObject). Never used for originals. */
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** Whole object into memory (originals are capped at 25 MB). S3: GetObject. */
  readAll(key: string): Promise<Buffer | null>;
  /** All valid object keys under a prefix (reconciliation only). S3: ListObjectsV2. */
  list(prefix: string): Promise<string[]>;
  delete(key: string): Promise<void>;
  openRead(key: string): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null>;
};
