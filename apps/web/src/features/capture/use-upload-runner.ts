"use client";

import { useEffect, useRef, type Dispatch } from "react";
import type { QueueAction, QueueItem } from "./upload-queue";
import { uploadOnce, wait } from "./upload-transport";

/** Two parallel uploads: faster than one, gentler on weak venue connections than many. */
const CONCURRENCY = 2;
/** Automatic attempts per item before asking the guest to retry. */
const AUTO_ATTEMPTS = 2;

async function runItem(
  captureCode: string,
  item: QueueItem,
  signal: AbortSignal,
  dispatch: Dispatch<QueueAction>,
  release: () => void,
): Promise<void> {
  let uploadId = item.uploadId;
  let reported = 0;
  const onProgress = (ratio: number) => {
    // Re-render at most once per percent.
    if (Math.abs(ratio - reported) < 0.01 && ratio < 1) return;
    reported = ratio;
    dispatch({ type: "progress", id: item.id, progress: ratio });
  };

  for (let attempt = 1; ; attempt++) {
    const result = await uploadOnce({
      captureCode,
      file: item.file,
      type: item.type,
      uploadId,
      signal,
      onProgress,
      onUploaded: (id) => dispatch({ type: "uploaded", id: item.id, uploadId: id }),
    });
    if (signal.aborted) return release();
    if (result.ok) {
      release();
      return dispatch({ type: "done", id: item.id });
    }

    uploadId = result.uploadId;
    if (result.error.retryable && attempt < AUTO_ATTEMPTS) {
      await wait(1500 * attempt, signal);
      if (signal.aborted) return release();
      reported = 0;
      dispatch({ type: "start", id: item.id });
      continue;
    }
    release();
    return dispatch({ type: "fail", id: item.id, error: result.error, uploadId });
  }
}

/** Starts queued items up to the concurrency limit. Uploads stop if the page unmounts. */
export function useUploadRunner(captureCode: string, items: readonly QueueItem[], dispatch: Dispatch<QueueAction>) {
  const running = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const controllers = running.current;
    return () => {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
    };
  }, []);

  useEffect(() => {
    const controllers = running.current;
    for (const item of items) {
      if (controllers.size >= CONCURRENCY) break;
      if (item.status !== "queued" || controllers.has(item.id)) continue;

      const controller = new AbortController();
      controllers.set(item.id, controller);
      dispatch({ type: "start", id: item.id });
      void runItem(captureCode, item, controller.signal, dispatch, () => controllers.delete(item.id));
    }
  }, [captureCode, items, dispatch]);
}
