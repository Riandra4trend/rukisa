import type { MediaRepository, MediaState } from "../db/media-repository.ts";
import type { LocalObjectStorage } from "../storage/local-storage.ts";

/**
 * Storage ↔ database reconciliation (run manually: `pnpm media:reconcile [--apply]`).
 * Conservative rules; dry run by default:
 * - derivative files whose photo is missing, pending, rejected or deleted → orphan (removable)
 * - originals whose row is rejected or deleted → orphan (removable; never confirmed / host deleted)
 * - originals with NO row → reported only, never removed (could be un-imported legacy data)
 * - anything belonging to a `deleting` photo is left to its cleanup job
 * - `.part`/`.tmp` leftovers older than `tempMaxAgeMs` → removable
 * Verified originals are never touched, whatever their preview status.
 */

export type ReconcileReport = {
  scannedKeys: number;
  orphanDerivatives: string[];
  orphanOriginals: string[];
  unknownOriginals: string[];
  staleTemporaryFiles: string[];
  removed: number;
  applied: boolean;
};

const ORIGINAL = /^events\/[a-z0-9-]+\/originals\/([0-9a-f-]{36})$/;
const DERIVATIVE = /^events\/[a-z0-9-]+\/derivatives\/([0-9a-f-]{36})\/(thumb|preview)\.webp$/;

const ORPHAN_ORIGINAL_STATES: ReadonlySet<MediaState> = new Set(["rejected", "deleted"]);
const KEEP_DERIVATIVE_STATES: ReadonlySet<MediaState> = new Set(["verified", "deleting"]);

export async function reconcileStorage(deps: {
  repo: MediaRepository;
  storage: LocalObjectStorage;
  now: Date;
  apply: boolean;
  tempMaxAgeMs?: number;
}): Promise<ReconcileReport> {
  const tempMaxAgeMs = deps.tempMaxAgeMs ?? 24 * 60 * 60_000;
  const keys = await deps.storage.list("events/");
  const idOf = (key: string) => ORIGINAL.exec(key)?.[1] ?? DERIVATIVE.exec(key)?.[1];
  const states = await deps.repo.statesOf([...new Set(keys.map(idOf).filter((id): id is string => Boolean(id)))]);

  const report: ReconcileReport = {
    scannedKeys: keys.length,
    orphanDerivatives: [],
    orphanOriginals: [],
    unknownOriginals: [],
    staleTemporaryFiles: [],
    removed: 0,
    applied: deps.apply,
  };

  for (const key of keys) {
    const original = ORIGINAL.exec(key);
    if (original) {
      const state = states.get(original[1]!);
      if (!state) report.unknownOriginals.push(key);
      else if (ORPHAN_ORIGINAL_STATES.has(state)) report.orphanOriginals.push(key);
      continue;
    }
    const derivative = DERIVATIVE.exec(key);
    if (derivative) {
      const state = states.get(derivative[1]!);
      if (!state || !KEEP_DERIVATIVE_STATES.has(state)) report.orphanDerivatives.push(key);
    }
  }

  const cutoff = deps.now.getTime() - tempMaxAgeMs;
  report.staleTemporaryFiles = (await deps.storage.listTemporary())
    .filter((file) => file.modifiedAt.getTime() < cutoff)
    .map((file) => file.path);

  if (deps.apply) {
    for (const key of [...report.orphanDerivatives, ...report.orphanOriginals]) {
      await deps.storage.delete(key);
      report.removed += 1;
    }
    for (const file of report.staleTemporaryFiles) {
      await deps.storage.removeTemporary(file);
      report.removed += 1;
    }
  }
  return report;
}
