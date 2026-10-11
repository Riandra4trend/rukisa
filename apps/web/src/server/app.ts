import { sharedSql, type Sql } from "./db/client.ts";
import { CLEANUP_JOB, DERIVATIVES_JOB, createMediaRepository } from "./db/media-repository.ts";
import { createExportBuildHandler, createExportCleanupHandler, createExportExpiry } from "./exports/export-jobs.ts";
import { EXPORT_BUILD_JOB, EXPORT_CLEANUP_JOB, createExportRepository } from "./exports/export-repository.ts";
import { createExportService, type ExportService } from "./exports/export-service.ts";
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
  exports: ExportService;
  loginLimiter: ReturnType<typeof createAttemptLimiter>;
};

let app: App | null = null;

export function getApp(): App {
  if (!app) {
    const config = loadConfig();
    const sql = sharedSql(config.databaseUrl);
    const storage = createLocalStorage({ rootDir: config.dataDir, secret: config.signingSecret });
    const exportRepo = createExportRepository(sql);
    app = {
      config,
      sql,
      storage,
      events: createEventRepository(sql),
      hosts: createHostRepository(sql),
      media: createMediaService({
        repo: createMediaRepository(sql),
        storage,
        onDeletionAccepted: (ids, at) => exportRepo.invalidateContaining(ids, at),
      }),
      exports: createExportService({ exports: exportRepo, storage }),
      loginLimiter: createAttemptLimiter({ max: 10, windowMs: 10 * 60_000 }),
    };
  }
  return app;
}

type Workers = { media: Worker; exports: Worker };

/**
 * Background workers, one per process (shared through globalThis, because Next.js may load this
 * module once per route bundle). Two lanes, each one job at a time: media (previews, deletion
 * cleanup, export cleanup and expiry) and export builds, so a long ZIP never delays guests'
 * previews. Started by instrumentation.ts.
 */
function getWorkers(): Workers {
  const shared = globalThis as { __rukisaWorkers?: Workers };
  if (!shared.__rukisaWorkers) {
    const { config, sql, storage } = getApp();
    const repo = createMediaRepository(sql);
    const exports = createExportRepository(sql);
    const queue = createJobQueue(sql);
    shared.__rukisaWorkers = {
      media: createWorker({
        queue,
        handlers: {
          [DERIVATIVES_JOB]: createDerivativesHandler({ repo, storage }),
          [CLEANUP_JOB]: createCleanupHandler({ repo, storage, beforeDelete: (id, at) => exports.invalidateContaining([id], at) }),
          [EXPORT_CLEANUP_JOB]: createExportCleanupHandler({ exports, storage, config: config.exports }),
        },
        periodic: [
          { name: "expire-abandoned-uploads", everyMs: 10 * 60_000, run: createUploadExpiry({ repo, storage }) },
          { name: "expire-exports", everyMs: 5 * 60_000, run: createExportExpiry({ exports }) },
        ],
      }),
      exports: createWorker({
        queue,
        handlers: { [EXPORT_BUILD_JOB]: createExportBuildHandler({ exports, storage, config: config.exports }) },
      }),
    };
  }
  return shared.__rukisaWorkers;
}

/** The media lane (previews, deletion cleanup). */
export function getWorker(): Worker {
  return getWorkers().media;
}

/** The export lane (ZIP builds). */
export function getExportWorker(): Worker {
  return getWorkers().exports;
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
