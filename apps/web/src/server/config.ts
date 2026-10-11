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
};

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

  return {
    storageDriver: "local",
    // Runtime data path, not a source dependency: keep it out of build file tracing.
    dataDir: path.resolve(/*turbopackIgnore: true*/ env.RUKISA_DATA_DIR?.trim() || path.join(/*turbopackIgnore: true*/ process.cwd(), ".data")),
    databaseUrl,
    signingSecret,
    hostAccessKey,
    publicBaseUrl: (env.RUKISA_PUBLIC_BASE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, ""),
    secureCookies: isProduction,
  };
}
