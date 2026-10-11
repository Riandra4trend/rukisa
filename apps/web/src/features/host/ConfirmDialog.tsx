"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "./dashboard.module.css";

/**
 * Native modal <dialog>: focus is trapped and restored by the browser, Escape cancels
 * (except while the action is running). The safe choice ("Batal") gets initial focus.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  busyLabel,
  busy,
  onConfirm,
  onDismiss,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={onDismiss}
    >
      <h2 id="confirm-title" className={styles.dialogTitle}>
        {title}
      </h2>
      <div id="confirm-body" className={styles.dialogBody}>
        {children}
      </div>
      <div className="form-actions">
        <button type="button" className="button button-secondary" onClick={onDismiss} disabled={busy} autoFocus>
          Batal
        </button>
        <button type="button" className="button button-danger" onClick={onConfirm} disabled={busy}>
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
