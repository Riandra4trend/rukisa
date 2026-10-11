import path from "node:path";

export type AppConfig = {
  storageDriver: "local";
  dataDir: string;
  databaseUrl: string;
  signingSecret: string;
  /** null = host dashboard disabled (fails closed). */
  hostAccessKey: string | null;
  publicBaseUrl: string;
  secureCookies: boolean;
  exports: ExportConfig;
};

export type ExportConfig = {
  /** How long a ready ZIP stays downloadable before it is deleted. */
  ttlMs: number;
  /** Free disk space that must remain after the estimated archive is written. */
  reserveBytes: number;
  /** Archives built at the same time, across all worker processes. */
  maxConcurrent: number;
  /** Local scratch directory for archives being written. */
  tempDir: string;
};

function positiveInt(env: NodeJS.ProcessEnv, name: string, fallback: number, max: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) throw new ConfigError(`${name} must be a whole number from 1 to ${max}.`);
  return value;
}

// Local development only. Production refuses to start without these.
const DEV_SIGNING_SECRET = "rukisa-dev-only-insecure-signing-secret-change-me";
export const DEV_DATABASE_URL = "postgres://rukisa:rukisa_local_dev@127.0.0.1:5433/rukisa";

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const isProduction = env.NODE_ENV === "production";

  const driver = env.RUKISA_STORAGE_DRIVER?.trim() || "local";
  if (driver !== "local") {
    throw new ConfigError(
      `RUKISA_STORAGE_DRIVER="${driver}" is not implemented. Only "local" (demo) exists until an S3-compatible provider is approved.`,
    );
  }

  let signingSecret = env.RUKISA_SIGNING_SECRET?.trim() ?? "";
  if (!signingSecret) {
    if (isProduction) throw new ConfigError("RUKISA_SIGNING_SECRET is required in production.");
    console.warn("[rukisa] RUKISA_SIGNING_SECRET is not set; using an insecure development secret.");
    signingSecret = DEV_SIGNING_SECRET;
  }
  if (signingSecret.length < 32) throw new ConfigError("RUKISA_SIGNING_SECRET must be at least 32 characters.");

  const databaseUrl = env.DATABASE_URL?.trim() || (isProduction ? "" : DEV_DATABASE_URL);
  if (!databaseUrl) throw new ConfigError("DATABASE_URL is required in production.");

  const hostAccessKey = env.RUKISA_HOST_ACCESS_KEY?.trim() || null;
  if (hostAccessKey && hostAccessKey.length < 16) {
    throw new ConfigError("RUKISA_HOST_ACCESS_KEY must be at least 16 characters.");
  }

  // Runtime data path, not a source dependency: keep it out of build file tracing.
  const dataDir = path.resolve(/*turbopackIgnore: true*/ env.RUKISA_DATA_DIR?.trim() || path.join(/*turbopackIgnore: true*/ process.cwd(), ".data"));

  return {
    storageDriver: "local",
    dataDir,
    databaseUrl,
    signingSecret,
    hostAccessKey,
    publicBaseUrl: (env.RUKISA_PUBLIC_BASE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, ""),
    secureCookies: isProduction,
    exports: {
      ttlMs: positiveInt(env, "RUKISA_EXPORT_TTL_HOURS", 24, 24 * 14) * 60 * 60_000,
      reserveBytes: positiveInt(env, "RUKISA_EXPORT_RESERVE_MB", 1024, 1024 * 1024) * 1024 * 1024,
      maxConcurrent: positiveInt(env, "RUKISA_EXPORT_MAX_CONCURRENT", 1, 8),
      // Same filesystem as objects/, so a finished archive is moved into storage by rename.
      tempDir: path.join(dataDir, "tmp", "exports"),
    },
  };
}
