import { sharedSql, type Sql } from "./db/client.ts";
import { CLEANUP_JOB, DERIVATIVES_JOB, createMediaRepository } from "./db/media-repository.ts";
import { createJobQueue } from "./jobs/job-queue.ts";
import { createWorker, type Worker } from "./jobs/worker.ts";
import { createCleanupHandler } from "./media/cleanup-job.ts";
import { createDerivativesHandler } from "./media/derivatives-job.ts";
import { createUploadExpiry } from "./media/maintenance.ts";
import { loadConfig, type AppConfig } from "./config.ts";
import { createEventRepository, type EventRepository } from "./events.ts";
import { createAttemptLimiter, readHostSession, type HostSession } from "./host-auth.ts";
import { createHostRepository, type HostRepository } from "./hosts.ts";
import { createMediaService, type MediaService } from "./media-service.ts";
import { createLocalStorage, type LocalObjectStorage } from "./storage/local-storage.ts";

/** Composition root for route handlers, server components and actions. Server-side only. */
export type App = {
  config: AppConfig;
  sql: Sql;
  storage: LocalObjectStorage;
  events: EventRepository;
  hosts: HostRepository;
  media: MediaService;
  loginLimiter: ReturnType<typeof createAttemptLimiter>;
};

let app: App | null = null;

export function getApp(): App {
  if (!app) {
    const config = loadConfig();
    const sql = sharedSql(config.databaseUrl);
    const storage = createLocalStorage({ rootDir: config.dataDir, secret: config.signingSecret });
    app = {
      config,
      sql,
      storage,
      events: createEventRepository(sql),
      hosts: createHostRepository(sql),
      media: createMediaService({ repo: createMediaRepository(sql), storage }),
      loginLimiter: createAttemptLimiter({ max: 10, windowMs: 10 * 60_000 }),
    };
  }
  return app;
}

/**
 * The background worker for derivative jobs. One per process (shared through globalThis,
 * because Next.js may load this module once per route bundle). Started by instrumentation.ts.
 */
export function getWorker(): Worker {
  const shared = globalThis as { __rukisaWorker?: Worker };
  if (!shared.__rukisaWorker) {
    const { sql, storage } = getApp();
    const repo = createMediaRepository(sql);
    shared.__rukisaWorker = createWorker({
      queue: createJobQueue(sql),
      handlers: {
        [DERIVATIVES_JOB]: createDerivativesHandler({ repo, storage }),
        [CLEANUP_JOB]: createCleanupHandler({ repo, storage }),
      },
      periodic: [{ name: "expire-abandoned-uploads", everyMs: 10 * 60_000, run: createUploadExpiry({ repo, storage }) }],
    });
  }
  return shared.__rukisaWorker;
}

/** Session secret bound to the access key: rotating either one signs every host out. */
export function hostSessionSecret(config: AppConfig): string {
  return `${config.signingSecret}:${config.hostAccessKey ?? ""}`;
}

/** Null unless the dashboard is configured, the cookie is valid and the host still exists. */
export async function currentHost(token: string | undefined): Promise<HostSession | null> {
  const { config, hosts } = getApp();
  if (!config.hostAccessKey) return null;
  const session = readHostSession(hostSessionSecret(config), token, new Date());
  return session && (await hosts.exists(session.hostId)) ? session : null;
}
